import { expect, test } from "@playwright/test";

test("shows a real setup state instead of fabricated live activity", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Welcome to the arena." })).toBeVisible();
  await expect(page.getByText("Connect Supabase to publish and discover matches.", { exact: true })).toBeVisible();
  await expect(page.getByText(/online now/i)).toHaveCount(0);
  await expect(page.locator("[data-testid=match-card]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create a match" })).toBeDisabled();
});

test("explains the planned competition format without presenting it as active", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByText("1v1 — 7v7")).toBeVisible();
  await expect(page.getByText(/22 planned randomized prompts/)).toBeVisible();
  await expect(page.getByText(/3 planned independent judges/)).toBeVisible();
  await expect(page.getByText(/Match execution and judging are not connected yet/i)).toBeVisible();
});

test("keeps the arena usable at a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);
});
