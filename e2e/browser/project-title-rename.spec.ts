import { readFile } from "node:fs/promises";
import { expect, test } from "playwright/test";
import { startWorkspace } from "./workspace";

test("project title rename supports first name, replace, cancel, blur, and empty drafts", async ({ page }) => {
  await startWorkspace(page, "Blank project");

  await page.getByRole("button", { name: "Rename project: Untitled project" }).click();
  const input = page.locator(".document-heading").getByRole("textbox", { name: "Project name" });
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("");
  await expect(input).toHaveAttribute("placeholder", "Untitled project");

  // The first typed title replaces the default placeholder.
  await input.pressSequentially("First Project");
  await input.press("Enter");
  await expect(page.getByRole("button", { name: "Rename project: First Project" })).toBeVisible();

  // Existing custom titles are selected on focus, so typing replaces rather than appends.
  await page.getByRole("button", { name: "Rename project: First Project" }).click();
  await expect(input).toHaveValue("First Project");
  await expect.poll(() => input.evaluate((element) => {
    const field = element as HTMLInputElement;
    return [field.selectionStart, field.selectionEnd];
  })).toEqual([0, "First Project".length]);
  await input.pressSequentially("Second Project");
  await input.press("Enter");
  await expect(page.getByRole("button", { name: "Rename project: Second Project" })).toBeVisible();

  // Escape cancels an in-progress rename.
  await page.getByRole("button", { name: "Rename project: Second Project" }).click();
  await input.fill("Cancelled name");
  await input.press("Escape");
  await expect(page.getByRole("button", { name: "Rename project: Second Project" })).toBeVisible();

  // Leaving the field commits a valid draft.
  await page.getByRole("button", { name: "Rename project: Second Project" }).click();
  await input.fill("Blur saved name");
  await input.press("Tab");
  await expect(page.getByRole("button", { name: "Rename project: Blur saved name" })).toBeVisible();

  // Empty or whitespace-only drafts do not erase a valid project title.
  await page.getByRole("button", { name: "Rename project: Blur saved name" }).click();
  await input.fill("   ");
  await input.press("Enter");
  await expect(page.getByRole("button", { name: "Rename project: Blur saved name" })).toBeVisible();
});

test("project title rename enforces the 120-character limit", async ({ page }) => {
  await startWorkspace(page, "Blank project");
  await page.getByRole("button", { name: "Rename project: Untitled project" }).click();

  const input = page.locator(".document-heading").getByRole("textbox", { name: "Project name" });
  await expect(input).toHaveAttribute("maxlength", "120");
  await input.pressSequentially("x".repeat(130));
  await expect.poll(() => input.evaluate((element) => (element as HTMLInputElement).value.length))
    .toBe(120);
  await input.press("Enter");
  await expect(page.getByRole("button", { name: `Rename project: ${"x".repeat(120)}` })).toBeVisible();
});

test("inspector project name can be cleared before entering a replacement", async ({ page }) => {
  await startWorkspace(page, "Blank project");

  const input = page.getByRole("textbox", { name: "Project name" });
  await input.fill("");
  await expect(input).toHaveValue("");
  await input.fill("Replacement title");
  await input.press("Enter");

  await expect(input).toHaveValue("Replacement title");
  await expect(page.getByRole("button", { name: "Rename project: Replacement title" })).toBeVisible();
});

test("project title stays in sync across editor surfaces and project download", async ({ page }) => {
  await startWorkspace(page, "Blank project");

  const inspectorInput = page.getByRole("textbox", { name: "Project name" });
  const breadcrumb = page.locator(".breadcrumb");
  await expect(inspectorInput).toHaveValue("Untitled project");
  await expect(breadcrumb).toContainText("Untitled project");

  await inspectorInput.fill("Inspector title");
  await inspectorInput.blur();
  await expect(page.getByRole("button", { name: "Rename project: Inspector title" })).toBeVisible();
  await expect(breadcrumb).toContainText("Inspector title");

  await page.getByRole("button", { name: "Rename project: Inspector title" }).click();
  const topbarInput = page.locator(".document-heading").getByRole("textbox", { name: "Project name" });
  await topbarInput.fill("Top bar title");
  await topbarInput.press("Enter");
  await expect(inspectorInput).toHaveValue("Top bar title");
  await expect(breadcrumb).toContainText("Top bar title");

  await page.keyboard.press("Control+z");
  await expect(inspectorInput).toHaveValue("Inspector title");
  await page.keyboard.press("Control+Shift+z");
  await expect(inspectorInput).toHaveValue("Top bar title");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download .pflow project" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("Top bar title.pflow");

  const path = await download.path();
  expect(path).not.toBeNull();
  const project = JSON.parse(await readFile(path!, "utf8")) as { name: string };
  expect(project.name).toBe("Top bar title");
});
