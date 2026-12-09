import { expect, test } from "@playwright/test";

test("Live shows KPI tiles and charts from the replayed fixture", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/live$/);
  await expect(page.getByText("Demo", { exact: true })).toBeVisible();
  const tiles = page.locator("app-kpi-tile");
  await expect(tiles.first()).toContainText("CPU package");
  expect(await tiles.count()).toBeGreaterThanOrEqual(10);
  await expect(
    page.locator("app-time-series-chart canvas").first(),
  ).toBeVisible();
  // The tab title carries the live CPU temperature.
  await expect(page).toHaveTitle(/°C · Live/);
});

test("Sessions → detail → compare", async ({ page }) => {
  await page.goto("/sessions");
  const rows = page.locator("tr[mat-row]");
  await expect(rows).toHaveCount(2);

  await rows.filter({ hasText: "stock" }).getByRole("link").click();
  await expect(page).toHaveURL(/\/sessions\/1$/);
  await expect(page.getByText("Avg FPS")).toBeVisible();
  await expect(
    page.locator("app-time-series-chart canvas").first(),
  ).toBeVisible();

  await page.getByRole("link", { name: "Compare with…" }).click();
  await expect(page).toHaveURL(/\/compare\?a=1$/);
  await page.getByRole("combobox", { name: "B", exact: true }).click();
  await page.getByRole("option", { name: /undervolt/ }).click();
  await expect(page).toHaveURL(/a=1&b=2|b=2&a=1/);
  const avg = page.getByRole("row", { name: /Avg FPS/ });
  await expect(avg).toContainText("better");
  await expect(page.locator("app-percentile-chart canvas")).toBeVisible();
});
