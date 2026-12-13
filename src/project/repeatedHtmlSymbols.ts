import { createSymbolDefinition, createSymbolInstance, replaceWidgetsWithSymbolInstance } from "./symbols";
import {
  findRepeatedHtmlSubtrees,
  type RepeatedHtmlSubtreeOccurrence,
} from "./htmlImport";
import type { Screen, SymbolDefinition, Widget } from "./schema";

const IMPORT_OWNERSHIP_PROPS = [
  "importedCodeId",
  "importedPageId",
  "importedPagePath",
  "importedNodeId",
  "importedSourceKey",
  "importedHtmlSignature",
] as const;

export interface ExtractRepeatedHtmlSymbolsResult {
  screens: Screen[];
  symbols: SymbolDefinition[];
  extractedComponentCount: number;
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    return `{${Object.entries(value)
      .sort(([first], [second]) => first.localeCompare(second))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

function getSourceKey(widget: Widget): string | undefined {
  return typeof widget.props.importedSourceKey === "string"
    ? widget.props.importedSourceKey
    : undefined;
}

function isWithinSourceSubtree(sourceKey: string, rootSourceKey: string): boolean {
  return sourceKey === rootSourceKey || sourceKey.startsWith(`${rootSourceKey}.`);
}

function getOccurrenceWidgets(
  screen: Screen,
  occurrence: RepeatedHtmlSubtreeOccurrence,
): Widget[] {
  return screen.widgets
    .filter((widget) => {
      const sourceKey = getSourceKey(widget);
      return sourceKey !== undefined && isWithinSourceSubtree(sourceKey, occurrence.sourceKey);
    })
    .sort((first, second) => first.zIndex - second.zIndex);
}

function getComparableProps(props: Widget["props"]): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(props).filter(([key]) =>
      !IMPORT_OWNERSHIP_PROPS.includes(key as typeof IMPORT_OWNERSHIP_PROPS[number]),
    ),
  );
}

function getRelativeParentKeys(
  widgets: Widget[],
  rootSourceKey: string,
): Map<string, string | null> {
  const widgetsById = new Map(widgets.map((widget) => [widget.id, widget]));
  return new Map(widgets.map((widget) => {
    const parent = widget.groupId ? widgetsById.get(widget.groupId) : undefined;
    const parentSourceKey = parent ? getSourceKey(parent) : undefined;
    return [
      widget.id,
      parentSourceKey === undefined ? null : parentSourceKey.slice(rootSourceKey.length),
    ];
  }));
}

function sameOccurrenceWidgets(
  first: Widget[],
  firstRoot: string,
  second: Widget[],
  secondRoot: string,
): boolean {
  if (first.length === 0 || first.length !== second.length) return false;

  const firstByRelativeKey = new Map(
    first.map((widget) => {
      const sourceKey = getSourceKey(widget);
      return sourceKey === undefined
        ? ["", widget] as const
        : [sourceKey.slice(firstRoot.length), widget] as const;
    }),
  );
  const secondByRelativeKey = new Map(
    second.map((widget) => {
      const sourceKey = getSourceKey(widget);
      return sourceKey === undefined
        ? ["", widget] as const
        : [sourceKey.slice(secondRoot.length), widget] as const;
    }),
  );
  if (
    firstByRelativeKey.size !== first.length ||
    secondByRelativeKey.size !== second.length ||
    [...firstByRelativeKey.keys()].some((key) => !secondByRelativeKey.has(key))
  ) {
    return false;
  }

  const firstMinX = Math.min(...first.map((widget) => widget.x));
  const firstMinY = Math.min(...first.map((widget) => widget.y));
  const secondMinX = Math.min(...second.map((widget) => widget.x));
  const secondMinY = Math.min(...second.map((widget) => widget.y));
  const firstParentKeys = getRelativeParentKeys(first, firstRoot);
  const secondParentKeys = getRelativeParentKeys(second, secondRoot);

  for (const [relativeKey, firstWidget] of firstByRelativeKey) {
    const secondWidget = secondByRelativeKey.get(relativeKey);
    if (!secondWidget) return false;
    const firstParent = firstParentKeys.get(firstWidget.id);
    const secondParent = secondParentKeys.get(secondWidget.id);
    if (
      firstParent !== secondParent ||
      firstWidget.type !== secondWidget.type ||
      firstWidget.name !== secondWidget.name ||
      firstWidget.rotation !== secondWidget.rotation ||
      firstWidget.opacity !== secondWidget.opacity ||
      firstWidget.visible !== secondWidget.visible ||
      firstWidget.locked !== secondWidget.locked ||
      Math.abs((firstWidget.x - firstMinX) - (secondWidget.x - secondMinX)) > 0.01 ||
      Math.abs((firstWidget.y - firstMinY) - (secondWidget.y - secondMinY)) > 0.01 ||
      Math.abs(firstWidget.width - secondWidget.width) > 0.01 ||
      Math.abs(firstWidget.height - secondWidget.height) > 0.01 ||
      stableStringify(firstWidget.style) !== stableStringify(secondWidget.style) ||
      stableStringify(firstWidget.overrides ?? {}) !== stableStringify(secondWidget.overrides ?? {}) ||
      stableStringify(firstWidget.constraints ?? {}) !== stableStringify(secondWidget.constraints ?? {}) ||
      firstWidget.cascadeMode !== secondWidget.cascadeMode ||
      stableStringify(getComparableProps(firstWidget.props)) !==
        stableStringify(getComparableProps(secondWidget.props))
    ) {
      return false;
    }
  }

  return first.every((widget, index) => {
    const firstKey = getSourceKey(widget);
    const secondKey = getSourceKey(second[index]);
    return firstKey !== undefined &&
      secondKey !== undefined &&
      firstKey.slice(firstRoot.length) === secondKey.slice(secondRoot.length);
  });
}

function makeUniqueSymbolName(
  elementName: string,
  symbols: readonly SymbolDefinition[],
): string {
  const baseName = `Imported ${elementName}`.slice(0, 120);
  if (!symbols.some((symbol) => symbol.name === baseName)) return baseName;
  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${baseName.slice(0, 120 - ` (${suffix})`.length)} (${suffix})`;
    if (!symbols.some((symbol) => symbol.name === candidate)) return candidate;
  }
}

function remapInteractionRules(
  screen: Screen,
  sourceToSymbolIds: ReadonlyMap<string, string>,
): Screen {
  const seenRules = new Set<string>();
  const interactionRules = screen.interactionRules.flatMap((rule) => {
    const remappedTarget = rule.widgetId
      ? sourceToSymbolIds.get(rule.widgetId)
      : undefined;
    const remappedActions = rule.actions.some((action) => sourceToSymbolIds.has(action.target));
    if (!remappedTarget && !remappedActions) return [rule];
    const remapped = {
      ...rule,
      widgetId: remappedTarget ?? rule.widgetId,
      actions: rule.actions.map((action) => ({
        ...action,
        target: sourceToSymbolIds.get(action.target) ?? action.target,
      })),
    };
    const key = stableStringify({
      widgetId: remapped.widgetId,
      importedCodeId: remapped.importedCodeId,
      event: remapped.event,
      conditionMode: remapped.conditionMode,
      conditions: remapped.conditions,
      actions: remapped.actions,
      localVariables: remapped.localVariables,
    });
    if (seenRules.has(key)) return [];
    seenRules.add(key);
    return [remapped];
  });
  return { ...screen, interactionRules };
}

export function extractRepeatedHtmlSymbols(
  screens: readonly Screen[],
  pages: readonly { html: string; css: string }[],
  existingSymbols: readonly SymbolDefinition[],
  options?: { selectedSignatures?: ReadonlySet<string> },
): ExtractRepeatedHtmlSymbolsResult {
  if (screens.length !== pages.length) {
    throw new Error("Imported screens and page sources must have the same length.");
  }

  const occurrences = findRepeatedHtmlSubtrees(pages).filter((candidate) =>
    !options?.selectedSignatures || options.selectedSignatures.has(candidate.signature),
  );
  const nextScreens = [...screens];
  const nextSymbols = [...existingSymbols];
  const selectedOccurrences = new Map<number, string[]>();
  let extractedComponentCount = 0;

  for (const candidate of occurrences.sort((first, second) => second.nodeCount - first.nodeCount)) {
    const eligible = candidate.occurrences.filter((occurrence) => {
      const screen = nextScreens[occurrence.pageIndex];
      return screen && getOccurrenceWidgets(screen, occurrence)
        .some((widget) => getSourceKey(widget) === occurrence.sourceKey);
    });
    if (new Set(eligible.map(({ pageIndex }) => pageIndex)).size < 2) continue;
    if (eligible.some((occurrence) =>
      (selectedOccurrences.get(occurrence.pageIndex) ?? [])
        .some((sourceKey) => isWithinSourceSubtree(occurrence.sourceKey, sourceKey)),
    )) {
      continue;
    }

    const widgetGroups = eligible.map((occurrence) => ({
      occurrence,
      widgets: getOccurrenceWidgets(nextScreens[occurrence.pageIndex], occurrence),
    }));
    const [base] = widgetGroups;
    if (!base || widgetGroups.some(({ occurrence, widgets }) =>
      !sameOccurrenceWidgets(
        base.widgets,
        base.occurrence.sourceKey,
        widgets,
        occurrence.sourceKey,
      ),
    )) {
      continue;
    }

    const baseRoot = base.widgets.find(
      (widget) => getSourceKey(widget) === base.occurrence.sourceKey,
    );
    if (!baseRoot) continue;
    const existingSymbol = nextSymbols.find((symbol) =>
      symbol.widgets.some((widget) =>
        widget.props.importedHtmlSignature === candidate.signature,
      ),
    );
    const sourceWidgets = base.widgets.map((widget) =>
      widget.id === baseRoot.id
        ? { ...widget, props: { ...widget.props, importedHtmlSignature: candidate.signature } }
        : widget,
    );
    const symbol = createSymbolDefinition(
      existingSymbol?.name ?? makeUniqueSymbolName(base.occurrence.elementName, nextSymbols),
      sourceWidgets,
    );
    if (existingSymbol) symbol.id = existingSymbol.id;
    const previousSymbolIndex = nextSymbols.findIndex((entry) => entry.id === symbol.id);
    if (previousSymbolIndex === -1) nextSymbols.push(symbol);
    else nextSymbols[previousSymbolIndex] = symbol;

    const symbolIdsByRelativeSourceKey = new Map(
      symbol.widgets.flatMap((widget) => {
        const sourceKey = getSourceKey(widget);
        return sourceKey === undefined
          ? []
          : [[sourceKey.slice(base.occurrence.sourceKey.length), widget.id] as const];
      }),
    );
    const pagePlans = new Map<number, {
      widgets: Widget[];
      sourceToSymbolIds: Map<string, string>;
    }>();
    for (const { occurrence, widgets } of widgetGroups) {
      const screen = nextScreens[occurrence.pageIndex];
      const root = widgets.find((widget) => getSourceKey(widget) === occurrence.sourceKey);
      if (!root) continue;
      const sourceToSymbolIds = new Map<string, string>();
      for (const widget of widgets) {
        const sourceKey = getSourceKey(widget);
        const symbolWidgetId = sourceKey === undefined
          ? undefined
          : symbolIdsByRelativeSourceKey.get(sourceKey.slice(occurrence.sourceKey.length));
        if (symbolWidgetId) sourceToSymbolIds.set(widget.id, symbolWidgetId);
      }
      if (sourceToSymbolIds.size !== widgets.length) {
        throw new Error("A repeated imported component could not map all of its canvas elements to the shared Symbol.");
      }

      const instance = createSymbolInstance(
        symbol,
        Math.min(...widgets.map((widget) => widget.x)),
        Math.min(...widgets.map((widget) => widget.y)),
        Math.min(...widgets.map((widget) => widget.zIndex)),
      );
      instance.id = root.id;
      instance.groupId = root.groupId;
      instance.props = {
        ...instance.props,
        ...Object.fromEntries(
          IMPORT_OWNERSHIP_PROPS
            .filter((key) => key !== "importedHtmlSignature")
            .flatMap((key) => root.props[key] === undefined ? [] : [[key, root.props[key]]]),
        ),
        importedHtmlSignature: candidate.signature,
        label: symbol.name,
      };
      const plan = pagePlans.get(occurrence.pageIndex) ?? {
        widgets: screen.widgets,
        sourceToSymbolIds: new Map<string, string>(),
      };
      plan.widgets = replaceWidgetsWithSymbolInstance(
        plan.widgets,
        new Set(widgets.map((widget) => widget.id)),
        instance,
      );
      sourceToSymbolIds.forEach((symbolWidgetId, sourceWidgetId) =>
        plan.sourceToSymbolIds.set(sourceWidgetId, symbolWidgetId),
      );
      pagePlans.set(occurrence.pageIndex, plan);
      selectedOccurrences.set(occurrence.pageIndex, [
        ...(selectedOccurrences.get(occurrence.pageIndex) ?? []),
        occurrence.sourceKey,
      ]);
    }
    for (const [pageIndex, plan] of pagePlans) {
      nextScreens[pageIndex] = remapInteractionRules({
        ...nextScreens[pageIndex],
        widgets: plan.widgets,
      }, plan.sourceToSymbolIds);
    }
    extractedComponentCount += 1;
  }

  return { screens: nextScreens, symbols: nextSymbols, extractedComponentCount };
}
