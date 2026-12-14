import { expect, test } from "playwright/test";
import { startWorkspace } from "./workspace";

test("flow view renders the project screen and version history saves a checkpoint", async ({
  page,
}) => {
  await startWorkspace(page, "Responsive web");

  await page.getByRole("button", { name: "Flow", exact: true }).click();
  const flow = page.getByRole("region", { name: "Screen flow diagram" });
  await expect(flow).toBeVisible();
  await expect(page.getByRole("article", { name: "Responsive web screen" })).toBeVisible();
  expect(await flow.locator(".flow-edge-hit").evaluateAll((paths) =>
    paths.every((path) => !path.hasAttribute("marker-end")),
  )).toBe(true);
  await expect(flow.locator(".flow-edge-visible").first()).toHaveAttribute(
    "marker-end",
    "url(#flow-arrow)",
  );
  const svgDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "SVG", exact: true }).click();
  expect((await svgDownload).suggestedFilename()).toBe("flow-diagram.svg");
  const pngDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "PNG", exact: true }).click();
  expect((await pngDownload).suggestedFilename()).toBe("flow-diagram.png");
  await page.getByRole("button", { name: "Design", exact: true }).click();

  await page.getByRole("button", { name: "Quick actions" }).click();
  await page.getByRole("combobox", { name: "Filter commands" }).fill("Version History");
  await page.getByRole("option", { name: "Version History" }).press("Enter");

  const history = page.getByRole("dialog", { name: "Version history" });
  await expect(history).toBeVisible();
  await history.getByRole("textbox", { name: "Named checkpoint" }).fill("Before review");
  await history.getByRole("button", { name: "Create" }).click();
  await expect(history.getByRole("button", { name: /Before review/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(history.getByText("Stored locally on this device")).toBeVisible();
});

test("flow view creates a navigation link from a selected source widget", async ({ page }) => {
  await startWorkspace(page, "Responsive web");
  await page.getByRole("searchbox", { name: "Search layers" }).fill("Get started");
  const sourceWidget = page.locator(".layer-row").filter({
    has: page.locator(".layer-name", { hasText: /^Get started$/ }),
  });
  await sourceWidget.locator(".layer-select").click();

  await page.getByRole("button", { name: "Flow", exact: true }).click();
  const flow = page.getByRole("region", { name: "Screen flow diagram" });
  const source = flow.locator('.flow-node[aria-label="Responsive web screen"]');
  const target = flow.locator('.flow-node[aria-label="Thanks screen"]');
  await expect(source).toBeVisible();
  for (let index = 0; index < 7; index += 1) {
    await flow.getByRole("button", { name: "Zoom out" }).click();
  }
  await expect(target).toBeVisible();
  const initialLinkCount = Number(
    (await flow.locator(".flow-toolbar-copy span").innerText())
      .match(/(\d+) navigation links/)?.[1],
  );
  expect(Number.isInteger(initialLinkCount)).toBe(true);

  await source.getByRole("button", { name: "Create navigation from Responsive web" })
    .dragTo(target);

  await expect(page.locator(".toast")).toContainText(
    "Added navigation from Responsive web to Thanks.",
  );
  await expect(flow.locator(".flow-toolbar-copy"))
    .toContainText(`${initialLinkCount + 1} navigation links`);
});
