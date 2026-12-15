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
  await page.setViewportSize({ width: 1280, height: 900 });
  await startWorkspace(page, "Blank project");

  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Add Rectangle", exact: true }).first().click();
  const canvas = await page.locator(".canvas-stage-surface").boundingBox();
  if (!canvas) throw new Error("No canvas.");
  await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2 - 100);
  await expect(page.getByText("1 selected")).toBeVisible();

  await page.getByRole("tab", { name: "Notes" }).click();
  const description = page.getByRole("textbox", { name: "Description" });
  await expect(description).toBeVisible();
  await description.fill("Notes stay available while the layout narrows.");

  await page.setViewportSize({ width: 700, height: 900 });
  await expect(description).toBeVisible();
  await expect(description).toHaveValue("Notes stay available while the layout narrows.");
});
