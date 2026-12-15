import { readFile } from "node:fs/promises";
import { expect, test } from "playwright/test";
import { startWorkspace } from "./workspace";

test("downloads a portable local project without contacting cloud services", async ({ page }) => {
  const meteredRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/action/run") {
      meteredRequests.push(request.url());
    }
  });
  await startWorkspace(page, "Responsive web");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download .pflow project" }).click();
  const download = await downloadPromise;

  expect(download.suggestedFilename()).toBe("Responsive web.pflow");
  const path = await download.path();
  expect(path).not.toBeNull();
  const project = JSON.parse(await readFile(path!, "utf8")) as {
    name: string;
    screens: Array<{ widgets: unknown[] }>;
  };
  expect(project.name).toBe("Responsive web");
  // The Responsive web starter is a four-screen flow (B42). Its first screen is a full page (navigation, hero,
  // buttons), so the check is that the download keeps a real design, not an exact widget count that changes
  // whenever the template is improved.
  expect(project.screens).toHaveLength(4);
  expect(project.screens[0].widgets.length).toBeGreaterThan(4);
  expect(meteredRequests).toEqual([]);
});

test("empty-canvas Save downloads the project using its current title when file pickers are unavailable", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: undefined });
  });
  await startWorkspace(page, "Blank project");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save your project" }).click();
  const download = await downloadPromise;

  expect(download.suggestedFilename()).toBe("Untitled project.pflow");
  const path = await download.path();
  expect(path).not.toBeNull();
  const project = JSON.parse(await readFile(path!, "utf8")) as { name: string };
  expect(project.name).toBe("Untitled project");
});
