import { expect, test } from "playwright/test";
import { startWorkspace } from "./workspace";

test("opens the widget annotations manager and shows an actionable empty state", async ({
  page,
}) => {
  await startWorkspace(page, "Blank project");
  await page.getByRole("button", { name: "Open widget notes manager" }).click();

  const notes = page.getByRole("dialog", { name: "Widget notes" });
  await expect(notes).toBeVisible();
  await expect(notes.getByText("No widget notes yet")).toBeVisible();
  await expect(notes.getByRole("button", { name: "CSV" })).toBeDisabled();
  await notes.getByRole("button", { name: "Close widget notes" }).click();
  await expect(notes).not.toBeVisible();
});

test("selected widget notes remain editable when the workspace narrows", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startWorkspace(page, "Responsive web");
  await expect(page.getByRole("button", { name: "Show inspector panel" })).toBeVisible();

  await page.getByRole("button", { name: "Show inspector panel" }).click();
  await expect(page.getByRole("region", { name: "Inspector" })).toBeVisible();
  await page.getByRole("button", { name: "Screen child Let's talk" }).click();
  await expect(page.getByText("1 selected")).toBeVisible();

  await page.getByRole("tab", { name: "Notes" }).click();
  const description = page.getByRole("textbox", { name: "Description" });
  await expect(description).toBeVisible();
  await description.fill("Notes stay available while the layout narrows.");

  const drawer = await page.locator(".right-dock").boundingBox();
  expect(drawer).not.toBeNull();
  expect(drawer!.x + drawer!.width).toBeLessThanOrEqual(390);
  await expect(description).toHaveValue("Notes stay available while the layout narrows.");

  await page.getByRole("button", { name: "Close right sidebar" }).click();
  await expect(page.getByRole("region", { name: "Inspector" })).not.toBeVisible();
  await page.getByRole("button", { name: "Show inspector panel" }).click();
  await expect(description).toHaveValue("Notes stay available while the layout narrows.");
});
