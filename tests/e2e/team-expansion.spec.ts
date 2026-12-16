import { expect, test } from "@playwright/test";
import { enabledTeamSlugs, getTeamConfig } from "../../src/config/team";
import { getNextGame } from "../../src/server/schedule/schedule";
const teams = enabledTeamSlugs.map((slug) => getTeamConfig(slug)!);
const colorAnchors = Object.fromEntries(teams.map((team) => [team.slug,
  [1, 3, 5].map((offset) => Number.parseInt(team.theme.brand!.primary.slice(offset, offset + 2), 16)),
]));

for (const theme of ["light", "dark"] as const) {
  for (const team of teams) {
    test(`${team.shortName}: matchup headlines keep school names whole in ${theme}`, async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem("section-one-theme", value), theme);
      await page.goto(`/teams/${team.slug}`);
      await expect(page.locator("main")).toHaveAttribute("data-theme", theme);
      await page.evaluate(() => document.fonts.ready);
      for (const width of [320, 375, 1280, 1376, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        const brokenWords = await page.locator('[data-testid="kickoff-lead"] h1').evaluate((heading) => {
          const text = heading.firstChild!;
          const bounds = heading.getBoundingClientRect();
          return [...text.textContent!.matchAll(/\S+/g)].flatMap((match) => {
            const range = document.createRange();
            range.setStart(text, match.index!);
            range.setEnd(text, match.index! + match[0].length);
            const rects = [...range.getClientRects()];
            return rects.length !== 1 || rects.some((rect) => rect.right > bounds.right + 1)
              ? [match[0]] : [];
          });
        });
        expect(brokenWords, `${team.shortName} at ${width}px`).toEqual([]);
      }
    });
    test(`${team.shortName}: school colors and conference navigation in ${theme}`, async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem("section-one-theme", value), theme);
      await page.goto(`/teams/${team.slug}`);
      await expect(page.locator("main")).toHaveAttribute("data-theme", theme);
      const switcher = page.getByLabel("Team", { exact: true });
      await expect(switcher).toHaveValue(team.slug);
      const conferences = [...new Set(teams.map((team) => team.conference))].sort();
      await expect(switcher.locator("optgroup")).toHaveCount(conferences.length);
      for (const conference of conferences) {
        const members = teams.filter((team) => team.conference === conference).map((team) => team.shortName).sort();
        await expect(switcher.locator(`optgroup[label="${conference}"] option`)).toHaveText(members);
      }
      // The UA paints optgroup labels black unless we give them the chrome ink.
      const groupColor = await switcher.locator("optgroup").first().evaluate((node) => getComputedStyle(node).color);
      const optionColor = await switcher.locator("option:not(:checked)").first().evaluate((node) => getComputedStyle(node).color);
      expect(groupColor).toBe(optionColor);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/teams/${team.slug}$`));
      const lead = page.getByTestId("kickoff-lead");
      const next = getNextGame(team.slug);
      if (next) {
        await expect(lead).toContainText(next.opponent);
        if (next.tv) await expect(lead).toContainText(next.tv);
        if (next.phase === "postseason") {
          await expect(lead).toContainText(next.dateLabel);
          await expect(lead).toContainText(next.kickoff);
        } else if (next.date) {
          const weekday = new Date(`${next.date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
          await expect(page.getByRole("heading", { name: `What matters ${weekday}`, exact: true })).toBeVisible();
        }
      }
      const rgb = await lead.evaluate((node) => {
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d")!;
        context.fillStyle = getComputedStyle(node).getPropertyValue("--team-stage").trim();
        context.fillRect(0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
      });
      if (colorAnchors[team.slug]) rgb.forEach((value, index) => expect(Math.abs(value - colorAnchors[team.slug][index])).toBeLessThanOrEqual(1));
      await page.getByRole("tab", { name: "Schedule", exact: true }).click();
      if (next) await expect(page.getByRole("tabpanel")).toContainText(next.opponent);
      const other = teams.find((candidate) => candidate.slug !== team.slug);
      if (other) {
        await switcher.selectOption(other.slug);
        await expect(page).toHaveURL(new RegExp(`/teams/${other.slug}$`));
      }
    });
  }
}
