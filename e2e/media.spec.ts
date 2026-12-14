/**
 * Captures the README images and the social card from the running app. Real captures
 * only: `npm run media` builds, serves and photographs each step.
 * Skipped in the normal e2e run.
 */
import { expect, type Page, test } from "@playwright/test";

test.skip(!process.env.MEDIA, "set MEDIA=1 (npm run media) to capture");
test.describe.configure({ mode: "serial" });

const OUT = "docs/media";

async function open(page: Page, hash: string, theme: "light" | "dark", motion: "reduce" | "no-preference" = "reduce") {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: motion });
  await page.goto(`/${hash}`);
  await expect(page.locator("#step h2")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  // Element captures scroll the page; keep the sticky bar from landing on top of them.
  await page.addStyleTag({ content: ".topbar{position:static !important}" });
  await page.waitForTimeout(500);
}

/** Propose the brunch change and approve it, leaving the step at "partly live". */
async function runBrunch(page: Page) {
  await page.goto("/#/change");
  await page.getByRole("button", { name: "Brunch +50c and fix every app" }).click();
  await expect(page.getByTestId("preview")).toBeVisible();
  await page.getByRole("button", { name: "Send for approval" }).click();
  await page.getByRole("button", { name: "Approve and send" }).click();
  await expect(page.getByTestId("approve")).toHaveAttribute("data-status", "partly", { timeout: 20_000 });
}

test("desktop captures", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop");
  test.setTimeout(120_000);

  for (const theme of ["light", "dark"] as const) {
    await open(page, "#/menu", theme);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${OUT}/hero-${theme}.png` });
    await page.locator("#tool").screenshot({ path: `${OUT}/menu-${theme}.png` });
  }

  await open(page, "#/margins", "light");
  await page.locator("#tool").screenshot({ path: `${OUT}/margins-light.png` });
  await open(page, "#/margins", "dark");
  await page.locator("#tool").screenshot({ path: `${OUT}/margins-dark.png` });

  await open(page, "#/change", "light");
  await expect(page.getByTestId("preview")).toBeVisible();
  await page.waitForTimeout(300);
  await page.locator("#tool").screenshot({ path: `${OUT}/change-light.png` });

  // The sweep mid-run: the motion left on and the look slowed, so a lane is caught looking.
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await page.route("**/api/verify", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.goto("/#/change");
  await page.addStyleTag({ content: ".topbar{position:static !important}" });
  await page.getByRole("button", { name: "Brunch +50c and fix every app" }).click();
  await expect(page.getByTestId("preview")).toBeVisible();
  await page.getByRole("button", { name: "Send for approval" }).click();
  await page.getByRole("button", { name: "Approve and send" }).click();
  await expect(page.getByTestId("lane-website")).toHaveAttribute("data-verdict", "live", { timeout: 20_000 });
  await page.waitForTimeout(900);
  await page.getByTestId("sweep").screenshot({ path: `${OUT}/sweeping-light.png` });
  await page.unroute("**/api/verify");
  await expect(page.getByTestId("approve")).toHaveAttribute("data-status", "partly", { timeout: 20_000 });

  // The finished run: Uber Eats said yes and changed nothing, Skip refused.
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.waitForTimeout(300);
    await page.getByTestId("sweep").screenshot({ path: `${OUT}/sweep-${theme}.png` });
  }

  await open(page, "#/log", "light");
  await page.locator("#tool").screenshot({ path: `${OUT}/log-light.png` });

  await open(page, "#/menu", "light");
  await page.locator("#how").screenshot({ path: `${OUT}/how-it-works-light.png` });

  // Social card, 1200 x 630, on a fresh session.
  await page.evaluate(() => localStorage.clear());
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: "public/og.png" });
});

test("mobile captures", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile");
  test.setTimeout(90_000);
  await open(page, "#/menu", "light");
  await page.getByTestId("matrix").screenshot({ path: `${OUT}/mobile-menu-light.png` });
  await runBrunch(page);
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.addStyleTag({ content: ".topbar{position:static !important}" });
    await page.waitForTimeout(300);
    await page.getByTestId("lane-ubereats").screenshot({ path: `${OUT}/mobile-sweep-${theme}.png` });
  }
});
