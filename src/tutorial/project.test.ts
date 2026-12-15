import { describe, expect, it } from "vitest";
import { collectWidgetsDeep, getActivePanelState } from "../project/dynamicPanels";
import { validateInteractionRules } from "../project/interactions";
import { createTutorialProjectCopy } from "./project";

describe("interactive tutorial project", () => {
  it("ships the requested screens and Axure-parity examples", () => {
    const project = createTutorialProjectCopy();
    expect(project.screens.map((screen) => screen.name)).toEqual([
      "Home",
      "Details",
      "Settings",
      "Dashboard",
    ]);
    expect(project.screens[0].device?.presetId).toBe("iphone-15");
    expect(project.screens[1].device?.presetId).toBe("iphone-15");
    expect(project.screens[3].device?.presetId).toBe("desktop-1440-900");
    expect(project.variables).toHaveLength(4);
    expect(project.screens[0].widgets.find((widget) => widget.type === "dynamic-panel")?.props.states).toHaveLength(3);
    expect(project.screens[0].widgets.find((widget) => widget.type === "repeater")?.props.dataset).toHaveLength(5);
    expect(project.screens.flatMap((screen) => screen.widgets).some((widget) => widget.notes?.requirementId === "REQ-HOME-01")).toBe(true);
    expect(project.screens.find((screen) => screen.name === "Settings")?.widgets.find((widget) => widget.props.richText === true)).toBeDefined();
    expect(project.screens.reduce((count, screen) => count + screen.interactionRules.length, 0)).toBeGreaterThanOrEqual(3);
    expect(project.screens[0].interactionRules.some((rule) => rule.actions.some((action) => action.type === "navigate"))).toBe(true);
    expect(project.screens[0].interactionRules.some((rule) => rule.actions.some((action) => action.type === "show"))).toBe(true);
    expect(project.screens[0].interactionRules.some((rule) => rule.actions.some((action) => action.type === "setPanelState"))).toBe(true);
    expect(collectWidgetsDeep(project.screens[0].widgets).some((widget) => widget.props.text === "Updated: [[now()]]")).toBe(true);

    for (const screen of project.screens) {
      expect(validateInteractionRules(project, screen).filter((issue) => issue.severity === "error"))
        .toEqual([]);
    }
  });

  it("creates an isolated editable copy each time", () => {
    const first = createTutorialProjectCopy();
    const second = createTutorialProjectCopy();
    expect(first.id).not.toBe(second.id);
    expect(first.screens[0].id).toBe(second.screens[0].id);
  });

  it("keeps phone content in safe areas and fits every checklist row", () => {
    const project = createTutorialProjectCopy();
    const phoneScreens = project.screens.filter((screen) => screen.device?.presetId === "iphone-15");

    for (const screen of phoneScreens) {
      const device = screen.device!;
      for (const widget of screen.widgets.filter((item) => item.visible)) {
        expect(widget.x, `${screen.name}: ${widget.name} left`).toBeGreaterThanOrEqual(0);
        expect(widget.y, `${screen.name}: ${widget.name} top`)
          .toBeGreaterThanOrEqual(device.insets?.top ?? 0);
        expect(widget.x + widget.width, `${screen.name}: ${widget.name} right`)
          .toBeLessThanOrEqual(device.width);
        expect(widget.y + widget.height, `${screen.name}: ${widget.name} bottom`)
          .toBeLessThanOrEqual(device.height - (device.insets?.bottom ?? 0));
      }
    }

    const panel = project.screens[0].widgets.find((widget) => widget.type === "dynamic-panel");
    expect(panel).toBeDefined();
    if (!panel) return;
    for (const widget of getActivePanelState(panel)?.widgets ?? []) {
      expect(widget.x).toBeGreaterThanOrEqual(panel.x);
      expect(widget.y).toBeGreaterThanOrEqual(panel.y);
      expect(widget.x + widget.width).toBeLessThanOrEqual(panel.x + panel.width);
      expect(widget.y + widget.height).toBeLessThanOrEqual(panel.y + panel.height);
    }

    const repeater = project.screens[0].widgets.find((widget) => widget.type === "repeater");
    expect(repeater).toBeDefined();
    if (!repeater) return;

    const rowHeight = typeof repeater.props.rowHeight === "number" ? repeater.props.rowHeight : 0;
    const gap = typeof repeater.props.gap === "number" ? repeater.props.gap : 0;
    const dataset = repeater.props.dataset;
    expect(rowHeight).toBeGreaterThan(0);
    expect(Array.isArray(dataset)).toBe(true);
    if (!Array.isArray(dataset)) return;
    expect(repeater.height).toBeGreaterThanOrEqual(dataset.length * rowHeight + (dataset.length - 1) * gap);
  });
});
