import { readFile } from "node:fs/promises";
import { expect, test } from "playwright/test";
import { expectAccessible } from "./accessibility";
import { reviewAndImportCode, startWorkspace } from "./workspace";

const CHILD_CARE_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Little Stars Child Care</title>
<style>
* { margin: 0; padding: 0; box-sizing: border-box; font-family: Arial, sans-serif; }
body { color: #333; background: #fff; line-height: 1.6; }
header { background: white; padding: 18px 8%; display: flex; justify-content: space-between; align-items: center; }
.logo { font-size: 25px; font-weight: bold; color: #39a982; }
nav { display: flex; gap: 25px; }
nav a { color: #333; text-decoration: none; font-weight: 600; }
.hero { min-height: 570px; background: linear-gradient(90deg, #e4f8ee 45%, #fff); display: flex; align-items: center; justify-content: space-between; padding: 70px 8%; gap: 40px; }
.hero-content { max-width: 550px; }
.hero h1 { font-size: 52px; line-height: 1.2; color: #254b3c; margin-bottom: 20px; }
.hero img { width: 48%; max-width: 550px; height: 380px; object-fit: cover; border-radius: 25px; }
section { padding: 80px 8%; }
.cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 25px; }
.card { background: white; padding: 25px; border-radius: 18px; text-align: center; box-shadow: 0 5px 20px #ddd; }
.card img { width: 100%; height: 200px; object-fit: cover; border-radius: 12px; }
.faq-item { border-bottom: 1px solid #ddd; padding: 20px 0; }
.faq-answer { display: none; }
.faq-item.active .faq-answer { display: block; }
@media (max-width: 600px) {
  .hero { flex-direction: column; text-align: center; }
  .hero h1 { font-size: 38px; }
  .cards { grid-template-columns: 1fr; }
}
</style>
</head>
<body>
<header><div class="logo">Little Stars</div><nav><a href="#home">Home</a><a href="#programs">Programs</a><a href="#contact">Contact</a></nav></header>
<section class="hero" id="home"><div class="hero-content"><h1 id="page-title">A Happy Place Where Little Minds Grow</h1><p>A safe, loving and fun environment where children learn, explore and grow.</p><a href="#contact">Book a Free Tour</a></div><img src="https://images.unsplash.com/photo-1503454537195-1dcabb73ffb9?w=900" alt="Happy child playing"></section>
<section class="cards" id="programs"><article class="card"><img src="https://images.unsplash.com/photo-1516627145497-ae6968895b74?w=600" alt="Infant care"><h2>Infant Care</h2><p>Gentle, loving care for babies.</p></article><article class="card"><img src="https://images.unsplash.com/photo-1471286174890-9c112ffca5b4?w=600" alt="Toddler learning"><h2>Toddler Program</h2><p>Activities that encourage exploration.</p></article><article class="card"><img src="https://images.unsplash.com/photo-1503919005314-30d93d07d823?w=600" alt="Preschool children"><h2>Preschool</h2><p>Early education through creative play.</p></article></section>
<section><div class="faq-item"><div class="faq-question">What ages do you accept?<span>+</span></div><div class="faq-answer">Infant, toddler and preschool programs.</div></div></section>
<section class="library-examples"><h2>Program tools</h2><table><thead><tr><th>Age group</th></tr></thead><tbody><tr><td>Preschool</td></tr></tbody></table><video aria-label="Program introduction"></video><input type="date" aria-label="Start date"></section>
<script>
document.querySelector(".faq-question").addEventListener("click", event => {
  const item = event.currentTarget.parentElement;
  item.classList.toggle("active");
  event.currentTarget.querySelector("span").textContent = item.classList.contains("active") ? "−" : "+";
});
</script>
</body>
</html>`;

test("PF-T803 imports nested HTML and SVG as editable Konva canvas elements", async ({
  page,
}, testInfo) => {
  await startWorkspace(page, "Blank project");
  await page.getByRole("button", { name: "Import Code" }).click();

  const dialog = page.getByRole("dialog", { name: "Import code" });
  const preview = page.getByTitle("Sandboxed code preview");
  await expect(dialog).toBeVisible();
  await expect(preview).toHaveAttribute("sandbox", "allow-scripts");
  await expect(preview).not.toHaveAttribute("sandbox", /allow-same-origin/);
  await expect(preview).toHaveAttribute("srcdoc", /connect-src 'none'/);
  const frame = page.frameLocator('iframe[title="Sandboxed code preview"]');
  await expect(frame.getByRole("heading", { name: "Welcome to ProtoFlow" })).toBeVisible();
  await testInfo.attach("PF-T801-import-modal-preview", {
    body: await page.screenshot({ path: testInfo.outputPath("pf-t801-import-modal.png") }),
    contentType: "image/png",
  });

  await frame.getByRole("button", { name: "Try it" }).click();
  await expect(frame.getByRole("button", { name: "It works!" })).toBeVisible();

  const htmlEditor = page.getByRole("textbox", { name: "HTML code" });
  const requiredIcons = page.getByLabel("Required icons");
  await htmlEditor.fill(
    '<video aria-label="Intro"></video><table><tr><td>Report</td></tr></table><input type="date" aria-label="Start date">',
  );
  await expect(requiredIcons).toContainText("Video");
  await expect(requiredIcons).toContainText("Table");
  await expect(requiredIcons).toContainText("Calendar");
  await expect(frame.getByText("Report")).toBeVisible();
  await testInfo.attach("PF-T802-required-icon-matches", {
    body: await page.screenshot({ path: testInfo.outputPath("pf-t802-required-icons.png") }),
    contentType: "image/png",
  });

  await htmlEditor.fill(CHILD_CARE_PAGE);
  await expect(frame.getByRole("heading", { name: "A Happy Place Where Little Minds Grow" })).toBeVisible();
  await expect.poll(() => frame.locator(".hero").evaluate((element) =>
    getComputedStyle(element).backgroundImage,
  )).toContain("linear-gradient");
  await frame.locator(".faq-question").click();
  await expect(frame.locator(".faq-answer")).toBeVisible();
  await expect(frame.locator(".faq-question span")).toHaveText("−");

  await page.getByRole("tab", { name: "HTML" }).click();
  await reviewAndImportCode(page);
  await expect(dialog).not.toBeVisible();
  const importedTokens = page.getByRole("region", { name: "Imported Tokens" });
  await expect(importedTokens).toBeVisible();
  const importedTextColor = importedTokens.getByRole("button", { name: /^Apply text #/ }).first();
  await expect(importedTextColor).toBeVisible();
  await importedTextColor.click();
  await expect(page.locator(".toast")).toContainText("Applied text token");
  const importedTextStyle = importedTokens.getByRole("button", { name: /^Apply .*px/ }).first();
  await expect(importedTextStyle).toBeVisible();
  const importedFontWeight = (await importedTextStyle.getAttribute("aria-label"))?.split(" ").at(-1);
  expect(importedFontWeight).toBeTruthy();
  await importedTextStyle.click();
  await expect(page.getByLabel("Font weight")).toHaveValue(importedFontWeight!);
  const importedTools = page.getByRole("region", { name: "Detected in imported code" });
  const importedTable = importedTools.getByRole("button", { name: "Add Table" });
  await expect(importedTable).toBeVisible();
  await expect(importedTools.getByRole("group", { name: "Forms" })
    .getByRole("button", { name: "Add Date picker" })).toBeVisible();
  await expect(importedTools.getByRole("group", { name: "Display" })
    .getByRole("button", { name: "Add Video" })).toBeVisible();
  await importedTable.dragTo(page.locator(".canvas-stage-surface"));
  const layerSearch = page.getByRole("searchbox", { name: "Search layers" });
  await layerSearch.fill("table");
  await expect(page.locator(".layer-row").filter({
    has: page.locator(".layer-name", { hasText: "table" }),
  }).first()).toBeVisible();
  await layerSearch.fill("page-title");
  const titleRow = page.locator(".layer-row").filter({
    has: page.locator(".layer-name", { hasText: "page-title" }),
  });
  await expect(titleRow).toBeVisible();
  await titleRow.locator(".layer-select").click();
  await expect(titleRow).toHaveAttribute("aria-selected", "true");
  await expect(titleRow.locator(".layer-select")).toHaveAttribute("aria-pressed", "true");
  await layerSearch.fill("card");
  await expect(page.locator(".layer-row").filter({
    has: page.locator(".layer-name", { hasText: "card" }),
  })).toHaveCount(3);
  await expect(page.locator(".layer-row").filter({
    has: page.locator(".layer-name", { hasText: "card" }),
  }).first().locator(".layer-select svg:not(.layer-new-icon)")).toHaveClass(/lucide-square-stack/);
  const activeBreakpoint = page.getByLabel("Active breakpoint");
  const desktopBreakpoint = activeBreakpoint.locator("option:checked");
  const desktopHeight = await desktopBreakpoint.evaluate((option) =>
    Number(option.textContent?.match(/×\s*(\d+)/)?.[1] ?? 0),
  );
  expect(desktopHeight).toBeGreaterThan(900);
  await expect(page.locator(".save-state-label")).toHaveText("Unsaved changes");
  await testInfo.attach("PF-T801-imported-canvas-elements", {
    body: await page.screenshot({ path: testInfo.outputPath("pf-t803-imported-canvas.png") }),
    contentType: "image/png",
  });

  const mobileOption = activeBreakpoint.locator("option", { hasText: "Mobile" });
  await activeBreakpoint.selectOption(await mobileOption.getAttribute("value") ?? "");
  const mobileHeight = await activeBreakpoint.locator("option:checked").evaluate((option) =>
    Number(option.textContent?.match(/×\s*(\d+)/)?.[1] ?? 0),
  );
  expect(mobileHeight).toBeGreaterThan(844);
  await expect(importedTable).toBeVisible();
  const datePicker = importedTools.getByRole("button", { name: "Add Date picker" });
  await datePicker.click();
  await expect(datePicker).toHaveAttribute("aria-pressed", "true");
  const desktopOption = activeBreakpoint.locator("option", { hasText: "Desktop" });
  await activeBreakpoint.selectOption(await desktopOption.getAttribute("value") ?? "");

  await page.getByRole("button", { name: "Import Code" }).click();
  const reopenedHtml = page.getByRole("textbox", { name: "HTML code" });
  await expect(reopenedHtml).toHaveValue(CHILD_CARE_PAGE);
  await page.getByRole("tab", { name: "JS" }).click();
  await expect(page.getByRole("textbox", { name: "JS code" })).toHaveValue("");
  await expect(page.getByTitle("Sandboxed code preview")).toHaveAttribute("srcdoc", /faq-question/);
});

test("PF-T805 maps a date input to Calendar and selects its imported layer", async ({ page }) => {
  await startWorkspace(page, "Blank project");
  await page.getByRole("button", { name: "Import Code" }).click();

  const dialog = page.getByRole("dialog", { name: "Import code" });
  await page.getByRole("textbox", { name: "HTML code" }).fill(
    '<main><input id="start-date" type="date" aria-label="Start date"></main>',
  );
  await reviewAndImportCode(page);

  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".toast")).toHaveText(
    "Unlocked 1 new element from imported code.",
  );
  await expect(page.locator(".toast")).toHaveCSS("pointer-events", "none");
  const calendarTool = page.getByRole("region", { name: "Detected in imported code" })
    .getByRole("button", { name: "Add Date picker" });
  await expect(calendarTool).toBeVisible();

  const layerSearch = page.getByRole("searchbox", { name: "Search layers" });
  await layerSearch.fill("start-date");
  const dateRow = page.locator(".layer-row").filter({
    has: page.locator(".layer-name", { hasText: "start-date" }),
  });
  const importedRoot = page.locator(".layer-row").filter({
    has: page.locator(".layer-name", { hasText: /^main$/ }),
  });
  await expect(importedRoot).toHaveAttribute("aria-level", "2");
  await expect(dateRow).toHaveAttribute("aria-level", "3");
  await expect(dateRow).toBeVisible();
  await expect(dateRow.locator(".layer-select svg:not(.layer-new-icon)")).toHaveClass(/lucide-calendar/);
  await dateRow.locator(".layer-select").click();
  await expect(dateRow).toHaveAttribute("aria-selected", "true");
  await expect(dateRow.locator(".layer-select")).toHaveAttribute("aria-pressed", "true");
});

test("PF-T813 unlocks semantic import elements and places a new instance from the sidebar", async ({ page }) => {
  await startWorkspace(page, "Blank project");
  await page.getByRole("button", { name: "Import Code" }).click();

  const dialog = page.getByRole("dialog", { name: "Import code" });
  await page.getByRole("textbox", { name: "HTML code" }).fill(
    '<video aria-label="Intro"></video><table><tr><td>Report</td></tr></table><input type="date" aria-label="Start date">',
  );
  await reviewAndImportCode(page);
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".toast")).toHaveText(
    "Unlocked 3 new elements from imported code.",
  );

  const importedTools = page.getByRole("region", { name: "Detected in imported code" });
  await expect(importedTools.getByRole("button", { name: "Add Table" })).toBeVisible();
  await expect(importedTools.getByRole("button", { name: "Add Video" })).toBeVisible();
  const datePicker = importedTools.getByRole("button", { name: "Add Date picker" });
  await expect(datePicker).toBeVisible();
  await datePicker.click();
  await expect(datePicker).toHaveAttribute("aria-pressed", "true");

  const canvas = page.locator(".canvas-stage-surface");
  const box = await canvas.boundingBox();
  if (!box) throw new Error("No canvas.");
  await page.mouse.click(box.x + box.width / 2 - 160, box.y + box.height / 2);
  await expect(page.getByText("1 selected")).toBeVisible();
});

test("PF-T814 imports safe form previews and maps submit to a ProtoFlow click", async ({ page }) => {
  await startWorkspace(page, "Blank project");
  await page.getByRole("button", { name: "Import Code" }).click();

  const formHtml = `<!doctype html><html><body>
    <form id="signup" aria-label="Signup" action="https://example.test/submit" method="post">
      <label for="name">Name</label>
      <input id="name" name="name" required placeholder="Your name">
      <span id="company-label">Company</span>
      <input id="company" name="company" aria-labelledby="company-label">
      <label for="role">Role</label>
      <select id="role" name="role" required>
        <option value="designer">Designer</option>
        <option value="engineer">Engineer</option>
      </select>
      <label for="message">Message</label>
      <textarea id="message" name="message">Hello</textarea>
      <button type="submit">Send</button>
    </form>
    <script>
      document.querySelector("#signup").addEventListener("submit", (event) => {
        event.preventDefault();
        event.currentTarget.textContent = "Sent";
      });
    </script>
  </body></html>`;
  const dialog = page.getByRole("dialog", { name: "Import code" });
  await page.getByRole("textbox", { name: "HTML code" }).fill(formHtml);
  const submitRule = page.getByRole("button", {
    name: "Convert submit listener on #signup to ProtoFlow rule",
  });
  await expect(submitRule).toBeVisible();
  await submitRule.click();
  await expect(submitRule).toHaveAttribute("aria-pressed", "true");
  await reviewAndImportCode(page);
  await expect(dialog).not.toBeVisible();

  const previewPromise = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Open preview" }).click();
  const preview = await previewPromise;
  const formPreview = preview.getByRole("region", { name: "Signup" });
  await expect(formPreview).toContainText("Form preview only");
  await expect(preview.getByRole("textbox", { name: "Name" })).toHaveAttribute("required", "");
  await expect(preview.getByRole("textbox", { name: "Company" })).toBeVisible();
  await expect(preview.getByRole("combobox", { name: "Role" }).getByRole("option", { name: "Engineer" })).toBeAttached();
  await expect(preview.getByRole("textbox", { name: "Message" })).toHaveValue("Hello");

  const requests: string[] = [];
  preview.on("request", (request) => requests.push(request.url()));
  const sendButton = preview.getByRole("button", { name: "Send" });
  await sendButton.focus();
  await sendButton.press("Enter");
  await expect(preview.getByRole("button", { name: "Sent" })).toBeVisible();
  await expect(preview).toHaveURL(/preview=1/);
  expect(requests).not.toContain("https://example.test/submit");
  await preview.close();
});

test("PF-T816 maps imported tabs and accordions to interactive Dynamic Panels", async ({ page }) => {
  await startWorkspace(page, "Blank project");
  await page.getByRole("button", { name: "Import Code" }).click();

  const html = `
    <ul>
      <li><a href="#overview">Overview</a></li>
      <li><a href="#features">Features</a></li>
    </ul>
    <section id="overview"><h2>Overview content</h2></section>
    <section id="features" hidden><h2>Features content</h2></section>
    <details>
      <summary>Show answer</summary>
      <p>Accordion answer</p>
    </details>
  `;
  const dialog = page.getByRole("dialog", { name: "Import code" });
  await page.getByRole("textbox", { name: "HTML code" }).fill(html);
  await reviewAndImportCode(page);
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".toast"))
    .toContainText("Converted 2 of 2 selected tab or accordion patterns to Dynamic Panels; 0 were not selected and 0 selected candidates remained regular widgets.");

  const previewPromise = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Open preview" }).click();
  const preview = await previewPromise;
  const tabList = preview.getByRole("tablist", { name: "Tabs" });
  const overviewTab = preview.getByRole("tab", { name: "Overview" });
  const featuresTab = preview.getByRole("tab", { name: "Features" });
  const tabPanel = preview.getByRole("tabpanel");
  await expect(tabList).toHaveAttribute("aria-orientation", "horizontal");
  await expect(tabPanel).toBeVisible();
  await expect(overviewTab).toHaveAttribute("aria-selected", "true");
  await expect(overviewTab).toHaveAttribute("tabindex", "0");
  await expect(featuresTab).toHaveAttribute("aria-selected", "false");
  await expect(featuresTab).toHaveAttribute("tabindex", "-1");
  await expect(tabList).toHaveAttribute(
    "aria-owns",
    new RegExp(`${await overviewTab.getAttribute("id")}.*${await featuresTab.getAttribute("id")}`),
  );
  await expect(tabPanel).toHaveAttribute("aria-labelledby", await overviewTab.getAttribute("id"));
  await expect(preview.getByText("Overview content", { exact: true })).toBeVisible();
  await expect(preview.getByText("Features content", { exact: true })).not.toBeVisible();
  await expect(featuresTab).toHaveAttribute("aria-controls", /^preview-panel-/);
  await featuresTab.focus();
  await featuresTab.press("Enter");
  await expect(featuresTab).toHaveAttribute("aria-selected", "true");
  await expect(tabPanel).toHaveAttribute("aria-labelledby", await featuresTab.getAttribute("id"));
  await expect(preview.getByText("Features content", { exact: true })).toBeVisible();
  await expect(preview.getByText("Overview content", { exact: true })).not.toBeVisible();
  await featuresTab.press("ArrowRight");
  await expect(overviewTab).toBeFocused();
  await expect(overviewTab).toHaveAttribute("aria-selected", "true");
  await overviewTab.press("End");
  await expect(featuresTab).toBeFocused();
  await expect(featuresTab).toHaveAttribute("aria-selected", "true");
  await featuresTab.press("Home");
  await expect(overviewTab).toBeFocused();
  await expect(overviewTab).toHaveAttribute("aria-selected", "true");

  const accordionTrigger = preview.getByRole("button", { name: "Show answer" });
  await expect(accordionTrigger).toHaveAttribute("aria-expanded", "false");
  await accordionTrigger.focus();
  await accordionTrigger.press("Space");
  await expect(accordionTrigger).toHaveAttribute("aria-expanded", "true");
  const accordionPanel = preview.getByRole("region", { name: "Show answer" });
  await expect(accordionTrigger).toHaveAttribute("aria-controls", await accordionPanel.getAttribute("id"));
  await expect(accordionPanel).toBeVisible();
  await expect(preview.getByText("Accordion answer", { exact: true })).toBeVisible();
  await accordionTrigger.focus();
  await accordionTrigger.press("Space");
  await expect(accordionTrigger).toHaveAttribute("aria-expanded", "false");
  await expect(preview.getByText("Accordion answer", { exact: true })).not.toBeVisible();
  await expectAccessible(preview, "imported tabs and accordion preview");
  await preview.close();
});

test("PF-T818 selects individual conversion candidates before importing pages", async ({ page }) => {
  await startWorkspace(page, "Blank project");
  await page.getByRole("button", { name: "Import Code" }).click();

  const dialog = page.getByRole("dialog", { name: "Import code" });
  const htmlEditor = page.getByRole("textbox", { name: "HTML code" });
  const sharedHeader = '<header class="site-nav"><a href="about.html">About</a></header>';
  await htmlEditor.fill(
    `${sharedHeader}<details><summary>More</summary><p>Details</p></details><main><h1>Home</h1></main>`,
  );
  await page.getByRole("tab", { name: "CSS" }).click();
  await page.getByRole("textbox", { name: "CSS code" }).fill("");
  await page.getByRole("tab", { name: "HTML" }).click();
  await page.getByRole("textbox", { name: "Imported page name" }).fill("Home");
  await page.getByRole("textbox", { name: "Imported page path" }).fill("index.html");
  await page.getByRole("button", { name: "Add Page" }).click();
  await page.getByRole("textbox", { name: "Imported page name" }).fill("About");
  await page.getByRole("textbox", { name: "Imported page path" }).fill("about.html");
  await htmlEditor.fill(`${sharedHeader}<main><h1>About</h1></main>`);
  await page.getByRole("tab", { name: "CSS" }).click();
  await page.getByRole("textbox", { name: "CSS code" }).fill("");
  await page.getByRole("tab", { name: "HTML" }).click();

  await page.getByRole("button", { name: "Review import" }).click();
  const review = page.getByRole("region", { name: "Import review" });
  const panelOption = review.getByRole("checkbox", {
    name: /Convert accordion "More"/,
  });
  const headerOption = review.getByRole("checkbox", {
    name: /Create Symbol from <site-nav>/,
  });
  const nestedLinkOption = review.getByRole("checkbox", {
    name: /Create Symbol from <About>/,
  });
  await expect(panelOption).toBeChecked();
  await expect(headerOption).toBeChecked();
  await panelOption.uncheck();
  await nestedLinkOption.uncheck();
  await page.getByRole("button", { name: "Import selected" }).click();

  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".toast"))
    .toContainText("Skipped all 1 detected tab or accordion patterns; they remained regular widgets.");
  await expect(page.locator(".toast"))
    .toContainText("Created 1 of 1 selected repeated HTML candidates as shared Symbols; 1 were not selected and 0 selected candidates remained separate.");
  await expect(page.locator(".symbol-library .symbol-library-item")).toHaveCount(1);
});

test("PF-T810 imports multiple HTML pages as screens and links imported navigation", async ({ page }) => {
  await startWorkspace(page, "Blank project");
  await page.getByRole("button", { name: "Import Code" }).click();

  const dialog = page.getByRole("dialog", { name: "Import code" });
  const htmlEditor = page.getByRole("textbox", { name: "HTML code" });
  const homePage = `<!doctype html><html><head><title>Home</title></head><body>
    <main><h1>Home page</h1><a href="about.html">Read about</a></main>
  </body></html>`;
  await htmlEditor.fill(homePage);
  await page.getByRole("button", { name: "Add Page" }).click();
  await expect(page.getByRole("textbox", { name: "Imported page name" })).toHaveValue("Page 2");
  await expect(page.getByRole("textbox", { name: "Imported page path" })).toHaveValue("page-2.html");
  await page.getByRole("textbox", { name: "Imported page name" }).fill("About");
  await page.getByRole("textbox", { name: "Imported page path" }).fill("about.html");
  await htmlEditor.fill(
    '<!doctype html><html><head><title>About</title></head><body><main><h1>About page</h1><a href="index.html">Back home</a></main></body></html>',
  );
  await page.getByRole("tab", { name: /Page 1: Home/ }).click();
  await page.getByRole("tab", { name: "CSS" }).click();
  await page.getByRole("textbox", { name: "CSS code" }).fill("h1 { color: #123456; }");
  await page.getByRole("tab", { name: /Page 2: About/ }).click();
  await page.getByRole("tab", { name: "CSS" }).click();
  await expect(page.getByRole("textbox", { name: "CSS code" })).toHaveValue("");
  await page.getByRole("tab", { name: "HTML" }).click();
  await reviewAndImportCode(page);
  await expect(dialog).not.toBeVisible();

  const screens = page.getByRole("listbox", { name: "Screens" });
  await expect(screens.getByRole("option", { name: /Home/ })).toBeVisible();
  await expect(screens.getByRole("option", { name: /About/ })).toBeVisible();
  await screens.getByRole("option", { name: /Home/ }).click();

  const layerSearch = page.getByRole("searchbox", { name: "Search layers" });
  await layerSearch.fill("Read about");
  const linkRow = page.locator(".layer-row").filter({
    has: page.locator(".layer-name", { hasText: "Read about" }),
  });
  await expect(linkRow).toBeVisible();
  await linkRow.locator(".layer-select").click();
  await page.getByRole("tab", { name: "Interactions" }).click();
  await expect(page.getByRole("combobox", { name: "Action type" })).toHaveValue("navigate");
  await expect(page.getByRole("combobox", { name: "Action target" }).locator("option:checked"))
    .toHaveText("About");

  await page.getByRole("button", { name: "Import Code" }).click();
  await reviewAndImportCode(page);
  await expect(screens.getByRole("option", { name: /Home/ })).toHaveCount(1);
  await expect(screens.getByRole("option", { name: /About/ })).toHaveCount(1);
});

test("PF-T815 extracts repeated page components into editable shared Symbols", async ({ page }) => {
  await startWorkspace(page, "Blank project");

  await page.getByRole("button", { name: "Import Code" }).click();

  const dialog = page.getByRole("dialog", { name: "Import code" });
  const htmlEditor = page.getByRole("textbox", { name: "HTML code" });
  const sharedHeader = '<header class="site-nav"><a href="about.html">About</a></header>';
  await htmlEditor.fill(`${sharedHeader}<main><h1>Home page</h1></main>`);
  await page.getByRole("tab", { name: "CSS" }).click();
  await page.getByRole("textbox", { name: "CSS code" }).fill("");
  await page.getByRole("tab", { name: "HTML" }).click();
  await page.getByRole("textbox", { name: "Imported page name" }).fill("Home");
  await page.getByRole("textbox", { name: "Imported page path" }).fill("index.html");
  await page.getByRole("button", { name: "Add Page" }).click();
  await page.getByRole("textbox", { name: "Imported page name" }).fill("About");
  await page.getByRole("textbox", { name: "Imported page path" }).fill("about.html");
  await htmlEditor.fill(`${sharedHeader}<main><h1>About page</h1></main>`);
  await page.getByRole("tab", { name: "CSS" }).click();
  await page.getByRole("textbox", { name: "CSS code" }).fill("");
  await page.getByRole("tab", { name: "HTML" }).click();
  await reviewAndImportCode(page);
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".toast"))
    .toContainText("Created 1 of 2 selected repeated HTML candidates as shared Symbols; 0 were not selected and 1 selected candidates remained separate.");

  const symbolLibrary = page.locator(".symbol-library");
  await expect(symbolLibrary.locator(".symbol-library-item")).toHaveCount(1);
  await symbolLibrary.getByRole("button", { name: /^Edit Imported/ }).click();
  const symbolEditor = page.getByRole("dialog", { name: /Edit Imported .* master/ });
  const textInput = symbolEditor.getByRole("textbox", { name: "Text" });
  await expect(textInput).toHaveValue("About");
  await textInput.fill("Shared navigation");
  await symbolEditor.getByRole("button", { name: "Save master" }).click();
  await expect(symbolEditor).not.toBeVisible();

  const previewPromise = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Open preview" }).click();
  const preview = await previewPromise;
  const screenPicker = preview.getByLabel("Preview screen", { exact: true });
  const homeScreenId = await screenPicker.inputValue();
  await expect(preview.getByText("Shared navigation", { exact: true })).toBeVisible();
  await preview.getByText("Shared navigation", { exact: true }).click();
  await expect(preview.getByRole("heading", { name: "About page" })).toBeVisible();
  await screenPicker.selectOption(homeScreenId);
  await expect(preview.getByText("Shared navigation", { exact: true })).toBeVisible();
  await screenPicker.selectOption({ label: "About" });
  await expect(preview.getByText("Shared navigation", { exact: true })).toBeVisible();
  await preview.close();
});

test("PF-T811 imports media queries and reapplies styles for the active breakpoint", async ({ page }) => {
  await startWorkspace(page, "Blank project");
  await page.getByRole("button", { name: "Import Code" }).click();

  const dialog = page.getByRole("dialog", { name: "Import code" });
  await page.getByRole("textbox", { name: "HTML code" }).fill(
    '<main><h1 id="responsive-title">Responsive title</h1></main>',
  );
  await page.getByRole("tab", { name: "CSS" }).click();
  await page.getByRole("textbox", { name: "CSS code" }).fill(`
    #responsive-title { font-size: 32px; }
    @media (max-width: 767px) { #responsive-title { font-size: 18px; } }
    @media (min-width: 768px) and (max-width: 1023px) {
      #responsive-title { font-size: 26px; }
    }
    @media (orientation: landscape) { #responsive-title { font-size: 72px; } }
  `);
  await expect(page.getByRole("status", { name: "Responsive import warnings" }))
    .toContainText("@media (orientation: landscape)");

  await reviewAndImportCode(page);
  await expect(dialog).not.toBeVisible();
  const layerSearch = page.getByRole("searchbox", { name: "Search layers" });
  await layerSearch.fill("responsive-title");
  const titleRow = page.locator(".layer-row").filter({
    has: page.locator(".layer-name", { hasText: "responsive-title" }),
  });
  await expect(titleRow).toBeVisible();
  await titleRow.locator(".layer-select").click();

  const fontSize = page.getByRole("spinbutton", { name: "Font size" });
  const activeBreakpoint = page.getByRole("combobox", { name: "Active breakpoint" });
  await expect(activeBreakpoint.locator("option:checked")).toContainText("Desktop");
  await expect(fontSize).toHaveValue("32");

  for (const [name, expectedSize] of [["Tablet", "26"], ["Mobile", "18"], ["Desktop", "32"]]) {
    const option = activeBreakpoint.locator("option", { hasText: name });
    await activeBreakpoint.selectOption(await option.getAttribute("value") ?? "");
    await expect(fontSize).toHaveValue(expectedSize);
  }
});

test("PF-T812 loads Google Fonts on the canvas and keeps a system fallback", async ({ page }) => {
  const fontBytes = await readFile(new URL(
    "../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
    import.meta.url,
  ));
  const stylesheetUrl = "https://fonts.googleapis.com/css2?family=ProtoFlow+Test";
  const fontUrl = "https://fonts.gstatic.com/protoflow-test.woff2";
  await page.route(stylesheetUrl, (route) => route.fulfill({
    contentType: "text/css",
    headers: { "access-control-allow-origin": "*" },
    body: `@font-face {
      font-family: "ProtoFlow Test";
      font-style: normal;
      font-weight: 100 900;
      src: url("${fontUrl}") format("woff2");
    }`,
  }));
  await page.route(fontUrl, (route) => route.fulfill({
    contentType: "font/woff2",
    headers: { "access-control-allow-origin": "*" },
    body: fontBytes,
  }));
  await startWorkspace(page, "Blank project");
  await page.getByRole("button", { name: "Import Code" }).click();
  await page.getByRole("textbox", { name: "HTML code" }).fill(
    '<main><h1 id="google-font-title" style="font-family: \'ProtoFlow Test\', sans-serif">Google font on canvas</h1></main>' +
      `<link rel="stylesheet" href="${stylesheetUrl}">`,
  );
  await reviewAndImportCode(page);

  await expect(page.getByRole("dialog", { name: "Import code" })).not.toBeVisible();
  await expect.poll(() => page.evaluate(() => Array.from(document.fonts).some(
    (font) => font.family === "ProtoFlow Test" && font.status === "loaded",
  ))).toBe(true);
  const layerSearch = page.getByRole("searchbox", { name: "Search layers" });
  await layerSearch.fill("google-font-title");
  const fontRow = page.locator(".layer-row").filter({
    has: page.locator(".layer-name", { hasText: "google-font-title" }),
  });
  await expect(fontRow).toBeVisible();
  await fontRow.locator(".layer-select").click();
  await expect(page.getByLabel("Font family"))
    .toHaveValue("ProtoFlow Test, sans-serif");
});

test("PF-T812 falls back to system fonts when an external font cannot load", async ({ page }) => {
  const stylesheetUrl = "https://fonts.googleapis.com/css2?family=Missing+ProtoFlow+Font";
  const fontUrl = "https://fonts.gstatic.com/missing-protoflow-font.woff2";
  await page.route(stylesheetUrl, (route) => route.fulfill({
    contentType: "text/css",
    headers: { "access-control-allow-origin": "*" },
    body: `@font-face {
      font-family: "Missing ProtoFlow Font";
      src: url("${fontUrl}") format("woff2");
    }`,
  }));
  await page.route(fontUrl, (route) => route.fulfill({
    status: 404,
    headers: { "access-control-allow-origin": "*" },
    body: "Font not found",
  }));
  await startWorkspace(page, "Blank project");
  await page.getByRole("button", { name: "Import Code" }).click();
  await page.getByRole("textbox", { name: "HTML code" }).fill(
    '<main><h1 id="fallback-font-title" style="font-family: \'Missing ProtoFlow Font\', sans-serif">System fallback</h1></main>' +
      `<link rel="stylesheet" href="${stylesheetUrl}">`,
  );
  await reviewAndImportCode(page);

  await expect(page.getByRole("dialog", { name: "Import code" })).not.toBeVisible();
  await expect(page.locator(".toast")).toContainText(
    "Some imported fonts could not be loaded; system fallbacks are in use.",
  );
  const layerSearch = page.getByRole("searchbox", { name: "Search layers" });
  await layerSearch.fill("fallback-font-title");
  const fontRow = page.locator(".layer-row").filter({
    has: page.locator(".layer-name", { hasText: "fallback-font-title" }),
  });
  await fontRow.locator(".layer-select").click();
  await expect(page.getByLabel("Font family"))
    .toHaveValue("Missing ProtoFlow Font, sans-serif");
});
