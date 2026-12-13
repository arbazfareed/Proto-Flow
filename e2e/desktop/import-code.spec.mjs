import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect } from "@wdio/globals";

describe("PF-T803 Windows desktop HTML canvas rendering", () => {
  it("previews code in a sandbox and imports editable elements onto the canvas", async () => {
    const longSections = Array.from({ length: 6 }, (_, index) =>
      `<section class="long-section"><h2 id="milestone-${index + 1}">Milestone ${index + 1}</h2><p>Imported section content ${index + 1}</p></section>`,
    ).join("");
    const fullDocument = `<!doctype html><html><head><title>Desktop child care test</title><style>
      body { color: #333; font-family: Arial, sans-serif; }
      .hero { display: flex; padding: 24px; gap: 20px; background: linear-gradient(90deg, #e4f8ee, #fff); }
      .cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
      .card { padding: 16px; border: 1px solid #ddd; border-radius: 12px; }
      .long-section { min-height: 220px; padding: 24px; }
      @media (max-width: 767px) { .hero h1 { font-size: 30px; } }
      @media (max-width: 767px) and (orientation: landscape) { .hero h1 { font-size: 72px; } }
    </style></head><body>
      <main class="hero"><h1 id="document-title">Desktop full document</h1><p>Embedded styles imported</p></main>
      <section class="cards"><article class="card"><h2 id="first-card">First</h2></article><article class="card"><h2 id="second-card">Second</h2></article><article class="card"><h2 id="third-card">Third</h2></article></section>
      <section><table><thead><tr><th>Age group</th></tr></thead><tbody><tr><td>Preschool</td></tr></tbody></table><video aria-label="Program introduction"></video><input id="start-date" type="date" aria-label="Start date"></section>
      ${longSections}
      <script>document.body.dataset.ready = "yes";</script></body></html>`;
    const privacyDialog = await $('[aria-labelledby="privacy-settings-title"]');
    await privacyDialog.waitForDisplayed({ timeout: 60_000 });
    await $('//button[normalize-space(.)="Continue with both off"]').click();

    await $('[aria-labelledby="onboarding-title"]').waitForDisplayed({ timeout: 30_000 });
    await $('//button[normalize-space(.)="Continue"]').click();
    await $(
      '//button[contains(@class,"onboarding-template-card") and .//strong[normalize-space(.)="Blank project"]]',
    ).click();
    await $('//button[normalize-space(.)="Continue"]').click();
    await $('//button[normalize-space(.)="Got it"]').click();
    await $('//button[normalize-space(.)="Skip tour"]').click();
    await $('//button[normalize-space(.)="Finish"]').click();

    await $('[aria-label="Import Code"]').click();
    const dialog = await $('[role="dialog"][aria-labelledby="import-code-title"]');
    await dialog.waitForDisplayed();
    const previewFrame = () => $('iframe[title="Sandboxed code preview"]');
    const getPreviewSource = async () => {
      const frame = await previewFrame();
      if (!await frame.isExisting()) return null;
      return frame.getAttribute("srcdoc");
    };
    const iframe = await previewFrame();
    await expect(iframe).toHaveAttribute("sandbox", "allow-scripts");
    await browser.waitUntil(async () =>
      (await getPreviewSource())?.includes("connect-src 'none'") ?? false,
    );
    const previewSource = await getPreviewSource();
    expect(previewSource).toContain("connect-src 'none'");
    expect(previewSource).toContain("Welcome to ProtoFlow");

    const assetResolver = await $('[aria-label="External asset resolver"]');
    const htmlEditor = await $('[aria-label="HTML code"]');
    const setTextareaValue = async (selector, value) => {
      await browser.execute((textareaSelector, nextValue) => {
        const textarea = document.querySelector(textareaSelector);
        if (!(textarea instanceof HTMLTextAreaElement)) {
          throw new Error(`Could not find textarea ${textareaSelector}`);
        }
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
        if (!setter) throw new Error("Could not update the code editor");
        setter.call(textarea, nextValue);
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
        textarea.dispatchEvent(new Event("change", { bubbles: true }));
      }, selector, value);
      await browser.waitUntil(async () =>
        await $(selector).getValue() === value,
      );
    };
    await setTextareaValue(
      '[aria-label="HTML code"]',
      '<img src="http://assets.example.test/photo.png" alt="Photo">',
    );
    await assetResolver.scrollIntoView();
    await $('[aria-label="Resolve external assets"]').click();
    const assetWarnings = await $('[aria-label="External asset warnings"]');
    await assetWarnings.waitForDisplayed();
    expect(await assetWarnings.getText()).toContain("Use a public HTTPS URL");
    expect(await htmlEditor.getValue()).toContain("http://assets.example.test/photo.png");

    const evidenceDirectory = path.join("test-results", "desktop");
    mkdirSync(evidenceDirectory, { recursive: true });
    await browser.saveScreenshot(path.join(evidenceDirectory, "pf-t801-import-modal.png"));

    const htmlTab = await dialog.$("#import-code-tab-html");
    await htmlTab.click();
    await setTextareaValue(
      '[aria-label="HTML code"]',
      '<video aria-label="Intro"></video><table><tr><td>Report</td></tr></table><input type="date" aria-label="Start date">',
    );
    const requiredIcons = await $('[aria-label="Required icons"]');
    await browser.waitUntil(async () => (await requiredIcons.getText()).includes("Calendar"));
    expect(await requiredIcons.getText()).toContain("Video");
    expect(await requiredIcons.getText()).toContain("Table");
    await browser.waitUntil(async () =>
      (await getPreviewSource())?.includes('aria-label="Intro"') ?? false,
    );
    await browser.pause(500);
    await browser.saveScreenshot(path.join(evidenceDirectory, "pf-t802-required-icons.png"));

    await setTextareaValue('[aria-label="HTML code"]', fullDocument);
    await browser.waitUntil(async () =>
      (await getPreviewSource())?.includes("Desktop full document") ?? false,
    );
    const responsiveWarnings = await $('[aria-label="Responsive import warnings"]');
    await responsiveWarnings.waitForDisplayed();
    expect(await responsiveWarnings.getText())
      .toContain("@media (max-width: 767px) and (orientation: landscape)");
    await browser.pause(500);
    await browser.saveScreenshot(path.join(evidenceDirectory, "pf-t803-full-document-preview.png"));
    const sandboxSource = await getPreviewSource();
    expect(sandboxSource).toContain(".hero { display: flex;");
    expect(sandboxSource).toContain('document.body.dataset.ready = "yes"');

    await $('//button[normalize-space(.)="Review import"]').click();
    await $('//button[normalize-space(.)="Import selected"]').click();
    await dialog.waitForDisplayed({ reverse: true });
    await expect($(".document-name")).toHaveText("Untitled project");
    await $(".toast").waitForDisplayed();
    await browser.waitUntil(async () =>
      /^Unlocked \d+ new elements? from imported code\.$/.test(await $(".toast").getText()),
    );
    await expect($(".toast")).toHaveStyle({ "pointer-events": "none" });
    const importedTokens = await $('[aria-label="Imported Tokens"]');
    await importedTokens.waitForDisplayed();
    await importedTokens.scrollIntoView();
    await browser.saveScreenshot(path.join(evidenceDirectory, "pf-t806-imported-tokens.png"));
    const importedTextColor = (await $$('button[aria-label^="Apply text #"]'))[0];
    await importedTextColor.waitForDisplayed();
    expect(await importedTextColor.isEnabled()).toBe(true);
    await importedTextColor.click();
    await browser.waitUntil(async () =>
      (await $(".toast").getText()).includes("Applied text token"),
    );
    const importedTextStyle = (await $$('button[aria-label^="Apply Arial"]'))[0];
    await importedTextStyle.waitForDisplayed();
    expect(await importedTextStyle.isEnabled()).toBe(true);
    const importedFontWeight = (await importedTextStyle.getAttribute("aria-label")).split(" ").at(-1);
    await importedTextStyle.click();
    await browser.waitUntil(async () =>
      await $('[aria-label="Font weight"]').getValue() === importedFontWeight,
    );
    const importedTools = await $('[aria-label="Detected in imported code"]');
    const importedTable = await importedTools.$('[aria-label="Add Table"]');
    const importedDatePicker = await importedTools.$('[aria-label="Add Date picker"]');
    const importedVideo = await importedTools.$('[aria-label="Add Video"]');
    await importedTable.waitForDisplayed();
    await importedDatePicker.waitForDisplayed();
    await importedVideo.waitForDisplayed();
    await importedTable.click();
    await expect(importedTable).toHaveAttribute("aria-pressed", "true");
    const layerSearch = await $('[aria-label="Search layers"]');
    const findLayerRow = (name) =>
      $(`//div[contains(@class,"layer-row")][.//span[contains(@class,"layer-name") and normalize-space(.)="${name}"]]`);
    // Typing into the search box while the editor re-renders can drop a key, or fail to clear the old text,
    // on slow WebView2 runners ("start-date" + "document-title" became "start-datedocument-title"). Every
    // search goes through here, so the box holds exactly the text before the results are checked.
    const searchLayers = async (text) => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await layerSearch.setValue(text);
        try {
          await browser.waitUntil(async () => (await layerSearch.getValue()) === text, { timeout: 3_000, interval: 100 });
          return;
        } catch {
          // Retry the whole value.
        }
      }
      throw new Error(`Search layers did not accept "${text}"; it holds ${JSON.stringify(await layerSearch.getValue())}`);
    };
    await searchLayers("start-date");
    const dateLayer = await findLayerRow("start-date");
    await expect(dateLayer.$(".layer-select svg:not(.layer-new-icon)")).toHaveElementClass("lucide-calendar");
    await dateLayer.$(".layer-select").click();
    await expect(dateLayer).toHaveAttribute("aria-selected", "true");
    await searchLayers("document-title");
    const expectLayerVisible = async (name) => {
      const selector = `//*[contains(@class,"layer-name") and normalize-space(.)="${name}"]`;
      try {
        await browser.waitUntil(async () => (await $$(selector)).length > 0, { timeout: 10_000 });
      } catch {
        // Say what the search box held and what the list showed, so a failure explains itself.
        const state = await browser.execute(() => ({
          query: document.querySelector('[aria-label="Search layers"]')?.value,
          names: [...document.querySelectorAll(".layer-name")].map((node) => node.textContent?.trim()).slice(0, 12),
        }));
        throw new Error(`Expected layer "${name}" to appear in the filtered layer list; search box held ${JSON.stringify(state.query)}, list showed ${JSON.stringify(state.names)}`);
      }
      const matches = await $$(selector);
      await expect(matches[0]).toBeDisplayed();
    };
    await expectLayerVisible("document-title");
    const titleLayer = await findLayerRow("document-title");
    const titleSelect = await titleLayer.$(".layer-select");
    await titleSelect.click();
    await expect(titleSelect).toHaveAttribute("aria-pressed", "true");
    await expect(titleLayer).toHaveAttribute("aria-selected", "true");
    for (const heading of ["first-card", "second-card", "third-card"]) {
      await searchLayers(heading);
      await expectLayerVisible(heading);
    }
    const activeBreakpoint = await $('[aria-label="Active breakpoint"]');
    const selectedBreakpoint = await activeBreakpoint.$("option:checked");
    const desktopHeight = Number((await selectedBreakpoint.getText()).match(/×\s*(\d+)/)?.[1] ?? 0);
    expect(desktopHeight).toBeGreaterThan(900);
    await searchLayers("document-title");
    const responsiveTitle = await findLayerRow("document-title");
    await responsiveTitle.$(".layer-select").click();
    const titleFontSize = await $('[aria-label="Font size"]');
    const desktopFontSize = await titleFontSize.getValue();
    expect(Number(desktopFontSize)).toBeGreaterThan(30);
    const mobileOption = await activeBreakpoint.$("option*=Mobile");
    await activeBreakpoint.selectByAttribute("value", await mobileOption.getAttribute("value"));
    await expect(titleFontSize).toHaveValue("30");
    await importedDatePicker.click();
    await expect(importedDatePicker).toHaveAttribute("aria-pressed", "true");
    await $(".canvas-stage-surface").click();
    await searchLayers("Select date");
    const newDatePickerRow = await findLayerRow("Select date");
    await newDatePickerRow.waitForDisplayed();
    const desktopOption = await activeBreakpoint.$("option*=Desktop");
    await activeBreakpoint.selectByAttribute("value", await desktopOption.getAttribute("value"));
    await expect(titleFontSize).toHaveValue(desktopFontSize);
    for (let index = 1; index <= 6; index += 1) {
      await searchLayers(`milestone-${index}`);
      await expectLayerVisible(`milestone-${index}`);
    }
    await browser.saveScreenshot(path.join(evidenceDirectory, "pf-t803-imported-canvas.png"));

    await $('[aria-label="Import Code"]').click();
    const reopenedHtml = await $('[aria-label="HTML code"]');
    await expect(reopenedHtml).toHaveValue(fullDocument);
    await $("#import-code-tab-css").click();
    await expect($('[aria-label="CSS code"]')).toHaveValue("");
    await $("#import-code-tab-js").click();
    await expect($('[aria-label="JS code"]')).toHaveValue("");
    await browser.waitUntil(async () =>
      (await getPreviewSource())?.includes("document.body.dataset.ready") ?? false,
    );

    await $("#import-code-tab-html").click();
    const desktopFontBytes = readFileSync(new URL(
      "../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
      import.meta.url,
    )).toString("base64");
    const desktopFontCss = `@font-face {
      font-family: "ProtoFlow Desktop Font";
      src: url(data:font/woff2;base64,${desktopFontBytes}) format("woff2");
      font-weight: 100 900;
      font-style: normal;
    }
    #desktop-font-title { font-family: "ProtoFlow Desktop Font", Arial, sans-serif; }`;
    await $("#import-code-tab-html").click();
    await setTextareaValue(
      '[aria-label="HTML code"]',
      '<main><h1 id="desktop-font-title">Windows desktop font</h1></main>',
    );
    await $("#import-code-tab-css").click();
    await setTextareaValue('[aria-label="CSS code"]', desktopFontCss);
    await $("#import-code-tab-html").click();
    await $('//button[normalize-space(.)="Review import"]').click();
    await $('//button[normalize-space(.)="Import selected"]').click();
    await dialog.waitForDisplayed({ reverse: true });
    await browser.waitUntil(async () => browser.execute(() =>
      Array.from(document.fonts).some((font) =>
        font.family === "ProtoFlow Desktop Font" && font.status === "loaded",
      ),
    ), { timeout: 15_000, interval: 200 });
    await searchLayers("desktop-font-title");
    const desktopFontRow = await findLayerRow("desktop-font-title");
    await desktopFontRow.$(".layer-select").click();
    await expect($('[aria-label="Font family"]'))
      .toHaveValue("ProtoFlow Desktop Font, Arial, sans-serif");

    await $('[aria-label="Import Code"]').click();
    await $("#import-code-tab-html").click();
    await setTextareaValue(
      '[aria-label="HTML code"]',
      '<main><h1 id="failed-font-title" style="font-family: \'Broken Desktop Font\'">Fallback font</h1></main>',
    );
    await $("#import-code-tab-css").click();
    await setTextareaValue(
      '[aria-label="CSS code"]',
      '@font-face{font-family:"Broken Desktop Font";src:url(data:font/woff2;base64,AQID)}',
    );
    await $("#import-code-tab-html").click();
    await $('//button[normalize-space(.)="Review import"]').click();
    await $('//button[normalize-space(.)="Import selected"]').click();
    await dialog.waitForDisplayed({ reverse: true });
    await browser.waitUntil(async () =>
      (await $(".toast").getText()).includes("system fallbacks are in use"),
    );
    await searchLayers("failed-font-title");
    const failedFontRow = await findLayerRow("failed-font-title");
    await failedFontRow.$(".layer-select").click();
    await expect($('[aria-label="Font family"]'))
      .toHaveValue("Broken Desktop Font, Arial, sans-serif");

    await $('[aria-label="Import Code"]').click();
    const homePage = `<!doctype html><html><head><title>Home</title></head><body>
      <header class="site-nav"><a href="about.html">About</a></header>
      <main><h1>Home page</h1><a href="about.html">Read about</a></main>
    </body></html>`;
    const replaceInputValue = async (selector, value) => {
      await browser.execute((inputSelector, nextValue) => {
        const input = document.querySelector(inputSelector);
        if (!(input instanceof HTMLInputElement)) {
          throw new Error(`Could not find input ${inputSelector}`);
        }
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
        if (!setter) throw new Error("Could not update the page metadata input");
        setter.call(input, nextValue);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }, selector, value);
      await browser.waitUntil(async () => (await $(selector).getValue()) === value, {
        timeout: 5_000,
        interval: 100,
      });
    };
    await setTextareaValue('[aria-label="HTML code"]', homePage);
    await $("#import-code-tab-css").click();
    await setTextareaValue('[aria-label="CSS code"]', "");
    await $("#import-code-tab-html").click();
    await replaceInputValue('[aria-label="Imported page name"]', "Home");
    await replaceInputValue('[aria-label="Imported page path"]', "index.html");
    await $('//button[normalize-space(.)="Add Page"]').click();
    await replaceInputValue('[aria-label="Imported page name"]', "About");
    await replaceInputValue('[aria-label="Imported page path"]', "about.html");
    await setTextareaValue(
      '[aria-label="HTML code"]',
      '<!doctype html><html><head><title>About</title></head><body><header class="site-nav"><a href="about.html">About</a></header><main><h1>About page</h1><a href="index.html">Back home</a></main></body></html>',
    );
    await $("#import-code-tab-css").click();
    await setTextareaValue('[aria-label="CSS code"]', "");
    await $("#import-code-tab-html").click();
    await $('//button[normalize-space(.)="Review import"]').click();
    await $('//button[normalize-space(.)="Import selected"]').click();
    await dialog.waitForDisplayed({ reverse: true });
    await browser.waitUntil(async () => (await $(".toast").getText()).includes("Imported 2 pages."));
    const importToast = await $(".toast").getText();
    if (!importToast.includes(
      "Created 1 of 2 selected repeated HTML candidates as shared Symbols; 0 were not selected and 1 selected candidates remained separate.",
    )) {
      throw new Error(`Repeated HTML extraction was not reported: ${importToast}`);
    }
    await $('//button[@role="tab" and normalize-space(.)="Elements"]').click();
    await browser.waitUntil(async () =>
      await $('[aria-label="Symbols"] .symbol-count').isExisting(),
    );
    expect(await $('[aria-label="Symbols"] .symbol-count').getText()).toBe("1");
    const symbolItem = await $('[aria-label="Symbols"] .symbol-library-item');
    await symbolItem.scrollIntoView();
    await symbolItem.waitForDisplayed();
    expect(await $$('[aria-label="Symbols"] .symbol-library-item')).toHaveLength(1);
    await $('[aria-label="Symbols"] [aria-label^="Edit Imported"]').click();
    const symbolEditor = await $('[role="dialog"][aria-label^="Edit Imported"]');
    const symbolText = await symbolEditor.$(".symbol-editor-widgets input:not([type=color])");
    await browser.waitUntil(async () => await symbolText.getValue() === "About");
    await symbolText.setValue("Shared navigation");
    await symbolEditor.$("button.button-primary").click();
    await symbolEditor.waitForDisplayed({ reverse: true });

    const screensSection = await $('section[aria-label="Screens"]');
    await screensSection.scrollIntoView();
    const homeScreen = await $('//span[contains(@class,"page-item-name") and normalize-space(.)="Home"]');
    const aboutScreen = await $('//span[contains(@class,"page-item-name") and normalize-space(.)="About"]');
    await homeScreen.waitForDisplayed();
    await aboutScreen.waitForDisplayed();

    await $('//div[contains(@class,"page-item")][.//span[contains(@class,"page-item-name") and normalize-space(.)="Home"]]').click();
    const searchPages = await $('[aria-label="Search layers"]');
    await searchPages.setValue("Read about");
    const importedLinkRow = await $('//div[contains(@class,"layer-row")][.//span[contains(@class,"layer-name") and normalize-space(.)="Read about"]]');
    await importedLinkRow.waitForDisplayed();
    await importedLinkRow.$(".layer-select").click();
    await browser.execute(() => {
      document.getElementById("inspector-interactions-tab")?.click();
    });
    await browser.waitUntil(async () =>
      await $('[aria-label="Action target"] option:checked').getText() === "About",
    );
  });
});
