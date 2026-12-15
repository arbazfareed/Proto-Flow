import { expect, test } from "playwright/test";
import { startWorkspace } from "./workspace";

test("opens a project through the file input when File System Access is denied", async ({ page }) => {
  await startWorkspace(page, "Blank project");
  await page.evaluate(() => {
    Object.defineProperty(window, "showOpenFilePicker", {
      configurable: true,
      value: async () => {
        document.documentElement.dataset.openPickerCalled = "true";
        return [{
          name: "Blocked.pflow",
          getFile: async () => {
            document.documentElement.dataset.openHandleRead = "true";
            throw new DOMException(
              "The request is not allowed by the user agent or the platform in the current context.",
              "NotAllowedError",
            );
          },
        }];
      },
    });
  });

  const projectContent = await page.evaluate(async () => {
    const schema = await import("/src/project/schema.ts");
    return schema.serializeProject(schema.createEmptyProject("Imported through fallback"));
  });
  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /Open project…/ }).click();

  await expect(page.locator("html")).toHaveAttribute("data-open-picker-called", "true");
  await expect(page.locator("html")).toHaveAttribute("data-open-handle-read", "true");
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles({
    name: "Imported through fallback.pflow",
    mimeType: "application/json",
    buffer: Buffer.from(projectContent),
  });

  await expect(page.locator(".document-name")).toHaveText("Imported through fallback");
  await expect(page.getByText("Project opened")).toBeVisible();
});
