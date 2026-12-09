import { test } from "@playwright/test";

// README screenshots (the "screenshots" project). Run on demand: `npm run screenshots -w web`.

const out = (name: string) => `../docs/screenshots/${name}.png`;
/** Charts render on a canvas after data arrives; give them a moment. */
const settle = (ms = 1500) => new Promise((r) => setTimeout(r, ms));

test("capture README screenshots", async ({ page }) => {
  await page.goto("/live");
  await settle(4000); // a few seconds of rolling history
  await page.screenshot({ path: out("live") });

  await page.goto("/sessions/2");
  await settle();
  await page.screenshot({ path: out("session"), fullPage: true });

  await page.goto("/compare?a=1&b=2");
  await settle();
  await page.screenshot({ path: out("compare"), fullPage: true });

  await page.goto("/history?range=1h");
  await settle();
  await page.screenshot({ path: out("history") });

  await page.goto("/settings");
  await settle(500);
  await page.screenshot({ path: out("settings") });
});
