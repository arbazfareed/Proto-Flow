/** Helpers that read and change the widgets on the active screen. */
import { DEFAULT_DEVICE_PRESET } from "../../devices/catalog";
import { collectWidgetsDeep, flattenActivePanelWidgets, flattenRepeaterTemplateWidgets, mapWidgetsDeep } from "../../project/dynamicPanels";
import { getWidgetParentIdMap, syncWidgetGroupIdsToContainment } from "../../project/layers";
import { getScreenBreakpoints, resolveActiveBreakpoint, resolveWidgetsForBreakpoint, updateWidgetOverride } from "../../project/responsive";
import { type Project, type Screen, type Widget } from "../../project/schema";
import { DEFAULT_TEXT_FONT_SIZE, DEFAULT_TEXT_LINE_HEIGHT } from "../../project/textDefaults";
import { useStore } from "../../store";
import { roundGeometry } from "../roundGeometry";
import { getShapeDefinition, measureTextBounds } from "../shapes";
import { normalizeListItems } from "../styleInspector";
import { DOUBLE_CLICK_LABEL_TYPES, DOUBLE_CLICK_TITLE_STRIP_TYPES } from "./canvasTypes";
import type { EditableWidgetText, WidgetGeometryUpdate } from "./canvasTypes";

export function duplicateScreenForCanvas(screen: Screen): Screen {
  const widgetIds = new Map<string, string>();
  const groupIds = new Map<string, string>();
  const widgets = screen.widgets.map((widget) => {
    const id = crypto.randomUUID();
    widgetIds.set(widget.id, id);
    if (widget.groupId && !groupIds.has(widget.groupId)) {
      groupIds.set(widget.groupId, crypto.randomUUID());
    }
    return {
      ...structuredClone(widget),
      id,
      groupId: widget.groupId ? groupIds.get(widget.groupId) : undefined,
    };
  });
  return {
    ...structuredClone(screen),
    id: crypto.randomUUID(),
    name: `${screen.name} copy`.slice(0, 120),
    widgets,
    interactionRules: screen.interactionRules.map((rule) => ({
      ...structuredClone(rule),
      id: crypto.randomUUID(),
      actions: rule.actions.map((action) => ({
        ...action,
        target: widgetIds.get(action.target) ?? action.target,
      })),
    })),
  };
}

export function getCanvasWidgets(screen: Screen, repeaterId: string | null = null): Widget[] {
  const widgets = flattenActivePanelWidgets(screen.widgets);
  if (!repeaterId) return widgets;
  const repeater = collectWidgetsDeep(widgets).find((widget) =>
    widget.id === repeaterId && widget.type === "repeater",
  );
  return repeater
    ? [...widgets, ...flattenRepeaterTemplateWidgets(repeater, repeater.x, repeater.y)]
    : widgets;
}

export function getEffectiveScreenWidgets(
  screen: Screen,
  breakpointId: string | null,
  repeaterId: string | null = null,
): Widget[] {
  const breakpoint = resolveActiveBreakpoint(screen, breakpointId);
  return resolveWidgetsForBreakpoint(
    getCanvasWidgets(screen, repeaterId),
    breakpoint,
    screen.device?.width ?? DEFAULT_DEVICE_PRESET.viewport.width,
    screen.device?.height ?? DEFAULT_DEVICE_PRESET.viewport.height,
    screen.compactLayout,
  );
}

/** The given widgets plus every unlocked widget nested inside them, at any depth. */
export function withNestedWidgets(widgets: readonly Widget[], ids: readonly string[]): string[] {
  const parentById = getWidgetParentIdMap(widgets);
  const childrenById = new Map<string, string[]>();
  for (const [childId, parentId] of parentById) {
    childrenById.set(parentId, [...(childrenById.get(parentId) ?? []), childId]);
  }
  const lockedIds = new Set(widgets.filter((item) => item.locked).map((item) => item.id));
  const result = new Set(ids);
  const queue = [...ids];
  while (queue.length > 0) {
    const id = queue.shift()!;
    for (const childId of childrenById.get(id) ?? []) {
      if (result.has(childId) || lockedIds.has(childId)) continue;
      result.add(childId);
      queue.push(childId);
    }
  }
  return [...result];
}

export function commitWidgetGeometry(
  updates: readonly WidgetGeometryUpdate[],
  historySnapshot?: Project,
): void {
  if (updates.length === 0) return;
  // Moves and resizes land on whole pixels, so the inspector never shows X = 134.24 (B78).
  const updateById = new Map(updates.map((update) => [update.id, roundGeometry(update)]));
  const current = useStore.getState();
  const screenId = current.getActiveScreenId();
  const activeScreen = current.project.screens.find((screen) => screen.id === screenId);
  const activeBreakpointId = current.activeBreakpointId;
  const overrideBreakpointId =
    activeBreakpointId &&
    activeScreen &&
    getScreenBreakpoints(activeScreen).some((breakpoint) => breakpoint.id === activeBreakpointId)
      ? activeBreakpointId
      : null;
  const effectiveWidgets = activeScreen
    ? getEffectiveScreenWidgets(activeScreen, overrideBreakpointId, current.activeRepeaterEdit)
    : [];
  const project: Project = {
    ...current.project,
    updatedAt: new Date().toISOString(),
    screens: current.project.screens.map((screen) => {
      if (screen.id !== screenId) return screen;
      const effectiveById = new Map(effectiveWidgets.map((widget) => [widget.id, widget]));
      const nextWidgets = mapWidgetsDeep(screen.widgets, (widget) => {
        const update = updateById.get(widget.id);
        const previous = effectiveById.get(widget.id);
        if (!update || !previous) return widget;
        const { id, ...geometry } = update;
        const storedGeometry = current.activeRepeaterEdit &&
          previous?.groupId === current.activeRepeaterEdit
          ? {
              ...geometry,
              x: geometry.x === undefined ? undefined : geometry.x - (effectiveById.get(current.activeRepeaterEdit)?.x ?? 0),
              y: geometry.y === undefined ? undefined : geometry.y - (effectiveById.get(current.activeRepeaterEdit)?.y ?? 0),
            }
          : geometry;
        if (
          (geometry.x === undefined || geometry.x === previous.x) &&
          (geometry.y === undefined || geometry.y === previous.y) &&
          (geometry.width === undefined || geometry.width === previous.width) &&
          (geometry.height === undefined || geometry.height === previous.height) &&
          (geometry.rotation === undefined || geometry.rotation === previous.rotation)
        ) return widget;
        return overrideBreakpointId
          ? updateWidgetOverride(widget, overrideBreakpointId, storedGeometry)
          : { ...widget, ...storedGeometry };
      });
      const updatedEffectiveWidgets = syncWidgetGroupIdsToContainment(
        getEffectiveScreenWidgets({ ...screen, widgets: nextWidgets }, overrideBreakpointId),
      );
      const groupIdById = new Map(updatedEffectiveWidgets.map((widget) => [widget.id, widget.groupId]));
      return {
        ...screen,
        breakpoints: overrideBreakpointId
          ? screen.breakpoints ?? [...getScreenBreakpoints(screen)]
          : screen.breakpoints,
        widgets: mapWidgetsDeep(nextWidgets, (widget) => {
          if (!groupIdById.has(widget.id)) return widget;
          const groupId = groupIdById.get(widget.id);
          return widget.groupId === groupId ? widget : { ...widget, groupId };
        }),
      };
    }),
  };
  if (project.screens.some((screen, index) =>
    screen.widgets.some((widget, widgetIndex) =>
      widget !== current.project.screens[index]?.widgets[widgetIndex],
    ),
  )) {
    if (historySnapshot) useStore.setState({ project, isDirty: true });
    else current.setProject(project);
  } else if (
    historySnapshot &&
    current.past.at(-1) === historySnapshot
  ) {
    useStore.setState({ past: current.past.slice(0, -1) });
  }
}

/** Canvas shortcuts must not act on the canvas hidden behind a modal dialog. */
export function isModalDialogOpen(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null;
}

export function isEditingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.isContentEditable ||
      target.closest("input, textarea, select, [contenteditable='true']"),
  );
}

export function getEditableWidgetText(widget: Widget): EditableWidgetText | null {
  if (widget.type === "card") {
    const title = widget.props.title;
    return { key: "title", value: typeof title === "string" ? title : "Product card" };
  }
  if (DOUBLE_CLICK_TITLE_STRIP_TYPES.has(widget.type)) {
    const label = widget.props.label;
    return {
      key: "label",
      value: typeof label === "string" ? label : getShapeDefinition(widget.type)?.label ?? "",
    };
  }
  const keys = widget.type === "list"
    ? ["items"]
    : ["text", "heading", "paragraph", "link", "label"].includes(widget.type)
      ? ["text"]
      : widget.type === "input"
        ? [widget.props.value ? "value" : "placeholder"]
        : ["button", "checkbox", "radio", "toggle"].includes(widget.type) ||
            DOUBLE_CLICK_LABEL_TYPES.has(widget.type)
          ? ["label"]
          : widget.type === "search" || widget.type === "search-bar"
            ? ["placeholder"]
            : [];
  const key = keys[0] as EditableWidgetText["key"] | undefined;
  if (!key) return null;
  if (key === "items") {
    return { key, value: normalizeListItems(widget.props.items).join("\n") };
  }
  const value = widget.props[key];
  return { key, value: typeof value === "string" ? value : "" };
}

/** A single printable key (not Space, which pans the canvas) that should start typing. */
export function isTypingKey(event: KeyboardEvent): boolean {
  return event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.metaKey && !event.altKey;
}

export function updateWidgetProps(
  widgetId: string,
  patch: Record<string, unknown>,
): void {
  const current = useStore.getState();
  const screenId = current.getActiveScreenId();
  const screen = current.project.screens.find((item) => item.id === screenId);
  const breakpointId = current.activeBreakpointId;
  const overrideBreakpointId =
    screen &&
    breakpointId &&
    getScreenBreakpoints(screen).some((breakpoint) => breakpoint.id === breakpointId);
  const resolvedOverrideBreakpointId = overrideBreakpointId ? breakpointId : null;
  const project: Project = {
    ...current.project,
    updatedAt: new Date().toISOString(),
    screens: current.project.screens.map((screen) =>
      screen.id !== screenId
        ? screen
        : {
            ...screen,
            breakpoints: resolvedOverrideBreakpointId
              ? screen.breakpoints ?? [...getScreenBreakpoints(screen)]
              : screen.breakpoints,
            widgets: screen.widgets.map((widget) => {
              if (widget.id !== widgetId) return widget;
              const props: Record<string, unknown> = {
                ...widget.props,
                ...patch,
                ...(patch.items !== undefined
                  ? { items: normalizeListItems(patch.items) }
                  : {}),
              };
              const text = widget.type === "list"
                ? normalizeListItems(props.items).join("\n")
                : typeof props.text === "string" ? props.text : "";
              const measured = props.autoSize === true
                ? measureTextBounds(
                    text,
                    typeof props.fontFamily === "string" ? props.fontFamily : "Arial",
                    typeof props.fontSize === "number" ? props.fontSize : DEFAULT_TEXT_FONT_SIZE,
                    typeof props.fontWeight === "string" ? props.fontWeight : "normal",
                    typeof props.lineHeight === "number" ? props.lineHeight : DEFAULT_TEXT_LINE_HEIGHT,
                  )
                : null;
              const widgetPatch = {
                props,
                ...(measured ? { width: measured.width, height: measured.height } : {}),
              };
              return resolvedOverrideBreakpointId
                ? updateWidgetOverride(widget, resolvedOverrideBreakpointId, widgetPatch)
                : { ...widget, ...widgetPatch };
            }),
          },
    ),
  };
  current.setProject(project);
}
