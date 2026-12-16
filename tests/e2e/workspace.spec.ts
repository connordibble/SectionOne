import { getRankingDocuments, getTeamRankingSummary } from "../../src/server/sources/rankings";
import { expect, test } from "@playwright/test";
import { getTeamConfig, enabledTeamSlugs } from "../../src/config/team";
import { getNextGame, getTeamSchedule, formatCaptureDate, formatSite } from "../../src/server/schedule/schedule";
import { getWeeklyEdition } from "../../src/server/sources/weekly";
import { getPublishedEdition } from "../../src/lib/editions/current";

const texas = getTeamConfig("texas-football")!;
const utahState = getTeamConfig("utah-state-football")!;
const texasNext = getNextGame(texas.slug)!;
const utahNext = getNextGame(utahState.slug);
const texasNextAnswer = `Texas plays next ${formatSite(texasNext.site)} ${texasNext.opponent}`;
const texasSignal = texas.editorial.signals[2];
const texasLeadNote = getPublishedEdition(texas.slug)!.notes.find((note) => note.id === texas.editorial.lead.noteId)!;


test("loads the finished Section One workspace", async ({ page }) => {
  await page.goto("/teams/texas-football");

  await expect(
    page.getByRole("heading", { name: `Texas ${formatSite(texasNext.site)} ${texasNext.opponent}`, exact: true, level: 1 }),
  ).toBeVisible();
  await expect(page.getByText(`CFP first round · ${texas.conference}`, { exact: false })).toBeVisible();
  await expect(page.getByText("2026", { exact: true }).first()).toHaveCount(1);
  // The wordmark is typeset, not placed. The raster it replaced carried a
  // baked cream ground, which is what stopped the masthead following the theme.
  const wordmark = page.getByRole("link", { name: "Section One home" }).first();
  await expect(wordmark).toBeVisible();
  await expect(wordmark).toHaveText(/SectionOne/i);
  await expect(wordmark.locator("img")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Brief" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("img", { name: /Kickoff clock:/ })).toBeVisible();
  await expect(page.getByTestId("kickoff-lead").getByText("The read", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tune your signal" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Next three" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask", exact: true })).toBeVisible();
  await expect(page.getByText(`Schedule updated ${formatCaptureDate(getTeamSchedule(texas.slug)!.capturedAt)}`, { exact: false })).toBeVisible();
});

test("loads the canonical Texas route with a real kickoff figure", async ({ page }) => {
  await page.goto("/teams/texas-football");

  const lead = page.getByTestId("kickoff-lead");
  await expect(lead).toBeVisible();
  await expect(page.getByRole("img", { name: /Kickoff clock:/ })).toHaveAttribute(
    "aria-label",
    /^Kickoff clock: (\d+\s*days?\s*out|Today|Kickoff to be announced)$/,
  );
  await expect(lead.getByRole("heading", { level: 1 })).toContainText("Texas");
});

test("every edition renders its own canonical and social preview metadata", async ({ page }) => {
  for (const edition of [
    { slug: "texas-football", team: "Texas", opponent: texasNext.opponent },
    { slug: "utah-state-football", team: "Utah State", opponent: utahNext?.opponent },
  ]) {
    const path = `/teams/${edition.slug}`;

    await page.goto(path);

    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      new RegExp(`${path}$`),
    );
    await expect(page).toHaveTitle(new RegExp(edition.opponent ? `${edition.team} (?:vs|at) ${edition.opponent}` : `${edition.team} football`));
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
      "content",
      new RegExp(`${path}$`),
    );
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      new RegExp(`/social/${edition.slug}\\.png$`),
    );
  }
});

test("mounts one production analytics client for the edition", async ({ page }) => {
  await page.goto("/teams/texas-football");

  const analytics = page.locator('script[src="/_vercel/insights/script.js"]');
  await expect(analytics).toHaveCount(1);
  await expect(analytics).toHaveAttribute("data-sdkn", /@vercel\/analytics\/next/);
});

test("coverage tabs are shareable and keyboard navigable", async ({ page }) => {
  await page.goto("/teams/texas-football#matchup");

  const matchupTab = page.getByRole("tab", { name: "Matchup" });
  await expect(matchupTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("signal-board")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Matchup map", level: 1 })).toBeVisible();

  await matchupTab.focus();
  await matchupTab.press("ArrowRight");
  await expect(page).toHaveURL(/#schedule$/);
  await expect(page.getByRole("tab", { name: "Schedule" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("heading", { name: "2026 schedule" })).toBeVisible();

  await expect(page.getByRole("tab", { name: "Sources" })).toHaveCount(0);
});

test("view changes keep browser history and return focus to the active tab", async ({ page }) => {
  await page.goto("/teams/texas-football");

  await page.getByRole("tab", { name: "Matchup" }).click();
  await page.getByRole("tab", { name: "Schedule" }).click();
  await page.goBack();

  await expect(page).toHaveURL(/#matchup$/);
  await expect(page.getByRole("tab", { name: "Matchup" })).toBeFocused();
  await expect(page.getByTestId("signal-board")).toBeVisible();
});

test("full schedule sends focus to the new coverage tab", async ({ page }) => {
  await page.goto("/teams/texas-football");

  await page.getByRole("button", { name: "Full schedule" }).click();

  await expect(page).toHaveURL(/#schedule$/);
  await expect(page.getByRole("tab", { name: "Schedule" })).toBeFocused();
  await expect(page.getByRole("heading", { name: "2026 schedule", level: 1 })).toBeVisible();
});

test("the Signal Board turns a selected cue into a focused question", async ({ page }) => {
  await page.goto("/teams/texas-football#matchup");

  const pressureCue = page.getByRole("button", { name: texasSignal.title, exact: false });
  await pressureCue.click();
  await expect(pressureCue).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(texasSignal.detail, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Ask about this" }).click();
  const composer = page.getByLabel("Ask Section One");
  await expect(composer).toBeFocused();
  await expect(composer).toHaveValue(texasSignal.prompt);
});

test("mobile Signal Board keeps the key picker and selected read together", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto("/teams/texas-football#matchup");

  const choices = page.getByRole("group", { name: "Signal keys" });
  const read = page.getByTestId("signal-board").locator("[aria-live='polite']");
  await expect(choices).toBeVisible();
  await expect(choices.getByRole("button")).toHaveCount(4);
  await expect(read).toBeVisible();

  const choicesBox = await choices.boundingBox();
  const readBox = await read.boundingBox();
  expect(choicesBox).not.toBeNull();
  expect(readBox).not.toBeNull();
  expect(readBox?.y).toBeGreaterThan(choicesBox?.y ?? 0);

  await choices.getByRole("button", { name: texasSignal.title, exact: false }).click();
  await expect(read).toContainText(`Key 03 · ${texasSignal.state[0].toUpperCase()}${texasSignal.state.slice(1)}`);
  await expect(read.getByRole("heading", { name: texasSignal.title })).toBeVisible();
});

test("light is the default and explicit theme choices cycle and persist", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/teams/texas-football");
  const shell = page.locator("main[data-theme]");

  await expect(shell).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Color theme: Light. Change theme." }).click();
  await expect(shell).toHaveAttribute("data-theme", "dark");

  await page.reload();
  await expect(shell).toHaveAttribute("data-theme", "dark");

  await page.getByRole("button", { name: "Color theme: Dark. Change theme." }).click();
  await expect(shell).toHaveAttribute("data-theme", "light");
});

test("reduced motion removes spatial interaction movement", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/teams/texas-football#matchup");

  const cue = page.getByRole("button", { name: texas.editorial.signals[0].title, exact: false });
  await cue.hover();

  await expect(cue).toHaveCSS("transform", "none");
  await expect(page.getByTestId("signal-board")).toBeVisible();
});

// The failure these guard against is the one docs/working-notes.md describes:
// a layout that is correct at most widths and wrong at a few, with nothing in
// the console. Each was found by measuring, not by looking.
for (const width of [1024, 1280, 1440, 1920]) {
  test(`the matchup keys stay readable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/teams/texas-football");
    await page.getByRole("tab", { name: "Matchup" }).click();

    // The key columns used to be `minmax(0, 1fr)` against a centre column with
    // a hard floor, so they were the ones that gave: 23px at 1024px.
    const widths = await page
      .locator("[data-position]")
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width));

    expect(widths).toHaveLength(4);
    for (const keyWidth of widths) {
      expect(keyWidth, `key width at ${width}px`).toBeGreaterThan(160);
    }
  });

  test(`the kickoff graphic fits its panel at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/teams/texas-football");

    // The route SVG carried an intrinsic viewBox ratio that beat its own
    // inset box, so it drew itself 798px tall inside a 384px panel and the
    // panel showed a cropped band of the arc across the countdown.
    const fit = await page.getByTestId("game-field-object").evaluate((panel) => {
      const layer = panel.querySelector('[class*="fieldRouteLayer"]')!;

      return {
        panel: Math.round(panel.getBoundingClientRect().height),
        route: Math.round(layer.getBoundingClientRect().height),
      };
    });

    expect(fit.route, `route height at ${width}px`).toBeLessThanOrEqual(fit.panel);
  });
}

// A bright rule under a sidebar separates nothing. `--team-ink` is near-white
// in dark mode, so the stacked layout's bottom border read as a stray line.
test("the schedule dock draws no bottom rule once it is a sidebar", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/teams/texas-football");
  await page.getByRole("tab", { name: "Schedule" }).click();

  const dock = page.getByTestId("team-chat-panel");
  const box = await dock.boundingBox();
  expect(box!.width).toBeLessThan(720);

  await expect(dock).toHaveCSS("border-bottom-width", "0px");
});

for (const width of [1440, 768, 414, 375, 320]) {
  test(`all four views avoid horizontal overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/teams/texas-football");

    for (const view of ["Brief", "Matchup", "Schedule", "Postseason"]) {
      await page.getByRole("tab", { name: view }).click();
      await expect(page.getByRole("tab", { name: view })).toHaveAttribute(
        "aria-selected",
        "true",
      );

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${view} overflow at ${width}px`).toBeLessThanOrEqual(1);
    }
  });
}

// The second edition is the test of the config thesis: a team outside the
// blue-blood tier should be a data change, not a redesign.
test("the Utah State edition renders its own schedule, notes, and accent", async ({ page }) => {
  const accentOf = () =>
    page.evaluate(() =>
      getComputedStyle(document.querySelector("main")!).getPropertyValue("--team-accent").trim(),
    );

  await page.goto("/teams/utah-state-football");
  await expect(page.getByText(`Offseason · ${utahState.conference}`, { exact: false })).toBeVisible();
  await expect(page.getByTestId("kickoff-lead")).toBeVisible();
  await expect(page.getByText("Looking ahead", { exact: true })).toBeVisible();
  await expect(page.getByTestId("kickoff-lead").getByRole("heading", { level: 1 })).toHaveText(utahState.shortName);

  const aggieAccent = await accentOf();
  expect(aggieAccent).toMatch(/^oklch\(/);

  await page.goto("/teams/texas-football");
  expect(await accentOf()).not.toBe(aggieAccent);
});

// The switcher is painted, not rebuilt: the styling replaces the native arrow
// and — where the browser supports it — the open list, but the control stays a
// real <select> so keyboard, screen readers, and the mobile picker keep
// working without a custom listbox to maintain.
test("the team switcher is a styled native select, not a custom widget", async ({ page }) => {
  await page.goto("/teams/texas-football");

  const switcher = page.getByLabel("Team");
  await expect(switcher).toHaveJSProperty("tagName", "SELECT");
  await expect(switcher.locator("option")).toHaveCount(enabledTeamSlugs.length);

  // The UA arrow is suppressed so ours is the only one drawn, and the border
  // stays — DESIGN.md keeps control borders as the operable affordance.
  const paint = await switcher.evaluate((node) => {
    const style = getComputedStyle(node);

    return {
      appearance: style.appearance,
      borderWidth: style.borderTopWidth,
      chevrons: node.parentElement?.querySelectorAll("svg").length ?? 0,
      whiteSpace: style.whiteSpace,
    };
  });

  expect(paint.appearance).not.toBe("auto");
  expect(paint.borderWidth).not.toBe("0px");
  expect(paint.chevrons).toBe(1);
  expect(paint.whiteSpace).toBe("nowrap");
});

test("the 320px masthead keeps the wordmark clear of the team switcher", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/teams/utah-state-football");

  const wordmark = await page
    .getByRole("link", { name: "Section One home" })
    .first()
    .boundingBox();
  const switcher = await page.getByLabel("Team").boundingBox();

  expect(wordmark).not.toBeNull();
  expect(switcher).not.toBeNull();
  expect(wordmark!.x + wordmark!.width).toBeLessThanOrEqual(switcher!.x);
});

test("the team switcher moves between editions", async ({ page }) => {
  await page.goto("/teams/texas-football");

  await page.getByLabel("Team").selectOption("utah-state-football");

  await expect(page).toHaveURL(/\/teams\/utah-state-football$/);
  await expect(page.getByText(`Offseason · ${utahState.conference}`, { exact: false })).toBeVisible();
});

// The promoted prompt for a two-word team name used to escalate to a paid
// answer because the classifier reserved a single word for the team.
test("the Boise State next-game prompt is answered from Boise State sources", async ({ page }) => {
  const boiseNext = getNextGame("boise-state-football")!;
  await page.goto("/teams/boise-state-football");

  await page.getByLabel("Ask Section One").fill("Who does Boise State play next?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();

  // Scoped to the answer: the venue also appears in the hero, so an unscoped
  // match would pass without the chat having answered anything.
  const answer = page.getByText(`Boise State plays next ${formatSite(boiseNext.site)} ${boiseNext.opponent}`, { exact: false });
  await expect(answer).toBeVisible();
  await expect(answer).toContainText(boiseNext.venue);
});

// For most of the country the useful poll question is not "who is No. 1" but
// "which of my weeks are the hard ones".
test("the field section reads an unranked team's schedule, not a national list", async ({
  page,
}) => {
  await page.goto("/teams/utah-state-football");
  const field = page.locator('[aria-labelledby="ranking-heading"]');

  await expect(field.getByText("Unranked")).toBeVisible();
  const ranking = getTeamRankingSummary(utahState)!;
  await expect(field.getByText(`${ranking.rankedOpponents.length} of ${ranking.opponentCount} opponents ranked.`, { exact: true })).toBeVisible();
  for (const opponent of ranking.rankedOpponents) {
    await expect(field.getByText(`${formatSite(opponent.site)} ${opponent.opponent}`, { exact: true })).toBeVisible();
  }
  // The section says which poll it is quoting, because "unranked" is only a
  // fact about one ballot.
  await expect(field.getByText(/AP Top 25/)).toBeVisible();
  // A poll that has not been released is not a poll with nobody in it — but
  // once it is out, the section has to stop advertising it as pending.
  await expect(field.getByText(/is out August/)).toHaveCount(0);
});

test("the field section leads with a ranked team's own number", async ({ page }) => {
  await page.goto("/teams/texas-football");
  const field = page.locator('[aria-labelledby="ranking-heading"]');

  await expect(field.getByText(new RegExp(`No\\.\\s*${getTeamRankingSummary(getTeamConfig("texas-football")!)!.teamRank}`)).first()).toBeVisible();
  const ranking = getTeamRankingSummary(texas)!;
  await expect(field.getByText(`${ranking.rankedOpponents.length} of ${ranking.opponentCount} opponents ranked.`, { exact: true })).toBeVisible();
  await expect(field.locator("li")).toHaveCount(ranking.rankedOpponents.length);
  for (const [phase, label] of [["upcoming", "Upcoming"], ["played", "Played"], ["updates", "Game updates"]] as const) {
    const opponents = ranking.rankedOpponents.filter((opponent) => opponent.phase === phase);
    const group = field.getByRole("list", { name: new RegExp(label) });
    await expect(group).toHaveCount(opponents.length ? 1 : 0);
    for (const opponent of opponents) {
      const row = group.getByRole("listitem").filter({ hasText: `${formatSite(opponent.site)} ${opponent.opponent}` });
      await expect(row).toContainText(opponent.dateLabel);
      if (opponent.result) await expect(row).toContainText(`${opponent.result.teamScore}–${opponent.result.opponentScore}`);
    }
  }
});

test("this week carries a headline, a takeaway, and the outlet behind it", async ({ page }) => {
  await page.goto("/teams/utah-state-football");
  await page.getByText(/^Previous briefing ·/).click();
  const news = page.locator('[aria-labelledby="news-heading"]');

  const firstStory = getWeeklyEdition(utahState.slug)!.items[0];
  await expect(news.locator("li").first()).toContainText(firstStory.headline);
  await expect(news.getByText(firstStory.tldr, { exact: true })).toBeVisible();
  await expect(news.getByText(firstStory.outlet, { exact: false }).first()).toBeVisible();

  // No outlet owns the list. The first Texas package was three of five from
  // one national masthead, which is one desk's read of the week presented as
  // the week.
  const outlets = await news.locator("li p:last-child").allInnerTexts();
  const mastheads = outlets.map((line) => line.split("·")[0].trim());
  const counts = new Map<string, number>();
  for (const masthead of mastheads) {
    counts.set(masthead, (counts.get(masthead) ?? 0) + 1);
  }
  expect(new Set(mastheads).size).toBeGreaterThanOrEqual(3);
  expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);

  // The summary is ours; the reporting is not. Every item has to link out to
  // the thing it was summarised from.
  const links = news.locator("a");
  await expect(links).toHaveCount(5);
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute("href", /^https:\/\//);
    await expect(link).toHaveAttribute("rel", /noopener/);
  }
});

test("chat answers a poll question from the poll, not the schedule", async ({ request }) => {
  const response = await request.post("/api/chat", {
    data: { message: "Is Utah State ranked?", teamSlug: "utah-state-football" },
  });
  const body = (await response.json()) as { answer: string; citations: Array<{ title: string }> };

  expect(body.answer).toContain("not ranked");
  // Retrieval ranks the twelve schedule rows above one poll entry, so this
  // used to come back as a schedule recital under a poll question.
  expect(body.citations.map((citation) => citation.title)).toContain(`AP Top 25: ${getTeamRankingSummary(getTeamConfig("utah-state-football")!)!.weekLabel}`);
});

test("health and ingest APIs respond", async ({ request }) => {
  const health = await request.get("/api/health");
  expect(health.ok()).toBe(true);
  const healthBody = (await health.json()) as {
    ok: boolean;
    enabledTeams: string[];
  };
  expect(healthBody.ok).toBe(true);
  expect(healthBody.enabledTeams).toEqual(enabledTeamSlugs);

  const ingest = await request.post("/api/ingest", {
    data: { teamSlug: "texas-football" },
  });
  expect(ingest.ok()).toBe(true);
  const ingestBody = (await ingest.json()) as {
    teamSlug: string;
    documentCount: number;
  };
  expect(ingestBody.teamSlug).toBe("texas-football");
  // Schedule rows, two official links, ranking sources, and the edition's
  // published notes and stories. Editorial refreshes can change the note count.
  const edition = getPublishedEdition(texas.slug)!;
  expect(ingestBody.documentCount).toBe(getTeamSchedule(texas.slug)!.games.length + 2 + getRankingDocuments(texas).length + edition.notes.length + edition.items.length);
});

test("chat API returns named sources", async ({ request }) => {
  const response = await request.post("/api/chat", {
    data: {
      teamSlug: "texas-football",
      message: "Give me the next-game briefing.",
    },
  });

  expect(response.ok()).toBe(true);
  const body = (await response.json()) as {
    answer: string;
    citations: Array<{ title: string }>;
  };
  expect(body.answer).toContain(texasNext.opponent);
  expect(body.citations.length).toBeGreaterThanOrEqual(2);
});

test("chat does not cite unrelated coverage for an unreported named subject", async ({ request }) => {
  const response = await request.post("/api/chat", {
    data: {
      teamSlug: "texas-football",
      message: "What happened to TyAnthony Smith?",
    },
  });

  expect(response.ok()).toBe(true);
  const body = (await response.json()) as {
    answer: string;
    citations: unknown[];
    freshness: { coverage: string; schedule: string };
    mode: string;
  };
  expect(body.answer).toContain("could not verify a reliable current report about TyAnthony Smith");
  expect(body.citations).toEqual([]);
  expect(body.mode).toBe("no-context");
  expect(body.freshness.coverage).toBe(`Coverage updated ${formatCaptureDate(getPublishedEdition(texas.slug)!.publishedAt)}.`);
  expect(body.freshness.schedule).toBe(`Schedule updated ${formatCaptureDate(getTeamSchedule(texas.slug)!.capturedAt)}.`);
});

test("chat API streams citations, answer text, and completion metadata", async ({ request }) => {
  const response = await request.post("/api/chat", {
    headers: { Accept: "text/event-stream" },
    data: {
      teamSlug: "texas-football",
      message: "Give me the next-game briefing.",
    },
  });

  expect(response.ok()).toBe(true);
  const body = await response.text();
  expect(body).toContain("event: citations");
  expect(body).toContain("event: delta");
  expect(body).toContain("event: done");
});

test("chat streams a cited answer and keeps it across views", async ({ page }) => {
  await page.goto("/teams/texas-football");
  await page.getByLabel("Ask Section One").fill("Give me the next-game briefing.");
  await page.getByRole("button", { name: "Ask", exact: true }).click();

  await expect(page.getByText(texasNextAnswer)).toBeVisible();
  await expect(page.getByRole("link", { name: /Texas football 2026 schedule/i })).toBeVisible();

  await page.getByRole("tab", { name: "Matchup" }).click();
  await expect(page.getByText(texasNextAnswer)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your signal" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Sources" })).toBeVisible();

  await page.getByRole("tab", { name: "Schedule" }).click();
  await expect(page.getByText("Give me the next-game briefing.")).toBeVisible();
});

test("the answer uses a reading column and a responsive source rail", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/teams/texas-football");
  await page.getByLabel("Ask Section One").fill("Give me the next-game briefing.");
  await page.getByRole("button", { name: "Ask", exact: true }).click();

  const answer = page.getByText(texasNextAnswer);
  const sources = page.getByRole("complementary", { name: "Sources" });
  const threadHeading = page
    .getByRole("heading", { name: "Your signal" })
    .locator("..")
    .locator("..");
  const chatPanel = page.getByTestId("team-chat-panel");
  await expect(answer).toBeVisible();
  await expect(sources).toBeVisible();

  const desktopHeadingBox = await threadHeading.boundingBox();
  const desktopPanelBox = await chatPanel.boundingBox();
  const desktopAnswerBox = await answer.boundingBox();
  const desktopSourceBox = await sources.boundingBox();
  expect(desktopHeadingBox).not.toBeNull();
  expect(desktopPanelBox).not.toBeNull();
  expect(desktopAnswerBox).not.toBeNull();
  expect(desktopSourceBox).not.toBeNull();
  expect(desktopHeadingBox!.width).toBeGreaterThan(desktopPanelBox!.width * 0.8);
  expect(desktopAnswerBox!.y).toBeGreaterThan(
    desktopHeadingBox!.y + desktopHeadingBox!.height,
  );
  expect(desktopSourceBox!.x).toBeGreaterThan(desktopAnswerBox!.x);
  expect(Math.abs(desktopSourceBox!.y - desktopAnswerBox!.y)).toBeLessThan(100);

  await page.setViewportSize({ width: 375, height: 900 });
  const mobileAnswerBox = await answer.boundingBox();
  const mobileSourceBox = await sources.boundingBox();
  expect(mobileAnswerBox).not.toBeNull();
  expect(mobileSourceBox).not.toBeNull();
  expect(mobileSourceBox!.y).toBeGreaterThan(
    mobileAnswerBox!.y + mobileAnswerBox!.height,
  );

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

// "Ask about this" hands the fan a composer they can see. Focus alone used to
// leave the caret in a dock far below the board, so the button appeared to do
// nothing on the layout where the board and the composer are stacked.
test("Ask about this brings an off-screen composer to the fan", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/teams/texas-football#matchup");
  await page.evaluate(() => window.scrollTo(0, 0));

  const composer = page.getByTestId("chat-composer");
  const cue = page.getByRole("button", { name: /Ask about this/ });

  // Same reason as the test below: settle the page where the click will happen
  // before asserting the precondition, so the harness's pre-click scroll cannot
  // be mistaken for the product's.
  await cue.scrollIntoViewIfNeeded();
  await expect(composer).not.toBeInViewport();

  await cue.click();

  await expect(composer).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel("Ask Section One")).toBeFocused();
  await expect(page.getByLabel("Ask Section One")).not.toHaveValue("");
});

// The other half of the rule: a composer already on screen must not be yanked
// under the fan, which is what an unconditional scroll would do on the layout
// where the dock is a visible sidebar.
test("Ask about this does not move a composer that is already visible", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/teams/texas-football#matchup");

  const composer = page.getByTestId("chat-composer");
  const cue = page.getByRole("button", { name: /Ask about this/ });

  // Playwright scrolls a target into view before clicking it, so the baseline
  // has to be taken from where the click will actually happen. Reading it at
  // load instead made the harness's own scroll look like the app's: on a runner
  // the cue sits below the fold at this size, Playwright moved the page 346px
  // to reach it, and the test blamed that on the product. It passed locally
  // only because the cue happened to be above the fold there.
  await cue.scrollIntoViewIfNeeded();
  await expect(composer).toBeInViewport({ ratio: 1 });

  const before = await page.evaluate(() => window.scrollY);
  await cue.click();

  await expect(page.getByLabel("Ask Section One")).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
});

// The composer sizes to its dock, not to the window. At 1440px the Matchup
// dock is ~316px wide, and a viewport media query used to open the threaded
// composer into three columns there and squeeze the field to ~136px.
test("the composer keeps a usable field in a narrow dock", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/teams/texas-football#matchup");

  const field = await page.getByLabel("Ask Section One").boundingBox();
  expect(field!.width).toBeGreaterThan(200);

  // The caption is ornament and gives up its room first; the field does not.
  await expect(page.getByText("Follow up")).toBeHidden();
});

test("chat supports a sourced follow-up", async ({ page }) => {
  await page.goto("/teams/texas-football");
  await page.getByLabel("Ask Section One").fill("Give me the next-game briefing.");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText(texasNextAnswer)).toBeVisible();

  await page.getByLabel("Ask Section One").fill(`How does ${texasLeadNote.topics.find((topic) => topic !== "opponent") ?? texasNext.opponent} look?`);
  await page.getByRole("button", { name: "Ask", exact: true }).click();

  await expect(page.getByText(`How does ${texasLeadNote.topics.find((topic) => topic !== "opponent") ?? texasNext.opponent} look?`)).toBeVisible();

  // Asserted on sourcing rather than on wording. This question escalates now,
  // so its text comes from whichever answer path is live: a model where a key
  // is configured, the composer where none is. What has to hold either way is
  // that the follow-up is answered from the current team material and that the
  // first exchange is still on screen. Pinning the old template's prose here
  // was really testing which branch ran.
  const thread = page.locator("[aria-live='polite']").last();
  await expect(thread.getByText(texasNext.opponent, { exact: false }).first()).toBeVisible();
  await expect(
    page.getByTestId("team-chat-panel").getByText(texasLeadNote.title, { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Give me the next-game briefing.")).toBeVisible();
});
test("full schedules show completed results from each team's perspective", async ({ page }) => {
  for (const slug of ["texas-football", "utah-state-football", "ohio-state-football", "lsu-football"]) {
    await page.goto(`/teams/${slug}#schedule`);
    await expect(page.getByRole("tab", { name: "Schedule", exact: true })).toHaveAttribute("aria-selected", "true");
    const schedule = getTeamSchedule(slug)!;
    const rows = page.getByTestId("schedule-strip").getByRole("listitem");
    await expect(rows).toHaveCount(schedule.games.length);
    for (const [index, game] of schedule.games.entries()) {
      const row = rows.nth(index);
      if (game.status === "final") {
        await expect(row.getByText("Final", { exact: true })).toBeVisible();
        if (game.result) await expect(row).toContainText(`${game.result.teamScore}–${game.result.opponentScore}`);
        await expect(row.getByText(game.kickoff, { exact: true })).toHaveCount(0);
      } else {
        await expect(row.getByText("Final", { exact: true })).toHaveCount(0);
      }
    }
  }
});


test("played opponents retain their AP rank at kickoff with a linked source and final score", async ({ page }) => {
  await page.goto("/teams/texas-football");
  const played = page.getByRole("list", { name: /Played.*AP at kickoff/ });
  const osu = played.locator("li").filter({ hasText: "Ohio State" });
  await expect(osu).toContainText("W");
  await expect(osu).toContainText("24–23");
  await expect(osu.getByRole("link", { name: "No. 1 Ohio State, AP rank at kickoff: source" })).toHaveAttribute("href", "https://www.espn.com/college-football/game/_/gameId/401856682");
  await page.goto("/teams/ohio-state-football");
  await expect(page.getByRole("list", { name: /Played/ }).getByRole("link", { name: "No. 4 Texas, AP rank at kickoff: source" })).toBeVisible();
});

for (const theme of ["light", "dark"]) {
  test(`the unranked standing stays inside its rail (${theme})`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("section-one-theme", value), theme);
    for (const width of [320, 375, 959, 960, 1023, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto("/teams/utah-state-football");
      const fits = await page.locator('[data-unranked="true"]').evaluate((element) => {
        const figure = element.getBoundingClientRect();
        const rail = element.closest("section")!.getBoundingClientRect();
        return figure.right <= rail.right && element.scrollWidth <= element.clientWidth;
      });
      expect(fits, `${theme} at ${width}px`).toBe(true);
    }
  });
}
