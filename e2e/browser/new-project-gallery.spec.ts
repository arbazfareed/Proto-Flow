import { expect, test } from "playwright/test";
import { goOffline, startWorkspace } from "./workspace";

// B61: New project gave a blank project with no template choice. It now opens a template gallery.
test("B61: New project opens a template gallery", async ({ page }) => {
  await startWorkspace(page, "Blank project");

  await page.getByRole("button", { name: "New project" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Pick a starting point" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".onboarding-template-card")).toHaveCount(9);
  await expect(dialog.getByRole("button", { name: "Start from Blank project" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Start from Dashboard" })).toBeVisible();
  await expect(dialog.getByText("ANALYTICS", { exact: true })).toBeVisible();

  // Escape closes it without creating anything.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // Picking a template creates the project from it.
  await page.getByRole("button", { name: "New project" }).first().click();
  await page.getByRole("button", { name: "Start from Dashboard" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("New project created")).toBeVisible();
});

test("B61: starter template gallery stays clear across desktop and phone layouts", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await goOffline(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Continue with both off" }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();

  const gallery = page.getByRole("dialog", { name: "Pick a starting point" });
  const templates = gallery.locator(".onboarding-template-card");
  await expect(templates).toHaveCount(9);
  await expect(gallery.getByText("ANALYTICS", { exact: true })).toBeVisible();
  await expect(gallery.getByRole("button", { name: "Open existing" })).toBeVisible();
  await expect(gallery.getByRole("button", { name: "Continue", exact: true })).toBeVisible();

  const desktopCards = await templates.evaluateAll((elements) =>
    elements.slice(0, 4).map((element) => {
      const { x, y } = element.getBoundingClientRect();
      return { x, y };
    }),
  );
  expect(desktopCards[0]?.y).toBeCloseTo(desktopCards[1]?.y ?? 0, 1);
  expect(desktopCards[1]?.x).toBeGreaterThan(desktopCards[0]?.x ?? 0);
  expect(desktopCards[3]?.y).toBeGreaterThan(desktopCards[0]?.y ?? 0);

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileCards = await templates.evaluateAll((elements) =>
    elements.slice(0, 2).map((element) => element.getBoundingClientRect().y),
  );
  expect(mobileCards[1]).toBeGreaterThan(mobileCards[0] ?? 0);
  await expect(gallery.getByRole("button", { name: "Continue", exact: true })).toBeVisible();
});
