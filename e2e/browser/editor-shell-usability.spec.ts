import { expect, test } from "playwright/test";
import { startWorkspace } from "./workspace";

test("blank canvas guidance is visible with the default device frame", async ({ page }) => {
  await startWorkspace(page, "Blank project");

  const emptyState = page.locator(".canvas-empty-state");
  await expect(emptyState).toBeVisible();
  await expect(emptyState).toHaveClass(/is-over-device/);
  await expect(emptyState.getByRole("heading", { name: "A little room to think." })).toBeVisible();
  await expect(emptyState.getByRole("button", { name: "Save your project" })).toBeVisible();
});

test("empty canvas guidance can be dismissed without saving the blank project", async ({ page }) => {
  await startWorkspace(page, "Blank project");

  let downloadStarted = false;
  page.on("download", () => {
    downloadStarted = true;
  });
  await page.getByRole("button", { name: "Dismiss empty canvas message" }).click();

  await expect(page.locator(".canvas-empty-state")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Rename project: Untitled project" })).toBeVisible();
  expect(downloadStarted).toBe(false);
});

test("product wordmark remains visible without colliding with actions on a narrow window", async ({ page }) => {
  await startWorkspace(page, "Blank project");
  await page.setViewportSize({ width: 390, height: 844 });

  const brand = page.locator(".brand-name");
  await expect(brand).toBeVisible();
  const brandClearsActions = await page.evaluate(() => {
    const wordmark = document.querySelector(".brand-name")?.getBoundingClientRect();
    const actions = document.querySelector(".topbar-actions")?.getBoundingClientRect();
    return wordmark !== undefined && actions !== undefined && wordmark.right <= actions.left;
  });
  expect(brandClearsActions).toBe(true);
});
