// @vitest-environment node
import { describe, expect, it } from "vitest";
import { defaultTeamConfig, teamConfigs, enabledTeamSlugs } from "@/config/team";
import { collectSourceDocuments } from "@/server/ingest/pipeline";
import { retrieveSourceChunks } from "@/server/rag/retrieve";
import { getNextGame } from "@/server/schedule/schedule";
import { promotedNoteFor, selectAnswerStrategy, isRankingFactQuestion } from "./routing";

async function route(question: string, teamSlug = defaultTeamConfig.slug) {
  const team = teamConfigs[teamSlug as keyof typeof teamConfigs];
  const ingest = await collectSourceDocuments(teamSlug);
  const hits = retrieveSourceChunks(question, ingest.documents, 4);

  return selectAnswerStrategy(team, question, hits);
}

describe("selectAnswerStrategy", () => {
  it("serves an explicit next-game briefing from the composer", async () => {
    expect(await route("Give me the next-game briefing.")).toEqual({
      strategy: "composer",
      capability: "next-game-brief",
    });
  });

  // The classifier this replaced matched a bare /next/, so this question was
  // answered with a canned schedule recital instead of the analysis it asks
  // for. Mentioning the next game is not the same as asking about it.
  it("escalates analysis questions that merely mention the next game", async () => {
    expect(await route("What should the offense fix before the next game?")).toEqual({
      strategy: "escalate",
    });
  });

  // The team name sits in the middle of this question, and the classifier used
  // to reserve a single `\w+` for it. Texas fit; Utah State did not, so a
  // promoted prompt escalated to a paid answer for every multi-word team.
  it("recognises the who-do-we-play question for a multi-word team name", async () => {
    expect(await route("Who does Utah State play next?", "utah-state-football")).toEqual({
      strategy: "composer",
      capability: "next-game-brief",
    });
    expect(await route("Who are the Aggies playing?", "utah-state-football")).toEqual({
      strategy: "composer",
      capability: "next-game-brief",
    });
  });

  // Retrieval ranks by term overlap, and a team's name appears far more often
  // across twelve game rows than in one poll entry — so before this capability
  // existed, "are we ranked?" was answered with the schedule.
  it("answers poll questions from the ranking view, not the schedule", async () => {
    expect(await route("Is Utah State ranked?", "utah-state-football")).toEqual({
      strategy: "composer",
      capability: "ranking-brief",
    });
    expect(await route("Where is Texas in the poll?")).toEqual({
      strategy: "composer",
      capability: "ranking-brief",
    });
  });

  // Stays on the composer because it does not depend on retrieval: the weekly
  // package is pinned. Escalating it was tried and reverted — retrieval hands
  // "what is the latest news?" the schedule, so the model answered with an
  // October kickoff time instead of the week.
  it("answers this-week questions from the weekly package", async () => {
    expect(await route("What is the latest news?", "utah-state-football")).toEqual({
      strategy: "composer",
      capability: "news-brief",
    });
  });

  it("serves schedule and source-readiness questions from the composer", async () => {
    expect(await route("Show me the schedule.")).toEqual({
      strategy: "composer",
      capability: "schedule",
    });
    expect(await route("What sources do you have?")).toEqual({
      strategy: "composer",
      capability: "source-readiness",
    });
  });

  // A curated note is quoted only where config paired it with a prompt. This
  // question is on the subject of a real note and still escalates, because
  // nobody promoted it: inferring the pairing from wording is exactly what
  // returned one identical answer to unrelated questions.
  it("escalates a free-text question even when a note is on its subject", async () => {
    expect(await route("How does Ohio State look?")).toEqual({ strategy: "escalate" });
  });

  // The bug this guards: retrieval returns a ranking, never a verdict, so it
  // hands back its least-bad candidate for a question the corpus cannot answer.
  // Routing used to accept that candidate whenever it happened to be a note,
  // and the composer recites a note's first two sentences verbatim — so three
  // unrelated questions came back word for word identical, cited, and marked
  // high confidence.
  //
  // No Texas note is about the secondary, special teams, or playmakers, and
  // none of these questions shares a word with any note. They belong on the
  // escalation path, where a model can answer from context or say the sources
  // do not cover it.
  it("escalates rather than reciting a note the question is not about", async () => {
    for (const question of [
      "How is the secondary?",
      "Tell me about special teams",
      "Who are the key playmakers?",
      // Retrieval scores this a 2, the same incidental band as the three
      // above: the only document mentioning the roster is a news item.
      "Where is the roster context still thin?",
    ]) {
      expect(await route(question), question).toEqual({ strategy: "escalate" });
    }
  });

  // Two unrelated questions must not produce one answer. This is the property
  // the fix is really about, asserted end to end rather than by capability.
  it("does not route unrelated questions to the same curated note", async () => {
    const asked = ["How is the secondary?", "Tell me about special teams"];
    const routed = await Promise.all(asked.map((question) => route(question)));

    expect(routed.every((choice) => choice.strategy === "escalate")).toBe(true);
  });

  // A promoted cue names its note in config, and config outranks wording: Utah
  // State's clean-start prompt points at a note whose title shares no word with
  // the question it is promoted under.
  it("keeps a promoted prompt on its own note when the wording does not match", async () => {
    const team = teamConfigs["texas-football"];
    const signal = team.editorial.signals.find((entry) => entry.id === "clean-operation");

    expect(promotedNoteFor(team, signal!.prompt)).toBe(signal!.noteId);
    expect(promotedNoteFor(team, "something a fan typed instead")).toBeUndefined();
  });

  // One note cannot answer a question that weighs two things against each
  // other, however well that note scores in retrieval.
  it("escalates comparisons even when a note ranks first", async () => {
    expect(await route("Compare the Ohio State and Oklahoma matchups.")).toEqual({
      strategy: "escalate",
    });
  });

  it("escalates open-ended tactical questions", async () => {
    expect(await route("How should Texas attack a two-high safety look?")).toEqual({
      strategy: "escalate",
    });
  });

  // Promoted prompts use the composer when the facts it needs are available.
  // The next-opponent prompt can require research between scheduled games.
  it.each(enabledTeamSlugs)("routes promoted prompts for %s based on confirmed facts", async (slug) => {
    const team = teamConfigs[slug];

    for (const prompt of team.suggestedPrompts) {
      const strategy = await route(prompt, slug);
      const awaitsOpponent = prompt === `Who does ${team.shortName} play next?` && !getNextGame(slug);

      expect(strategy, `suggested prompt escalated: "${prompt}"`).toMatchObject({
        strategy: awaitsOpponent ? "escalate" : "composer",
      });
    }
  });
});

it("keeps factual ranking shortcuts scoped to the right team, poll and intent", () => {
  const team = teamConfigs["texas-football"];
  expect(isRankingFactQuestion(team, "Is Texas ranked?")).toBe(true);
  expect(isRankingFactQuestion(team, "Are we ranked in the AP poll?")).toBe(true);
  for (const question of ["Is Ohio State ranked?", "What is our coaches ranking?", "Why is Texas ranked fourth?", "Is Texas ranked in 2025?"]) {
    expect(isRankingFactQuestion(team, question)).toBe(false);
  }
});
