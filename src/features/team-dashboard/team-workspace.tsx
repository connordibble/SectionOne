"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { ExternalLink, Moon, Sun } from "lucide-react";
import { TeamSwitcher } from "@/features/navigation/team-switcher";
import { SectionMark } from "@/features/brand/section-mark";
import { Wordmark } from "@/features/brand/wordmark";
import type { TeamConfig } from "@/config/team";
import type {
  KickoffCountdown,
  ScheduleGame,
  TeamSchedule,
} from "@/server/schedule/schedule";
import type { TeamRankingSummary } from "@/server/sources/rankings";
import type { PostseasonView as PostseasonViewData } from "@/lib/postseason/view";
import { formatNewsDate } from "@/lib/news-date";
import type { WeeklyEdition } from "@/server/sources/weekly";
import { PostseasonSection } from "./postseason-section";
import { PostseasonView } from "./postseason-view";
import { RankingSection } from "./ranking-section";
import { SchedulePreview } from "./schedule-preview";
import { SignalBoard, type WorkspaceSignal } from "./signal-board";
import { TeamChat, type ChatCitation, type DraftRequest } from "./team-chat";
import styles from "./team-workspace.module.css";
import { safeExternalHref } from "@/lib/safe-url";

export type WorkspaceView = "brief" | "matchup" | "schedule" | "postseason";
type ThemeMode = "light" | "dark";

type TeamOption = {
  slug: string;
  shortName: string;
  conference: string;
};

type TeamWorkspaceProps = {
  countdown: KickoffCountdown;
  leadSourceTitle: string;
  nextGame?: ScheduleGame;
  postseason?: PostseasonViewData;
  ranking?: TeamRankingSummary;
  schedule?: TeamSchedule;
  scheduleCapturedLabel?: string;
  signals: WorkspaceSignal[];
  starterCitations: ChatCitation[];
  team: TeamConfig;
  teamOptions: TeamOption[];
  themeStyle: CSSProperties;
  weekly?: WeeklyEdition;
};

const allViews: Array<{ id: WorkspaceView; label: string }> = [
  { id: "brief", label: "Brief" },
  { id: "matchup", label: "Matchup" },
  { id: "schedule", label: "Schedule" },
  { id: "postseason", label: "Postseason" },
];

const themeOrder: ThemeMode[] = ["light", "dark"];
const themeLabels: Record<ThemeMode, string> = {
  light: "Light",
  dark: "Dark",
};

export function TeamWorkspace({
  countdown,
  leadSourceTitle,
  nextGame,
  postseason,
  ranking,
  schedule,
  scheduleCapturedLabel,
  signals,
  starterCitations,
  team,
  teamOptions,
  themeStyle,
  weekly,
}: TeamWorkspaceProps) {
  // A season without postseason rules has no fourth view, rather than an
  // empty one.
  const hasPostseason = Boolean(postseason);
  const views = useMemo(
    () => (hasPostseason ? allViews : allViews.filter((view) => view.id !== "postseason")),
    [hasPostseason],
  );
  const [activeView, setActiveView] = useState<WorkspaceView>("brief");
  const [themeMode, setThemeMode] = useState<ThemeMode>("light");
  const [draftRequest, setDraftRequest] = useState<DraftRequest>();
  const draftId = useRef(0);
  useEffect(() => {
    const syncHash = (focusTab = false) => {
      const hashView = window.location.hash.slice(1);
      const nextView = views.some((view) => view.id === hashView) ? hashView as WorkspaceView : "brief";

      setActiveView(nextView);

      if (focusTab) {
        window.requestAnimationFrame(() => {
          document.getElementById(`tab-${nextView}`)?.focus({ preventScroll: true });
        });
      }
    };

    const syncHistory = () => syncHash(true);

    const frame = window.requestAnimationFrame(() => {
      const savedTheme = window.localStorage.getItem("section-one-theme");

      if (isThemeMode(savedTheme)) {
        setThemeMode(savedTheme);
      }
      syncHash();
    });
    window.addEventListener("hashchange", syncHistory);
    window.addEventListener("popstate", syncHistory);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", syncHistory);
      window.removeEventListener("popstate", syncHistory);
    };
  }, [views]);

  function selectView(view: WorkspaceView, options: { focusTab?: boolean } = {}) {
    setActiveView(view);

    const url = new URL(window.location.href);
    url.hash = view === "brief" ? "" : view;
    if (window.location.hash !== url.hash) {
      window.history.pushState(window.history.state, "", url);
    }

    if (options.focusTab) {
      window.requestAnimationFrame(() => {
        document.getElementById(`tab-${view}`)?.focus({ preventScroll: true });
      });
    }
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLElement>) {
    const currentIndex = views.findIndex((view) => view.id === activeView);
    let nextIndex: number | undefined;

    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % views.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + views.length) % views.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = views.length - 1;
    }

    if (nextIndex === undefined) {
      return;
    }

    event.preventDefault();
    const nextView = views[nextIndex];
    selectView(nextView.id);
    event.currentTarget
      .querySelector<HTMLButtonElement>(`#tab-${nextView.id}`)
      ?.focus({ preventScroll: true });
  }

  function cycleTheme() {
    const nextTheme = themeOrder[(themeOrder.indexOf(themeMode) + 1) % themeOrder.length];
    setThemeMode(nextTheme);
    window.localStorage.setItem("section-one-theme", nextTheme);
  }

  function requestSignalPrompt(prompt: string) {
    draftId.current += 1;
    setDraftRequest({ id: draftId.current, value: prompt });
  }

  return (
    <main
      className={`team-theme ${styles.shell}`}
      data-theme={themeMode}
      data-view={activeView}
      style={themeStyle}
    >
      <a
        className={styles.skipLink}
        href="#workspace-panel"
        onClick={(event) => {
          event.preventDefault();
          const target = document.getElementById("workspace-panel");
          target?.focus({ preventScroll: true });
          target?.scrollIntoView({ block: "start" });
        }}
      >
        Skip to content
      </a>

      <header className={styles.masthead}>
        <div className={styles.editionBar}>
          <div className={styles.editionBarInner}>
            <p className={styles.issueLine}>
              {postseason?.outlook.note?.label ?? team.referenceLabel} · {team.conference}
            </p>
            <p className={styles.editionNote}>
              <span>{postseason?.outlook.note ? postseason.outlook.season : "Saturday edition"}</span>
              <span aria-hidden="true">/</span>
              <span>Independent</span>
            </p>
          </div>
        </div>

        <div className={styles.mastheadInner}>
          <div className={styles.brandSlot}>
            <Wordmark />
          </div>

          <nav
            aria-label="Coverage views"
            aria-orientation="horizontal"
            className={styles.tabs}
            onKeyDown={handleTabKeyDown}
            role="tablist"
          >
            {views.map((view) => (
              <button
                aria-controls="workspace-panel"
                aria-selected={activeView === view.id}
                className={styles.tab}
                id={`tab-${view.id}`}
                key={view.id}
                onClick={() => selectView(view.id)}
                role="tab"
                tabIndex={activeView === view.id ? 0 : -1}
                type="button"
              >
                {view.label}
              </button>
            ))}
          </nav>

          <div className={styles.headerControls}>
            <TeamSwitcher teamOptions={teamOptions} value={team.slug} />
            <button
              aria-label={`Color theme: ${themeLabels[themeMode]}. Change theme.`}
              className={styles.themeToggle}
              onClick={cycleTheme}
              title={`Theme: ${themeLabels[themeMode]}`}
              type="button"
            >
              {themeMode === "light" ? <Sun aria-hidden="true" /> : null}
              {themeMode === "dark" ? <Moon aria-hidden="true" /> : null}
              <span>{themeLabels[themeMode]}</span>
            </button>
          </div>
        </div>
      </header>

      {activeView !== "brief" && nextGame ? (
        <GameStrip countdown={countdown} game={nextGame} teamName={team.shortName} />
      ) : null}

      <div className={styles.workspace} data-view={activeView}>
        <section
          aria-labelledby={`tab-${activeView}`}
          className={`${styles.primaryView} ${styles.viewEntrance}`}
          id="workspace-panel"
          role="tabpanel"
          tabIndex={-1}
        >
          {activeView === "brief" ? (
            <BriefView
              countdown={countdown}
              game={nextGame}
              issueLabel={team.referenceLabel}
              lead={team.editorial.lead}
              leadSourceTitle={leadSourceTitle}
              onOpenPostseason={() => selectView("postseason", { focusTab: true })}
              postseason={postseason?.outlook}
              ranking={ranking}
              signals={signals}
              teamName={team.shortName}
              weekly={weekly}
            />
          ) : null}
          {activeView === "matchup" ? (
            <SignalBoard
              archiveLabel={postseason?.outlook.note && weekly ? `Previous matchup · ${formatNewsDate(weekly.publishedAt)}` : undefined}
              onAsk={requestSignalPrompt}
              signals={signals}
              thesis={team.editorial.matchup.thesis}
            />
          ) : null}
          {activeView === "schedule" ? (
            <SchedulePreview
              nextGameId={nextGame?.id}
              schedule={schedule}
              variant="full"
            />
          ) : null}
          {activeView === "postseason" && postseason ? (
            <PostseasonView teamName={team.shortName} view={postseason} />
          ) : null}
        </section>

        <aside className={styles.chatDock} data-testid="team-chat-panel">
          <TeamChat
            draftRequest={draftRequest}
            mode={activeView}
            starterRead={postseason?.outlook.note ? {
              question: nextGame ? "Who plays next?" : "What’s next for the program?",
              answer: nextGame ? `${team.shortName} ${siteWord(nextGame.site)} ${nextGame.opponent} · ${nextGame.dateLabel} · ${nextGame.kickoff}` : postseason.outlook.note.detail ?? postseason.outlook.note.text,
              citations: [{ id: "postseason", provider: team.shortName, title: postseason.outlook.note.label, sourceUrl: postseason.outlook.note.detailUrl ?? postseason.outlook.note.sourceUrl }],
            } : {
              question: team.editorial.matchup.question,
              answer: team.editorial.matchup.answer,
              citations: starterCitations,
            }}
            suggestedPrompts={team.suggestedPrompts}
            tagline={team.tagline}
            teamSlug={team.slug}
          />
        </aside>

        {activeView === "brief" ? (
          <section className={styles.secondaryView}>
            <SchedulePreview
              nextGameId={nextGame?.id}
              onOpenSchedule={() => selectView("schedule", { focusTab: true })}
              schedule={schedule}
              variant="compact"
            />
          </section>
        ) : null}
      </div>

      <footer className={styles.footer} data-testid="source-colophon">
        <div className={styles.footerInner}>
          <SectionMark className={styles.footerMark} />
          <div className={styles.footerCopy}>
            <p>
              <strong>Section One</strong>
              {scheduleCapturedLabel ? ` · Schedule updated ${scheduleCapturedLabel}` : ""}
            </p>
            <p>{team.sourcePolicy.disclaimer}</p>
          </div>
        </div>
      </footer>
    </main>
  );
}

// Headline, then the one sentence that says why a fan should care, then who
// reported it. The link is the point: we are asking a fan to trust a summary,
// and the least we can do is hand them the thing it was summarised from.
function WeeklyNewsSection({ weekly, archived }: { weekly: WeeklyEdition; archived?: boolean }) {
  return (
    <section aria-labelledby="news-heading" className={styles.newsSection}>
      <div className={styles.sectionHeadingRow}>
        <h2 id="news-heading">{archived ? "Earlier coverage" : "This week"}</h2>
        <p className={styles.sectionAside}>Updated {formatNewsDate(weekly.publishedAt)}</p>
      </div>

      <p className={styles.newsSummary}>{weekly.summary}</p>

      <ol className={styles.newsList}>
        {weekly.items.map((item, index) => {
          // Items are filtered at ingest, so this should always be a link.
          // Kept as a guard because this is the sink: React renders
          // `javascript:` in an href with nothing but a console warning.
          const href = safeExternalHref(item.url);

          return (
          <li key={item.id}>
            <span className={`${styles.newsNumber} tnum`}>
              {String(index + 1).padStart(2, "0")}
            </span>
            <div>
              <h3>
                {href ? (
                  <a href={href} rel="noopener noreferrer" target="_blank">
                    <span>{item.headline}</span>
                    <ExternalLink aria-hidden="true" />
                    <span className={styles.visuallyHidden}>Opens in a new tab</span>
                  </a>
                ) : (
                  <span>{item.headline}</span>
                )}
              </h3>
              <p>{item.tldr}</p>
              <p className={styles.newsMeta}>
                {item.outlet} · {formatNewsDate(item.publishedAt)}
              </p>
            </div>
          </li>
          );
        })}
      </ol>
    </section>
  );
}

function BriefView({
  countdown,
  game,
  issueLabel,
  lead,
  leadSourceTitle,
  onOpenPostseason,
  postseason,
  ranking,
  signals,
  teamName,
  weekly,
}: {
  countdown: KickoffCountdown;
  game?: ScheduleGame;
  issueLabel: string;
  lead: TeamConfig["editorial"]["lead"];
  leadSourceTitle: string;
  onOpenPostseason: () => void;
  postseason?: PostseasonViewData["outlook"];
  ranking?: TeamRankingSummary;
  signals: WorkspaceSignal[];
  teamName: string;
  weekly?: WeeklyEdition;
}) {
  const note = postseason?.note;
  const gameDay = game?.date
    ? new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(
        new Date(`${game.date}T12:00:00Z`),
      )
    : "this week";

  return (
    <div className={styles.briefView}>
      <section className={styles.briefLead} data-testid="kickoff-lead">
        <div className={styles.matchupLead}>
          <p className={styles.heroKicker}>
            <span>{note?.label ?? "The Saturday read"}</span>
            <span>{note && postseason ? postseason.season : issueLabel}</span>
          </p>
          <h1>
            {game ? `${teamName} ${siteWord(game.site)} ${game.opponent}` : note ? teamName : `${teamName} kickoff`}
          </h1>
          {game ? (
            <p className={`${styles.gameMeta} tnum`}>
              {game.dateLabel} · {game.kickoff} · {game.tv ?? "TV to be announced"}
            </p>
          ) : (
            <p className={styles.gameMeta}>{note && postseason ? `${postseason.record.wins}–${postseason.record.losses}` : "The next kickoff has not been posted."}</p>
          )}
          {game ? <p className={styles.venue}>{game.venue}</p> : null}
          <p className={styles.leadTakeaway}>
            <span>{note ? "The read" : "The line"}</span>
            {note ? <b className={styles.seasonRead}>{note.text}</b> : <strong>{lead.headline}</strong>}
          </p>
        </div>

        {note && !game && postseason ? (
          <div className={styles.offseasonPanel}>
            <p className={styles.sectionFolio}>Looking ahead</p>
            <p className={styles.readBody}>{note.detail ?? "No further game is scheduled."}</p>
            <button className={styles.scheduleLink} onClick={onOpenPostseason} type="button">
              Bracket, rankings and dates
            </button>
          </div>
        ) : <GameFieldObject countdown={countdown} game={game} teamName={teamName} />}
      </section>

      {note ? (
        <p className={styles.seasonSources}>
          <a href={note.sourceUrl} rel="noreferrer" target="_blank">Postseason source</a>
          {note.detailUrl ? <> · <a href={note.detailUrl} rel="noreferrer" target="_blank">Program update</a></> : null}
          {postseason ? <> · <a href={postseason.scheduleSourceUrl} rel="noreferrer" target="_blank">Season results</a></> : null}
        </p>
      ) : <div className={styles.briefColumns}>
        <section className={styles.mattersSection}>
          <div className={styles.sectionHeadingRow}>
            <p className={styles.sectionFolio}>01 / The plan</p>
            <h2>What matters {gameDay}</h2>
          </div>
          <ol className={styles.mattersList}>
            {signals.slice(0, 3).map((signal, index) => (
              <li key={signal.id}>
                <span className={`${styles.matterNumber} tnum`}>
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3>{signal.title}</h3>
                  <p>{signal.summary}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className={styles.readSection}>
          <p className={styles.sectionFolio}>02 / Desk read</p>
          <h2>The read</h2>
          <p className={styles.readBody}>{lead.body}</p>
          <p className={styles.readSource}>{leadSourceTitle}</p>
        </section>
      </div>}

      <div className={styles.briefLower}>
        {ranking || postseason ? (
          <div className={styles.standingRail}>
            {ranking ? <RankingSection ranking={ranking} teamName={teamName} /> : null}
            {postseason && (!note || game) ? <PostseasonSection onOpen={onOpenPostseason} outlook={postseason} /> : null}
          </div>
        ) : null}
        {weekly && note ? (
          <details className={styles.previousBrief}>
            <summary>Previous briefing · {formatNewsDate(weekly.publishedAt)}</summary>
            <section className={styles.readSection}>
              <h2>{lead.headline}</h2>
              <p className={styles.readBody}>{lead.body}</p>
              <p className={styles.readSource}>{leadSourceTitle}</p>
            </section>
            <WeeklyNewsSection archived weekly={weekly} />
          </details>
        ) : weekly ? <WeeklyNewsSection weekly={weekly} /> : null}
      </div>
    </div>
  );
}

function GameFieldObject({
  countdown,
  game,
  teamName,
}: {
  countdown: KickoffCountdown;
  game?: ScheduleGame;
  teamName: string;
}) {
  const label = countdownLabel(countdown);

  return (
    <div
      aria-label={`Kickoff clock: ${label}`}
      className={styles.gameFieldObject}
      data-testid="game-field-object"
      role="img"
    >
      {/* Two layers, because they want opposite things from the same box.
          The grid is ruling and should reach every edge; the lines are
          straight either way. The route carries meaning and must stay whole —
          drawing both in one sliced SVG is what cropped the arrowhead off the
          end of it.

          Both stretch. The route used to say `meet`, which gave the element an
          intrinsic 640:420 ratio: with `inset` setting all four sides it then
          sized itself 798px tall inside a 384px panel and the panel showed a
          cropped middle band of the arc, cutting straight through the
          countdown. `none` drops that ratio, so the inset box governs at every
          width and the route keeps its own margins from the path coordinates
          rather than from luck. Stretching cannot crop the arrowhead. */}
      <div aria-hidden="true" className={styles.fieldDrawing}>
        <svg className={styles.fieldGridLayer} preserveAspectRatio="none" viewBox="0 0 640 420">
          <g className={styles.fieldYardLines}>
            <path d="M80 0V420" />
            <path d="M176 0V420" />
            <path d="M272 0V420" />
            <path d="M368 0V420" />
            <path d="M464 0V420" />
            <path d="M560 0V420" />
            <path d="M0 88H640" />
            <path d="M0 210H640" />
            <path d="M0 332H640" />
          </g>
        </svg>
        <svg
          className={styles.fieldRouteLayer}
          preserveAspectRatio="none"
          viewBox="0 0 640 420"
        >
          <g className={styles.fieldHashMarks}>
            <path d="M128 174V194M128 226V246M224 174V194M224 226V246" />
            <path d="M320 174V194M320 226V246M416 174V194M416 226V246" />
            <path d="M512 174V194M512 226V246" />
          </g>
          <path className={styles.fieldRoute} d="M120 302C212 302 236 264 288 206S404 108 512 108" />
        </svg>
        {/* The route's two ends live outside the stretched layer, because a
            stretched circle is an ellipse and a stretched arrowhead is a
            smear. They are placed at the same coordinates the path uses —
            the tail at (120,302) and the head at (512,108) of the 640×420
            viewBox — so they stay on the line at every panel size while
            keeping their own shape. */}
        <span aria-hidden="true" className={styles.fieldRouteTail} />
        <span aria-hidden="true" className={styles.fieldRouteHead} />
      </div>

      {/* Drawn in the field's own ink, so it reads as a mark on the surface
          rather than a badge stuck to it. Small and cornered: the figure is
          what this panel is for. */}
      <SectionMark className={styles.fieldMark} />

      <p className={styles.fieldObjectLabel}>Kickoff clock</p>
      <div className={styles.fieldCountdown}>
        <CountdownFigure countdown={countdown} />
      </div>
      <div className={styles.fieldObjectFooter}>
        <span>{game ? `${teamName} ${siteWord(game.site)} ${game.opponent}` : teamName}</span>
        <span className="tnum">{game?.kickoff ?? "Kickoff TBD"}</span>
      </div>
    </div>
  );
}

function CountdownFigure({ countdown }: { countdown: KickoffCountdown }) {
  if (countdown.state === "today") {
    return <p className={styles.todayFigure}>Today</p>;
  }

  if (countdown.state === "unscheduled") {
    return <p className={styles.tbdFigure}>TBD</p>;
  }

  return (
    <p className={styles.countdownFigure}>
      <span className="tnum">{countdown.days}</span>
      <span>{countdown.days === 1 ? "day out" : "days out"}</span>
    </p>
  );
}

function countdownLabel(countdown: KickoffCountdown): string {
  if (countdown.state === "today") {
    return "Today";
  }

  if (countdown.state === "unscheduled") {
    return "Kickoff to be announced";
  }

  return `${countdown.days} ${countdown.days === 1 ? "day" : "days"} out`;
}

function GameStrip({
  countdown,
  game,
  teamName,
}: {
  countdown: KickoffCountdown;
  game: ScheduleGame;
  teamName: string;
}) {
  const countdownLabel =
    countdown.state === "scheduled"
      ? `${countdown.days} ${countdown.days === 1 ? "day" : "days"}`
      : countdown.state === "today"
        ? "Today"
        : "Kickoff TBD";

  return (
    <section aria-label="Next game" className={styles.gameStrip}>
      <div className={styles.gameStripInner} data-testid="game-strip-inner">
        <p className={`${styles.stripCountdown} tnum`}>{countdownLabel}</p>
        <p className={styles.stripMatchup}>
          {teamName} {siteWord(game.site)} {game.opponent}
        </p>
        <p className={`${styles.stripMeta} tnum`}>
          {shortDate(game.dateLabel)} · {game.kickoff} · {game.tv ?? "TV TBD"}
        </p>
      </div>
    </section>
  );
}

function siteWord(site: ScheduleGame["site"]): string {
  return site === "away" ? "at" : "vs";
}

function shortDate(dateLabel: string): string {
  return dateLabel.replace(/^\w+day,\s*/, "");
}

function isThemeMode(value: string | null): value is ThemeMode {
  return value !== null && themeOrder.includes(value as ThemeMode);
}
