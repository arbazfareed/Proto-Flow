import { expect } from "@wdio/globals";

describe("PF-T816 Windows desktop imported components", () => {
  it("converts tabs and accordions and switches their panel states in preview", async () => {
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
    await $('[aria-label="HTML code"]').setValue(`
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
    `);
    await $('//button[normalize-space(.)="Review import"]').click();
    await $('//button[normalize-space(.)="Import selected"]').click();
    await dialog.waitForDisplayed({ reverse: true });
    await browser.waitUntil(async () =>
      (await $(".toast").getText()).includes(
        "Converted 2 of 2 selected tab or accordion patterns to Dynamic Panels; 0 were not selected and 0 selected candidates remained regular widgets.",
      ),
    );

    const editorWindow = await browser.getWindowHandle();
    await $('[aria-label="Open preview"]').click();
    await browser.waitUntil(async () => (await browser.getWindowHandles()).length > 1, {
      timeout: 30_000,
      timeoutMsg: "Preview window did not open for imported Dynamic Panels",
    });
    const previewWindow = (await browser.getWindowHandles()).find((handle) => handle !== editorWindow);
    if (!previewWindow) throw new Error("Preview window handle was not returned.");
    await browser.switchToWindow(previewWindow);
    try {
      await $('[aria-label="Preview screen"]').waitForDisplayed({ timeout: 20_000 });
      await expect($('//*[normalize-space(text())="Overview content"]')).toBeDisplayed();
      await expect($('//*[normalize-space(text())="Features content"]')).not.toBeDisplayed();
      const tabList = await $('[role="tablist"]');
      const overviewTab = await $('//*[@role="tab" and normalize-space(.)="Overview"]');
      const featuresTab = await $('//*[@role="tab" and normalize-space(.)="Features"]');
      const tabPanel = await $('[role="tabpanel"]');
      await expect(tabList).toHaveAttribute("aria-orientation", "horizontal");
      await expect(overviewTab).toHaveAttribute("aria-selected", "true");
      await expect(featuresTab).toHaveAttribute("tabindex", "-1");
      const ownedTabIds = await tabList.getAttribute("aria-owns");
      expect(ownedTabIds).toContain(await overviewTab.getAttribute("id"));
      expect(ownedTabIds).toContain(await featuresTab.getAttribute("id"));
      await expect(tabPanel).toHaveAttribute("aria-labelledby", await overviewTab.getAttribute("id"));
      await featuresTab.click();
      await expect(featuresTab).toHaveAttribute("aria-selected", "true");
      await browser.execute(
        (id) => document.getElementById(id)?.focus(),
        await featuresTab.getAttribute("id"),
      );
      await expect(featuresTab).toBeFocused();
      await browser.keys(["ArrowRight"]);
      await expect(overviewTab).toBeFocused();
      await expect(overviewTab).toHaveAttribute("aria-selected", "true");
      await browser.keys(["End"]);
      await expect(featuresTab).toBeFocused();
      await expect(featuresTab).toHaveAttribute("aria-selected", "true");
      await expect($('//*[normalize-space(text())="Features content"]')).toBeDisplayed();
      await expect($('//*[normalize-space(text())="Overview content"]')).not.toBeDisplayed();
      const accordionTrigger = await $('//*[normalize-space(text())="Show answer"]');
      await accordionTrigger.click();
      await expect($('//*[normalize-space(text())="Accordion answer"]')).toBeDisplayed();
      const accordionRegion = await $('[role="region"][aria-label="Show answer"]');
      await expect(accordionTrigger).toHaveAttribute("aria-controls", await accordionRegion.getAttribute("id"));
      await accordionTrigger.click();
      await expect($('//*[normalize-space(text())="Accordion answer"]')).not.toBeDisplayed();
    } finally {
      await browser.closeWindow();
      await browser.switchToWindow(editorWindow);
    }
  });
});
