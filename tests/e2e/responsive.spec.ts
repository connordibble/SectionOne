import { expect, test } from "@playwright/test";

// The split hero is the layout most likely to break quietly, because the panel
// carries its own margin and padding inside a sized track. When the split
// arrived too early those insets ate the track and the countdown clipped out of
// the panel — with no error and nothing to notice unless you were at that exact
// width. The regression that caused it was subtler still: a pre-redesign rule
// split the grid from 40rem up, and the redesign block never declared the
// property, so the legacy value governed every width below the real breakpoint.
//
// This sweeps the supported range and asserts the contract directly.
const SPLIT_AT = 86 * 16;

test("the colophon ends the page at the viewport bottom or below longer content", async ({ page }) => {
  for (const width of [375, 1023, 1024, 1280, 1376, 1920]) {
    await page.setViewportSize({ width, height: 1800 });
    for (const view of ["matchup", "schedule", "brief"]) {
      await page.goto(`/teams/texas-football#${view}`);
      await expect(page.locator("main[data-view]")).toHaveAttribute("data-view", view);
      const report = await page.getByTestId("source-colophon").evaluate(footer => {
        const box = footer.getBoundingClientRect();
        const content = document.querySelector("main > div[data-view]")!.getBoundingClientRect();
        return { bottom: box.bottom + scrollY, contentBottom: content.bottom + scrollY,
          top: box.top + scrollY, viewportHeight: innerHeight, pageHeight: document.documentElement.scrollHeight };
      });
      expect(report.bottom).toBeGreaterThanOrEqual(report.viewportHeight - 1);
      expect(Math.abs(report.bottom - report.pageHeight)).toBeLessThanOrEqual(1);
      expect(report.top).toBeGreaterThanOrEqual(report.contentBottom - 1);
    }
  }
});

test("wrapped article titles leave space for hover underlines", async ({ page }) => {
  for (const width of [375, 768, 1024, 1280, 1376]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/teams/texas-football");
    const previous = page.getByText(/^Previous briefing ·/);
    if (await previous.count()) await previous.click();
    const title = page.locator('[aria-labelledby="news-heading"] h3 a').first();
    // Exercise wrapping regardless of this week's first headline length.
    await title.locator("span").first().evaluate(span => {
      span.textContent = "A long article headline exercises every wrapped line of the link so its hover underline has enough room above the next line at mobile, tablet and desktop widths";
    });
    await title.hover();
    const lines = await title.locator("span").first().evaluate(span => {
      const range = document.createRange();
      range.selectNodeContents(span);
      const style = getComputedStyle(span);
      return { boxes: [...range.getClientRects()].map(box => ({ top: box.top, bottom: box.bottom })),
        fontSize: parseFloat(style.fontSize) };
    });
    expect(lines.boxes.length).toBeGreaterThan(1);
    for (let i = 1; i < lines.boxes.length; i++) {
      expect(lines.boxes[i].top - lines.boxes[i - 1].top).toBeGreaterThanOrEqual(lines.fontSize * 1.2);
    }
  }
});

test("schedule opponents and long kickoff windows stay in their own columns", async ({ page }) => {
  for (const width of [320, 375, 639, 640, 768, 1023, 1024, 1280, 1376]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/teams/texas-football#schedule");
    await expect(page.getByRole("tab", { name: "Schedule", exact: true })).toHaveAttribute("aria-selected", "true");
    const problems = await page.getByTestId("schedule-strip").evaluate(schedule => {
      const issues: string[] = [];
      for (const row of schedule.querySelectorAll("li")) {
        const opponent = row.querySelector("[class*=scheduleOpponent]") as HTMLElement;
        const kickoff = row.querySelector("[class*=scheduleKickoff]") as HTMLElement;
        if (opponent.scrollWidth > opponent.clientWidth + 1 || kickoff.scrollWidth > kickoff.clientWidth + 1) {
          issues.push(`${opponent.textContent}: text exceeds its column`);
        }
        const a = opponent.getBoundingClientRect(), b = kickoff.getBoundingClientRect();
        if (a.right > b.left + 1 && a.left < b.right - 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) {
          issues.push(`${opponent.textContent}: opponent and kickoff overlap`);
        }
      }
      return issues;
    });
    expect(problems, `${width}px: ${problems.join("; ")}`).toEqual([]);
  }
});

const widths = [
  320, 375, 414, 600, 768, 900, 1024, 1200, 1280, 1366, SPLIT_AT - 1, SPLIT_AT, 1440, 1536, 1600,
  1792, 1920, 2560,
];

test("the brief hero stacks until the panel can hold its contents", async ({ page }) => {
  const problems: string[] = [];

  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/teams/texas-football");

    const report = await page.evaluate(() => {
      const lead = document.querySelector("[data-testid=kickoff-lead]") as HTMLElement;
      const panel = document.querySelector("[data-testid=game-field-object]") as HTMLElement;
      const footer = panel.querySelector("[class*=fieldObjectFooter]") as HTMLElement;

      return {
        stacked: getComputedStyle(lead).gridTemplateColumns.trim().split(/\s+/).length === 1,
        panelOverflow: panel.scrollWidth > panel.clientWidth + 1,
        footerOverflow: footer.scrollWidth > footer.clientWidth + 1,
        pageScrollsSideways: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    });

    if (report.stacked !== width < SPLIT_AT) {
      problems.push(`${width}px: stacked=${report.stacked}, expected ${width < SPLIT_AT}`);
    }
    if (report.panelOverflow) {
      problems.push(`${width}px: kickoff panel clips its own contents`);
    }
    if (report.footerOverflow) {
      problems.push(`${width}px: kickoff panel footer clips`);
    }
    if (report.pageScrollsSideways) {
      problems.push(`${width}px: page scrolls horizontally`);
    }
  }

  expect(problems, problems.join("\n")).toEqual([]);
});

// Every carded surface draws all four of its own edges, at every width.
//
// Three separate rules had each been zeroing a single side: two left over from
// when these were ruled sections rather than cards, and one I added to strip
// the old column dividers before the card treatment existed. A card missing one
// edge is invisible in review and obvious on screen, and it only showed up at
// the widths where that rule applied — so it gets asserted rather than eyeballed.
const CARDS = [
  "[class*=readSection]",
  "[class*=scheduleCompact] [class*=scheduleRow]",
  "[class*=promptList] button",
];

test("carded surfaces keep all four edges at every width", async ({ page }) => {
  const problems: string[] = [];

  for (const width of [390, 768, 900, 1280, 1440, 1800]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/teams/utah-state-football");

    for (const selector of CARDS) {
      const edges = await page.evaluate(
        (s) =>
          [...document.querySelectorAll(s)].map((el) => {
            const c = getComputedStyle(el);
            return [
              c.borderTopWidth,
              c.borderRightWidth,
              c.borderBottomWidth,
              c.borderLeftWidth,
            ].join("/");
          }),
        selector,
      );

      edges.forEach((edge, index) => {
        if (edge !== "1px/1px/1px/1px") {
          problems.push(`${width}px ${selector}[${index}] = ${edge}`);
        }
      });
    }
  }

  expect(problems, problems.join("\n")).toEqual([]);
});

// The stylesheet reconciliation moves shared foundations ahead of all state
// and breakpoint rules. These contracts catch source-order regressions where
// a grouped base selector silently starts winning over its individual media
// rule (or the reverse) after those rules are folded together.
test("edition composition keeps one owner at responsive breakpoints", async ({ page }) => {
  const problems: string[] = [];

  for (const width of [768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/teams/texas-football#schedule");
    await expect(page.locator("main[data-view]")).toHaveAttribute("data-view", "schedule");

    const scheduleReport = await page.evaluate(() => {
      const strip = document.querySelector('[data-testid="game-strip-inner"]') as HTMLElement;
      const rows = [...document.querySelectorAll("[class*=scheduleFull] [class*=scheduleRow]")];

      return {
        stripColumns: getComputedStyle(strip).gridTemplateColumns.trim().split(/\s+/).length,
        rowAlignments: rows.map((row) => getComputedStyle(row).alignItems),
      };
    });

    if (scheduleReport.stripColumns !== 3) {
      problems.push(`${width}px: game strip has ${scheduleReport.stripColumns} columns, expected 3`);
    }
    scheduleReport.rowAlignments.forEach((alignment, index) => {
      if (alignment !== "center") {
        problems.push(`${width}px: schedule row ${index} aligns ${alignment}, expected center`);
      }
    });

    await page.goto("/teams/texas-football");
    await expect(page.locator("main[data-view]")).toHaveAttribute("data-view", "brief");
    const briefReport = await page.evaluate(() => {
      const lead = document.querySelector("[data-testid=kickoff-lead]") as HTMLElement;
      const matterNumber = document.querySelector("[class*=matterNumber]");
      const rankingFigure = document.querySelector("[class*=rankingFigure]") as HTMLElement;
      const newsNumber = document.querySelector("[class*=newsNumber]") as HTMLElement;

      return {
        leadAlignment: getComputedStyle(lead).alignItems,
        accentColors: [...(matterNumber ? [matterNumber] : []), rankingFigure, newsNumber].map(
          (element) => getComputedStyle(element).color,
        ),
      };
    });

    const expectedLeadAlignment = width >= SPLIT_AT ? "stretch" : "normal";
    if (briefReport.leadAlignment !== expectedLeadAlignment) {
      problems.push(
        `${width}px: Brief stage aligns ${briefReport.leadAlignment}, expected ${expectedLeadAlignment}`,
      );
    }
    if (new Set(briefReport.accentColors).size !== 1) {
      problems.push(`${width}px: Brief display figures do not share the edition accent`);
    }
  }

  expect(problems, problems.join("\n")).toEqual([]);
});

for (const theme of ["light", "dark"]) {
  test(`compact schedule dates never overlap the opponent at intermediate widths in ${theme}`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("section-one-theme", value), theme);
    for (const width of [320, 639, 640, 768, 900, 1023, 1024, 1280, 1375, 1376, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/teams/miami-football");
      const rows = page.locator('[class*=scheduleCompact] [class*=scheduleRow]');
      await rows.first().waitFor({ state: "visible" });
      // Exercise the three-row layout even late in the season. Like the long
      // headline fixture above, this changes test input, not published facts.
      await rows.evaluateAll((items) => {
        const sample = items.at(-1);
        for (let count = items.length; sample && count < 3; count += 1) {
          sample.parentElement!.append(sample.cloneNode(true));
        }
      });
      await expect(rows).toHaveCount(3);
      for (const row of await rows.all()) {
        const date = await row.locator("time").boundingBox();
        const opponent = await row.locator('[class*=scheduleOpponent]').boundingBox();
        expect(date!.y + date!.height, `${width}px ${theme} date above opponent`).toBeLessThanOrEqual(opponent!.y);
      }
    }
  });
}
