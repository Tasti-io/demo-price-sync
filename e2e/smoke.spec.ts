/**
 * The smoke test, against the built app with the real functions behind it: the menu
 * shows the planted drift, a change is previewed, approved and sent, the second look
 * catches Uber Eats saying yes and changing nothing, both fixes work, the log records
 * it, a rollback is checked too, and reset puts everything back. Desktop and phone.
 */
import { expect, type Page, test } from "@playwright/test";

test.skip(Boolean(process.env.MEDIA), "media capture run");

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

async function approveBrunch(page: Page) {
  await page.goto("/#/change");
  await page.getByRole("button", { name: "Brunch +50c and fix every app" }).click();
  const preview = page.getByTestId("preview");
  await expect(preview).toBeVisible();
  await expect(preview).toContainText("All brunch +$0.50, and every app price brought back to policy.");
  await page.getByRole("button", { name: "Send for approval" }).click();
  await expect(page).toHaveURL(/#\/approve$/);
  await page.getByRole("button", { name: "Approve and send" }).click();
  await expect(page.getByTestId("approve")).toHaveAttribute("data-status", "partly", { timeout: 20_000 });
}

test("the menu shows every price on every channel against the rule", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("every channel");
  const matrix = page.getByTestId("matrix");
  await expect(matrix.locator("tbody tr[data-item]")).toHaveCount(19);
  await expect(matrix.locator("td[data-off]")).toHaveCount(6);
  await expect(page.getByTestId("drift")).toContainText("Uber Eats shows Half Chicken Plate");
  await expect(page.getByTestId("names")).toContainText("Avo Toast (V)");
  await expect(page.getByText("Prices listed")).toBeVisible();
});

test("a name confirmed on the menu step stays confirmed", async ({ page }) => {
  await page.goto("/#/menu");
  await page.getByRole("button", { name: "Yes, that is Pain au chocolat" }).click();
  await expect(page.getByTestId("names")).not.toContainText("Pain Choc");
  await page.reload();
  await expect(page.getByTestId("names")).not.toContainText("Pain Choc");
});

test("what each sale leaves opens on the weakest app item and switches channel", async ({ page }) => {
  await page.goto("/#/margins");
  const title = page.getByTestId("waterfall-title");
  await expect(title).toBeVisible();
  await expect(page.locator(".waterfall svg")).toHaveAttribute("aria-label", /left \$/);
  await page.getByRole("button", { name: "Margherita", exact: true }).click();
  await expect(title).toContainText("Margherita");
  await page.locator(".segmented").getByRole("button", { name: "Till" }).click();
  await expect(title).toContainText("Margherita on Till (Square POS)");
  await expect(page.getByText("Not profit", { exact: false })).toBeVisible();
});

test("publish, then the second look catches the app that said yes and changed nothing", async ({ page }) => {
  await approveBrunch(page);

  for (const ch of ["square", "website", "doordash"]) {
    await expect(page.getByTestId(`lane-${ch}`)).toHaveAttribute("data-verdict", "live");
  }
  const uber = page.getByTestId("lane-ubereats");
  await expect(uber).toHaveAttribute("data-verdict", "silent-no-op");
  await expect(uber).toContainText("Uber Eats said: accepted all");
  await expect(uber).toContainText("The bulk call reported success. The second look says otherwise.");
  await expect(page.getByTestId("lane-skip")).toHaveAttribute("data-verdict", "refused");
  await expect(page.getByRole("status").filter({ hasText: "3 of 5 channels are live and checked" })).toBeVisible();

  await uber.getByRole("button", { name: "Re-send these one item at a time" }).click();
  await expect(uber).toHaveAttribute("data-verdict", "live", { timeout: 10_000 });
  await expect(uber).toContainText("Attempt 2, one item at a time.");

  const skip = page.getByTestId("lane-skip");
  await skip.getByRole("button", { name: /Confirm .Avo Toast \(V\). is Avocado toast/ }).click();
  await skip.getByRole("button", { name: "Retry Skip" }).click();
  await expect(skip).toHaveAttribute("data-verdict", "live", { timeout: 10_000 });
  await expect(page.getByTestId("approve")).toHaveAttribute("data-status", "done");
  await expect(page.getByRole("status").filter({ hasText: "All 5 channels checked" })).toBeVisible();

  // The log keeps it, and a rollback is a change of its own that is checked too.
  await page.getByRole("link", { name: "Open the log" }).click();
  await expect(page.getByTestId("log")).toContainText("live everywhere, checked");

  await page.goto("/#/approve");
  await page.getByRole("button", { name: "Roll this back" }).click();
  await expect(page.getByTestId("approve")).toHaveAttribute("data-status", "pending");
  await expect(page.getByTestId("approve-card")).toContainText("Undo of");
  await page.getByRole("button", { name: "Approve and send" }).click();
  await expect(page.getByTestId("approve")).toHaveAttribute("data-status", "partly", { timeout: 20_000 });
  await expect(page.getByTestId("lane-ubereats")).toHaveAttribute("data-verdict", "silent-no-op");
});

test("a fix-the-drift change brings every channel back to the rule", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Fix these in one change" }).click();
  await expect(page.getByRole("button", { name: "Only fix the drift" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("preview")).toContainText("Every app price brought back to policy.");
  await page.getByRole("button", { name: "Send for approval" }).click();
  await page.getByRole("button", { name: "Approve and send" }).click();
  const uber = page.getByTestId("lane-ubereats");
  await expect(uber).toHaveAttribute("data-verdict", "silent-no-op", { timeout: 20_000 });
  await uber.getByRole("button", { name: "Re-send these one item at a time" }).click();
  await expect(page.getByTestId("approve")).toHaveAttribute("data-status", "done", { timeout: 10_000 });
  await page.goto("/#/menu");
  await expect(page.getByTestId("matrix").locator("td[data-off]")).toHaveCount(0);
});

test("a rule outside the limits is refused with the reason, and nothing is proposed", async ({ page }) => {
  await page.goto("/#/change");
  await page.getByLabel("Which items").selectOption("Pizza");
  await page.getByLabel("How").selectOption("add-pct");
  await page.getByLabel("Percent, e.g. 4").fill("400");
  await expect(page.getByRole("status").filter({ hasText: "Between -20% and +30%" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send for approval" })).toHaveCount(0);
});

test("reset puts every channel back", async ({ page }) => {
  await approveBrunch(page);
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Reset the demo" }).click();
  await expect(page).toHaveURL(/#\/menu$/);
  await expect(page.getByTestId("matrix").locator("td[data-off]")).toHaveCount(6);
  await page.goto("/#/log");
  await expect(page.getByText("Changes appear here from the moment they are proposed.")).toBeVisible();
});

test("every step has its own link", async ({ page }) => {
  for (const [hash, heading] of [
    ["#/menu", "One menu, five places"],
    ["#/margins", "What each sale leaves"],
    ["#/change", "Make a change"],
    ["#/approve", "Approve and send"],
    ["#/log", "The log"],
  ] as const) {
    await page.goto(`/${hash}`);
    await expect(page.getByRole("heading", { level: 2, name: heading })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Steps" }).locator('[aria-current="step"]')).toHaveCount(1);
  }
});

test("the theme toggle switches and remembers", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
});

test("how it works and the footer frame the tool, and say what is simulated", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Saying is not doing/ })).toBeAttached();
  await expect(page.getByText("Harbour & Co is invented. The machinery is not.", { exact: false })).toBeAttached();
  await expect(page.getByText("The five channels are simulated", { exact: false }).first()).toBeAttached();
  await expect(page.getByRole("link", { name: "All demos" }).first()).toHaveAttribute("href", "https://demo.tasti.io");
});

test("nothing overflows sideways on any step", async ({ page }) => {
  for (const hash of ["#/menu", "#/margins", "#/change", "#/log"]) {
    await page.goto(`/${hash}`);
    await expect(page.locator("#step h2")).toBeVisible();
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, hash).toBeLessThanOrEqual(0);
  }
});
