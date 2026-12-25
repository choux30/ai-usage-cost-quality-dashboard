import { test, expect, Page } from "@playwright/test";
const url = process.env.RELAY_URL || "http://127.0.0.1:8000";
const view = (page: Page, name: string) =>
  page
    .getByRole("navigation")
    .getByRole("button", { name, exact: true })
    .click();
test.beforeEach(async ({ page }) => {
  await page.goto(url);
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
});
test("Headline reproduces the aggregate and explains the denominator", async ({
  page,
}) => {
  const headline = page.locator(".m0");
  await expect(headline).toContainText("$0.2178");
  await expect(headline).toContainText("7,752");
  await headline.click();
  await expect(page.getByRole("dialog")).toContainText("including retries");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
test("Daily table and chart peak agree", async ({ page }) => {
  await expect(page.locator(".takeaway")).toContainText("$100.32");
  await page.getByRole("button", { name: "Table", exact: true }).click();
  const t = page.locator(".chart tbody tr");
  await expect(t).toHaveCount(28);
  await expect(t.filter({ hasText: "Dec 12" })).toContainText("$100.3200");
  await expect(t.filter({ hasText: "Dec 12" })).toContainText("268 / 300");
});
test("Keyboard date and application filters", async ({ page }) => {
  const app = page.getByLabel("Filter application");
  await app.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".notes .note")).toHaveCount(1);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page
    .getByRole("button", { name: "7 days", exact: true })
    .press("Enter");
  await expect(page.locator(".m2 strong")).toContainText("700");
});
test("Evidence path", async ({ page }) => {
  await page.locator(".note").filter({ hasText: "Model switch" }).click();
  await expect(page.getByRole("dialog")).toContainText("82 / 100");
  await page.keyboard.press("Escape");
  await page.locator(".note").filter({ hasText: "Retry surge" }).click();
  await page.getByText("View events").click();
  await expect(page.getByText("720 events")).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.locator("main")).toContainText("2 / 48");
  await view(page, "Overview");
  await page.getByLabel("Filter application").selectOption("");
  await page.locator(".heading button").click();
  await page.getByRole("button", { name: "28 days", exact: true }).click();
  await view(page, "Price book");
  await page.getByText("Compare prices").click();
  await expect(page.getByRole("status")).toContainText("$100.8000");
  await view(page, "Reconciliation");
  await expect(page.locator("main")).toContainText("−$7.00");
  await page.getByText("Inspect unpriced events").click();
  await expect(page.locator("tbody")).toContainText("Retired");
});
test("Import mapping and preview", async ({ page }) => {
  await view(page, "Import");
  if (!url.startsWith("file:")) {
    await page.getByRole("button", { name: "API access" }).click();
    await page.getByLabel("API key").fill(process.env.WRITER_KEY!);
    await page.getByRole("button", { name: "Connect", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.getByText("Use example").click();
  await page.getByText("Map columns").click();
  await page.getByText("Validate rows").click();
  await expect(page.getByRole("status")).toContainText("1 accepted");
});
test("Phone width has no page overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByLabel("Open navigation")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});
test("Automated accessibility across all eight views", async ({ page }) => {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
  const issues = [];
  for (const name of [
    "Overview",
    "Breakdowns",
    "Trends",
    "Event explorer",
    "Price book",
    "Budgets",
    "Reconciliation",
    "Import",
  ]) {
    await view(page, name);
    await expect(page.locator("h1")).toHaveText(name);
    if (name === "Event explorer")
      await expect(page.locator("tbody tr").first()).toBeVisible();
    const v = await page.evaluate(async () =>
      (await (window as any).axe.run()).violations.map((r: any) => [
        r.id,
        r.nodes.slice(0, 4).map((n: any) => [n.target, n.failureSummary]),
      ]),
    );
    if (v.length) issues.push([name, v]);
  }
  console.log(JSON.stringify(issues));
  expect(issues).toHaveLength(0);
});
