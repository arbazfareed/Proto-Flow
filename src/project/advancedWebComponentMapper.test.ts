// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectWidgetsDeep, getPanelStates } from "./dynamicPanels";
import { importHtmlToWidgets } from "./htmlImport";
import {
  analyzeAdvancedWebComponents,
  getAdvancedWebComponentCandidates,
  mapAdvancedWebComponents,
} from "./advancedWebComponentMapper";

describe("mapAdvancedWebComponents", () => {
  beforeEach(() => {
    let id = 0;
    vi.stubGlobal("crypto", {
      randomUUID: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("counts only supported tab and accordion patterns for import review", () => {
    const html = `
      <div role="tablist" aria-label="Settings" aria-orientation="vertical">
        <button role="tab" aria-controls="one">One</button>
        <button role="tab" aria-controls="two">Two</button>
      </div>
      <section id="one">First</section>
      <section id="two">Second</section>
      <details><summary>More</summary><p>Details</p></details>
    `;

    expect(analyzeAdvancedWebComponents(html)).toEqual({ tabs: 1, accordions: 1 });
    expect(analyzeAdvancedWebComponents("<ul><li>Ordinary list</li></ul>"))
      .toEqual({ tabs: 0, accordions: 0 });
  });

  it("converts only the selected Dynamic Panel candidates", () => {
    const html = `
      <details><summary>Shipping</summary><p>Shipping details</p></details>
      <details><summary>Returns</summary><p>Return details</p></details>
    `;
    const candidates = getAdvancedWebComponentCandidates(html);
    const selected = candidates.find(({ label }) => label === "Returns");
    expect(selected).toBeDefined();

    const mapping = mapAdvancedWebComponents(
      html,
      importHtmlToWidgets(html, "", 900),
      { selectedSourceKeys: new Set([selected!.sourceKey]) },
    );

    expect(mapping.convertedCount).toBe(1);
    expect(mapping.widgets.filter(({ type }) => type === "dynamic-panel")).toHaveLength(1);
    expect(mapping.interactions).toHaveLength(2);
  });

  it("converts details into closed and open states with triggers for both directions", () => {
    const html = `
      <details>
        <summary>Shipping details</summary>
        <p>Orders ship in two business days.</p>
      </details>
    `;
    const mapping = mapAdvancedWebComponents(html, importHtmlToWidgets(html, "", 900));
    const [panel] = mapping.widgets;
    const states = getPanelStates(panel);

    expect(mapping.convertedCount).toBe(1);
    expect(panel.type).toBe("dynamic-panel");
    expect(states.map(({ name }) => name)).toEqual(["Closed", "Open"]);
    expect(states[0].widgets.map(({ props }) => props.text)).toEqual(["Shipping details"]);
    expect(states[0].widgets[0].props).toMatchObject({
      importedAccordionTrigger: true,
      importedAccordionExpanded: false,
      importedAccordionPanelId: panel.id,
    });
    expect(states[1].widgets.map(({ props }) => props.text)).toEqual([
      "Shipping details",
      "Orders ship in two business days.",
    ]);
    expect(states[1].widgets[0].props).toMatchObject({
      importedAccordionTrigger: true,
      importedAccordionExpanded: true,
      importedAccordionPanelId: panel.id,
    });
    expect(panel.props.importedAccordionPanel).toBe(true);
    expect(states[0].widgets[0].id).not.toBe(states[1].widgets[0].id);
    expect(mapping.interactions).toEqual([
      {
        triggerWidgetId: states[0].widgets[0].id,
        panelId: panel.id,
        stateId: states[1].id,
      },
      {
        triggerWidgetId: states[1].widgets[0].id,
        panelId: panel.id,
        stateId: states[0].id,
      },
    ]);
  });

  it("imports hidden ARIA tab panels into separate interactive Dynamic Panel states", () => {
    const html = `
      <style>#pricing { display: none; }</style>
      <span id="settings-label">Settings</span>
      <div role="tablist" aria-labelledby="settings-label" aria-orientation="vertical">
        <button role="tab" aria-controls="overview" aria-selected="true">Overview</button>
        <button role="tab" aria-controls="pricing">Pricing</button>
      </div>
      <section id="overview" role="tabpanel"><h2>Overview content</h2></section>
      <section id="pricing" role="tabpanel" hidden><p>Pricing content</p></section>
    `;
    const imported = importHtmlToWidgets(html, "", 900);
    const mapping = mapAdvancedWebComponents(html, imported);
    const panel = mapping.widgets.find(({ type }) => type === "dynamic-panel");
    const tabList = mapping.widgets.find(({ props }) => props.importedTabList === true);
    const states = panel ? getPanelStates(panel) : [];

    expect(imported.some(({ props }) => props.text === "Pricing content")).toBe(true);
    expect(states.map(({ name }) => name)).toEqual(["Overview", "Pricing"]);
    expect(states.map(({ widgets }) => widgets.flatMap(({ props }) =>
      typeof props.text === "string" ? [props.text] : [],
    )))
      .toEqual([["Overview content"], ["Pricing content"]]);
    expect(panel?.props.activeStateId).toBe(states[0].id);
    expect(tabList?.props.importedTabListLabel).toBe("Settings");
    expect(tabList?.props.importedTabListOrientation).toBe("vertical");
    expect(mapping.interactions).toHaveLength(2);
    expect(mapping.interactions.every(({ panelId }) => panelId === panel?.id)).toBe(true);
    expect(mapping.interactions.map(({ stateId }) => stateId)).toEqual(states.map(({ id }) => id));
  });

  it("recognizes hash-linked unordered-list tabs and keeps their list items clickable", () => {
    const html = `
      <ul>
        <li><a href="#alpha">Alpha</a></li>
        <li><a href="#beta">Beta</a></li>
      </ul>
      <div id="alpha"><p>Alpha content</p></div>
      <div id="beta"><p>Beta content</p></div>
    `;
    const mapping = mapAdvancedWebComponents(html, importHtmlToWidgets(html, "", 900));
    const panel = mapping.widgets.find(({ type }) => type === "dynamic-panel");
    const tabList = mapping.widgets.find(({ props }) => props.importedTabList === true);
    const states = panel ? getPanelStates(panel) : [];
    const ids = collectWidgetsDeep(mapping.widgets).map(({ id }) => id);
    const featuresTrigger = mapping.widgets.find(({ props }) =>
      props.importedTabStateId === states[1]?.id,
    );

    expect(states.map(({ name }) => name)).toEqual(["Alpha", "Beta"]);
    expect(panel?.props.importedTabPanel).toBe(true);
    expect(featuresTrigger?.props.importedTabPanelId).toBe(panel?.id);
    expect(featuresTrigger?.props.importedTabStateId).toBe(states[1]?.id);
    expect(featuresTrigger?.props.importedTabInitialStateId).toBe(states[0]?.id);
    expect(featuresTrigger?.props.importedTabListWidgetId).toBe(tabList?.id);
    expect(featuresTrigger?.type).toBe("paragraph");
    expect(tabList?.props.importedTabTriggerWidgetIds).toEqual(
      expect.arrayContaining(mapping.interactions.map(({ triggerWidgetId }) => triggerWidgetId)),
    );
    expect(panel?.props.importedTabTriggerWidgetIdsByState).toEqual(
      Object.fromEntries(mapping.interactions.map(({ triggerWidgetId, stateId }) => [stateId, triggerWidgetId])),
    );
    expect(mapping.interactions).toHaveLength(2);
    expect(mapping.interactions.map(({ triggerWidgetId }) => triggerWidgetId))
      .toEqual(expect.arrayContaining(mapping.widgets
        .filter(({ name }) => name === "li")
        .map(({ id }) => id)));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("does not convert ordinary lists or details without a summary", () => {
    const html = `
      <ul><li><a href="/one">One</a></li><li><a href="/two">Two</a></li></ul>
      <details><p>Unlabelled content</p></details>
    `;
    const mapping = mapAdvancedWebComponents(html, importHtmlToWidgets(html, "", 900));

    expect(mapping.convertedCount).toBe(0);
    expect(mapping.interactions).toEqual([]);
    expect(mapping.widgets.every(({ type }) => type !== "dynamic-panel")).toBe(true);
  });

  it("maps nested tabs and accordions without losing either interaction set", () => {
    const html = `
      <details>
        <summary>Account</summary>
        <div role="tablist">
          <button role="tab" aria-controls="profile">Profile</button>
          <button role="tab" aria-controls="security">Security</button>
        </div>
        <section id="profile" role="tabpanel"><p>Profile content</p></section>
        <section id="security" role="tabpanel"><p>Security content</p></section>
      </details>
    `;
    const mapping = mapAdvancedWebComponents(html, importHtmlToWidgets(html, "", 900));
    const panels = collectWidgetsDeep(mapping.widgets).filter(({ type }) => type === "dynamic-panel");

    expect(mapping.convertedCount).toBe(2);
    expect(panels).toHaveLength(2);
    expect(mapping.interactions).toHaveLength(4);
    expect(new Set(collectWidgetsDeep(mapping.widgets).map(({ id }) => id)).size)
      .toBe(collectWidgetsDeep(mapping.widgets).length);
  });
});
