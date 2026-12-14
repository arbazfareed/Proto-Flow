import { withPanelStates, type DynamicPanelState } from "./dynamicPanels";
import { extractImportedCode, parseImportedHtmlDocument } from "./importedCode";
import type { Widget } from "./schema";

type AccordionPattern = {
  type: "accordion";
  sourceKey: string;
  summarySourceKey: string;
  name: string;
  isOpen: boolean;
};

type TabsPattern = {
  type: "tabs";
  sourceKey: string;
  label: string;
  orientation: "horizontal" | "vertical";
  tabs: Array<{
    triggerSourceKeys: string[];
    panelSourceKey: string;
    name: string;
    selected: boolean;
  }>;
};

type AdvancedWebComponentPattern = AccordionPattern | TabsPattern;
const MAX_PATTERN_NODES = 2_000;
const MAX_PATTERN_DEPTH = 32;

export interface PanelStateInteraction {
  triggerWidgetId: string;
  panelId: string;
  stateId: string;
}

export interface AdvancedWebComponentMapping {
  widgets: Widget[];
  interactions: PanelStateInteraction[];
  convertedCount: number;
}

export interface AdvancedWebComponentCandidate {
  sourceKey: string;
  type: "tabs" | "accordion";
  label: string;
}

function isRole(element: Element, role: string): boolean {
  return element.getAttribute("role")?.toLowerCase().split(/\s+/).includes(role) ?? false;
}

function sourceKeysByElement(body: Element): Map<Element, string> {
  const keys = new Map<Element, string>();
  let nodeCount = 0;
  const visit = (element: Element, sourceKey: string, depth: number) => {
    if (nodeCount >= MAX_PATTERN_NODES || depth > MAX_PATTERN_DEPTH) return;
    nodeCount += 1;
    keys.set(element, sourceKey);
    Array.from(element.children).forEach((child, index) =>
      visit(child, `${sourceKey}.${index}`, depth + 1),
    );
  };
  Array.from(body.children).forEach((child, index) => visit(child, `body.${index}`, 0));
  return keys;
}

function getTargetPanel(
  control: Element,
  elementsById: ReadonlyMap<string, Element>,
): Element | undefined {
  const controlledId = control.getAttribute("aria-controls")?.trim().split(/\s+/)[0];
  if (controlledId) return elementsById.get(controlledId);

  const href = control.getAttribute("href")?.trim();
  if (href?.startsWith("#") && href.length > 1) {
    return elementsById.get(href.slice(1));
  }

  const target = control.getAttribute("data-tab-target")?.trim();
  if (target?.startsWith("#") && target.length > 1) {
    return elementsById.get(target.slice(1));
  }
  return undefined;
}

function tabName(control: Element, index: number): string {
  return control.textContent?.replace(/\s+/g, " ").trim() ||
    control.getAttribute("aria-label")?.trim() ||
    control.getAttribute("title")?.trim() ||
    `Tab ${index + 1}`;
}

function tabListName(list: Element, elementsById: ReadonlyMap<string, Element>): string {
  const ariaLabel = list.getAttribute("aria-label")?.trim();
  if (ariaLabel) return ariaLabel;
  const labelledBy = list.getAttribute("aria-labelledby")?.trim().split(/\s+/) ?? [];
  const referencedText = labelledBy
    .map((id) => elementsById.get(id)?.textContent?.replace(/\s+/g, " ").trim())
    .filter((name): name is string => Boolean(name));
  return referencedText.join(" ") || "Tabs";
}

function tabSelected(control: Element, tabList: Element): boolean {
  let current: Element | null = control;
  while (current && current !== tabList) {
    if (
      current.getAttribute("aria-selected") === "true" ||
      current.getAttribute("aria-current") === "page" ||
      current.getAttribute("tabindex") === "0" ||
      current.classList.contains("active") ||
      current.classList.contains("selected")
    ) return true;
    current = current.parentElement;
  }
  return false;
}

function detectTabPatterns(
  body: Element,
  keys: ReadonlyMap<Element, string>,
  elementsById: ReadonlyMap<string, Element>,
): TabsPattern[] {
  const patterns: TabsPattern[] = [];
  const tabLists = Array.from(body.querySelectorAll('[role="tablist"], ul'));

  for (const list of tabLists) {
    const explicitTabList = isRole(list, "tablist");
    const controls = Array.from(list.querySelectorAll(
      '[role="tab"], [aria-controls], a[href^="#"], [data-tab-target]',
    )).filter((control) => explicitTabList
      ? control.closest('[role="tablist"]') === list
      : control.closest("ul") === list);
    const tabs = controls.flatMap((control, index) => {
      const panel = getTargetPanel(control, elementsById);
      if (!panel) return [];
      if (!explicitTabList &&
        !control.getAttribute("href")?.trim().startsWith("#") &&
        !control.getAttribute("aria-controls") &&
        !control.getAttribute("data-tab-target")) return [];
      const panelSourceKey = keys.get(panel);
      if (!panelSourceKey) return [];
      const triggerSourceKeys: string[] = [];
      let triggerAncestor: Element | null = control;
      while (triggerAncestor && triggerAncestor !== list) {
        const sourceKey = keys.get(triggerAncestor);
        if (sourceKey) triggerSourceKeys.push(sourceKey);
        triggerAncestor = triggerAncestor.parentElement;
      }
      if (triggerSourceKeys.length === 0) return [];
      return [{
        triggerSourceKeys,
        panelSourceKey,
        name: tabName(control, index),
        selected: tabSelected(control, list),
      }];
    });

    if (tabs.length < 2) continue;
    if (new Set(tabs.map(({ panelSourceKey }) => panelSourceKey)).size !== tabs.length) continue;
    const panelKeys = tabs.map(({ panelSourceKey }) => panelSourceKey);
    if (panelKeys.some((key, index) => panelKeys.some((other, otherIndex) =>
      index !== otherIndex && other.startsWith(`${key}.`),
    ))) continue;
    const sourceKey = keys.get(list);
    if (!sourceKey) continue;
    patterns.push({
      type: "tabs",
      sourceKey,
      label: tabListName(list, elementsById),
      orientation: list.getAttribute("aria-orientation")?.toLowerCase() === "vertical"
        ? "vertical"
        : "horizontal",
      tabs,
    });
  }

  return patterns;
}

function findPatterns(html: string): {
  patterns: AdvancedWebComponentPattern[];
  renderSourceKeys: string[];
} {
  const extracted = extractImportedCode(html);
  const { body } = parseImportedHtmlDocument(extracted.html);
  const keys = sourceKeysByElement(body);
  const elementsById = new Map<string, Element>();
  for (const element of Array.from(body.querySelectorAll("[id]"))) {
    const id = element.id.trim();
    if (id && !elementsById.has(id)) elementsById.set(id, element);
  }

  const patterns: AdvancedWebComponentPattern[] = [];
  for (const details of Array.from(body.querySelectorAll("details"))) {
    if (details.hasAttribute("hidden")) continue;
    const summary = details.firstElementChild;
    if (!summary || summary.tagName.toLowerCase() !== "summary") continue;
    const sourceKey = keys.get(details);
    const summarySourceKey = keys.get(summary);
    if (sourceKey && summarySourceKey) {
      patterns.push({
        type: "accordion",
        sourceKey,
        summarySourceKey,
        name: summary.textContent?.replace(/\s+/g, " ").trim() || "Accordion",
        isOpen: details.hasAttribute("open"),
      });
    }
  }
  patterns.push(...detectTabPatterns(body, keys, elementsById));

  return {
    patterns,
    renderSourceKeys: patterns.flatMap((pattern) =>
      pattern.type === "accordion"
        ? [pattern.sourceKey]
        : pattern.tabs.map(({ panelSourceKey }) => panelSourceKey),
    ),
  };
}

export function getAdvancedWebComponentCandidates(html: string): AdvancedWebComponentCandidate[] {
  return findPatterns(html).patterns.map((pattern) => ({
    sourceKey: pattern.sourceKey,
    type: pattern.type,
    label: pattern.type === "accordion"
      ? pattern.name
      : namesForTabs(pattern.tabs).join(", "),
  }));
}

export function analyzeAdvancedWebComponents(html: string): {
  tabs: number;
  accordions: number;
} {
  const patterns = findPatterns(html).patterns;
  return {
    tabs: patterns.filter((pattern) => pattern.type === "tabs").length,
    accordions: patterns.filter((pattern) => pattern.type === "accordion").length,
  };
}

export function getAdvancedWebComponentRenderSourceKeys(html: string): string[] {
  return [...new Set(findPatterns(html).renderSourceKeys)];
}

function importedSourceKey(widget: Widget): string | undefined {
  return typeof widget.props.importedSourceKey === "string"
    ? widget.props.importedSourceKey
    : undefined;
}

function sourceContains(sourceKey: string, rootKey: string): boolean {
  return sourceKey === rootKey || sourceKey.startsWith(`${rootKey}.`);
}

function containsPattern(
  parent: AdvancedWebComponentPattern,
  child: AdvancedWebComponentPattern,
): boolean {
  if (parent === child) return false;
  if (parent.type === "accordion") {
    return sourceContains(child.sourceKey, parent.sourceKey);
  }
  return parent.tabs.some(({ panelSourceKey }) =>
    sourceContains(child.sourceKey, panelSourceKey),
  );
}

function namesForTabs(tabs: TabsPattern["tabs"]): string[] {
  const counts = new Map<string, number>();
  return tabs.map(({ name }, index) => {
    const baseName = name || `Tab ${index + 1}`;
    const count = (counts.get(baseName) ?? 0) + 1;
    counts.set(baseName, count);
    return count === 1 ? baseName : `${baseName} ${count}`;
  });
}

function removeImportedNodeId(widget: Widget): Widget["props"] {
  const props = { ...widget.props };
  delete props.importedNodeId;
  return props;
}

function setStateRootGroup(widgets: Widget[], rootId: string, panelId: string): Widget[] {
  return widgets.map((widget) => widget.id === rootId
    ? { ...widget, groupId: panelId }
    : widget);
}

function applyAccordion(
  widgets: Widget[],
  pattern: AccordionPattern,
): { widgets: Widget[]; interactions: PanelStateInteraction[] } | undefined {
  const rootIndex = widgets.findIndex((widget) =>
    importedSourceKey(widget) === pattern.sourceKey,
  );
  const summaryIndex = widgets.findIndex((widget) =>
    importedSourceKey(widget) === pattern.summarySourceKey,
  );
  if (rootIndex < 0 || summaryIndex < 0) return undefined;

  const root = widgets[rootIndex];
  const summary = widgets[summaryIndex];
  if (root.type === "dynamic-panel") return undefined;
  const descendants = widgets.filter((widget) => {
    const key = importedSourceKey(widget);
    return key !== undefined && sourceContains(key, pattern.sourceKey) &&
      widget.id !== root.id && widget.id !== summary.id;
  });
  if (descendants.length === 0) return undefined;

  const closedState: DynamicPanelState = {
    id: crypto.randomUUID(),
    name: "Closed",
    widgets: [{
      ...summary,
      groupId: root.id,
      props: {
        ...summary.props,
        importedAccordionTrigger: true,
        importedAccordionExpanded: false,
        importedAccordionPanelId: root.id,
      },
    }],
  };
  const openSummary = {
    ...summary,
    id: crypto.randomUUID(),
    groupId: root.id,
    props: {
      ...summary.props,
      importedAccordionTrigger: true,
      importedAccordionExpanded: true,
      importedAccordionPanelId: root.id,
    },
  };
  const openState: DynamicPanelState = {
    id: crypto.randomUUID(),
    name: "Open",
    widgets: [
      openSummary,
      ...descendants.map((widget) => ({
        ...widget,
        groupId: widget.groupId === root.id ? root.id : widget.groupId,
      })),
    ],
  };
  const states = [closedState, openState];
  const activeStateId = pattern.isOpen ? openState.id : closedState.id;
  const panel = withPanelStates(
    {
      ...root,
      type: "dynamic-panel",
      props: {
        ...root.props,
        label: pattern.name,
        importedAccordionPanel: true,
      },
    },
    states,
    activeStateId,
  );
  const removedIds = new Set([root.id, ...descendants.map(({ id }) => id), summary.id]);
  const insertionIndex = Math.min(rootIndex, summaryIndex, ...descendants.map((widget) =>
    widgets.findIndex(({ id }) => id === widget.id),
  ));
  const nextWidgets = widgets.filter((widget) => !removedIds.has(widget.id));
  nextWidgets.splice(insertionIndex, 0, panel);

  return {
    widgets: nextWidgets,
    interactions: [
      { triggerWidgetId: summary.id, panelId: panel.id, stateId: openState.id },
      { triggerWidgetId: openSummary.id, panelId: panel.id, stateId: closedState.id },
    ],
  };
}

function applyTabs(
  widgets: Widget[],
  pattern: TabsPattern,
): { widgets: Widget[]; interactions: PanelStateInteraction[] } | undefined {
  const tabList = widgets.find((widget) => importedSourceKey(widget) === pattern.sourceKey);
  const roots = pattern.tabs.map(({ panelSourceKey }) =>
    widgets.find((widget) => importedSourceKey(widget) === panelSourceKey),
  );
  if (!tabList || roots.some((root) => !root || root.type === "dynamic-panel")) return undefined;
  const panelRoots = roots as Widget[];
  const stateNames = namesForTabs(pattern.tabs);
  const stateIds = pattern.tabs.map(() => crypto.randomUUID());
  const panelRoot = panelRoots[0];
  const panelId = crypto.randomUUID();

  const states = pattern.tabs.map((tab, index) => {
    const root = panelRoots[index];
    const sourceWidgets = widgets.filter((widget) => {
      const key = importedSourceKey(widget);
      return key !== undefined && sourceContains(key, tab.panelSourceKey);
    });
    const stateWidgets = setStateRootGroup(sourceWidgets, root.id, panelId);
    return {
      id: stateIds[index],
      name: stateNames[index],
      widgets: stateWidgets,
    };
  });
  if (states.some((state) => state.widgets.length === 0)) return undefined;

  const selectedIndex = pattern.tabs.findIndex(({ selected }) => selected);
  const activeIndex = selectedIndex < 0 ? 0 : selectedIndex;
  const triggers = pattern.tabs.map((tab) =>
    tab.triggerSourceKeys
      .map((sourceKey) => widgets.find((widget) => importedSourceKey(widget) === sourceKey))
      .find((widget) => widget !== undefined),
  );
  const tabTriggers = triggers.filter((trigger): trigger is Widget => trigger !== undefined);
  if (
    tabTriggers.length !== pattern.tabs.length ||
    new Set(tabTriggers.map((trigger) => trigger.id)).size !== pattern.tabs.length
  ) return undefined;
  const interactions = pattern.tabs.map((_tab, index) => ({
    triggerWidgetId: tabTriggers[index].id,
    panelId,
    stateId: stateIds[index],
  }));
  const panel = withPanelStates(
    {
      ...panelRoot,
      id: panelId,
      type: "dynamic-panel",
      props: {
        ...removeImportedNodeId({ ...panelRoot, id: panelId }),
        label: "Tab content",
        importedTabPanel: true,
        importedTabTriggerWidgetIdsByState: Object.fromEntries(interactions.map(
          ({ triggerWidgetId, stateId }) => [stateId, triggerWidgetId],
        )),
      },
    },
    states,
    stateIds[activeIndex],
  );
  const sourceKeys = new Set(pattern.tabs.map(({ panelSourceKey }) => panelSourceKey));
  const removedIds = new Set(widgets.flatMap((widget) => {
    const key = importedSourceKey(widget);
    return key !== undefined && [...sourceKeys].some((sourceKey) => sourceContains(key, sourceKey))
      ? [widget.id]
      : [];
  }));
  const insertionIndex = Math.min(...panelRoots.map((root) =>
    widgets.findIndex(({ id }) => id === root.id),
  ));
  const triggerStates = new Map(interactions.map(({ triggerWidgetId, stateId }) => [
    triggerWidgetId,
    stateId,
  ]));
  const tabTriggerWidgetIds = tabTriggers.map(({ id }) => id);
  const nextWidgets = widgets
    .filter((widget) => !removedIds.has(widget.id))
    .map((widget) => {
      const stateId = triggerStates.get(widget.id);
      if (widget.id === tabList.id) {
        return {
          ...widget,
          props: {
            ...widget.props,
            importedTabList: true,
            importedTabListLabel: pattern.label,
            importedTabListOrientation: pattern.orientation,
            importedTabTriggerWidgetIds: tabTriggerWidgetIds,
          },
        };
      }
      return stateId
        ? {
            ...widget,
            props: {
              ...widget.props,
              importedTabPanelId: panel.id,
              importedTabStateId: stateId,
              importedTabInitialStateId: stateIds[activeIndex],
              importedTabListWidgetId: tabList.id,
              importedTabOrientation: pattern.orientation,
            },
          }
        : widget;
    });
  nextWidgets.splice(insertionIndex, 0, panel);

  return { widgets: nextWidgets, interactions };
}

export function mapAdvancedWebComponents(
  html: string,
  importedWidgets: Widget[],
  options?: { selectedSourceKeys?: ReadonlySet<string> },
): AdvancedWebComponentMapping {
  const { patterns } = findPatterns(html);
  let widgets = [...importedWidgets];
  const interactions: PanelStateInteraction[] = [];
  let convertedCount = 0;
  const orderedPatterns = [...patterns].sort((first, second) =>
    second.sourceKey.split(".").length - first.sourceKey.split(".").length,
  );

  for (const pattern of orderedPatterns) {
    if (options?.selectedSourceKeys && !options.selectedSourceKeys.has(pattern.sourceKey)) continue;
    const nestingDepth = patterns.filter((parent) => containsPattern(parent, pattern)).length;
    if (nestingDepth >= 5) continue;
    const converted = pattern.type === "accordion"
      ? applyAccordion(widgets, pattern)
      : applyTabs(widgets, pattern);
    if (!converted) continue;
    widgets = converted.widgets;
    interactions.push(...converted.interactions);
    convertedCount += 1;
  }

  return { widgets, interactions, convertedCount };
}
