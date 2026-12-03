/** Small helpers shared by the editor shell components. */
import { DEFAULT_DEVICE_PRESET } from "../../devices/catalog";
import { collectWidgetsDeep, mapWidgetsDeep } from "../../project/dynamicPanels";
import { getScreenBreakpoints, resolveActiveBreakpoint, resolveWidgetsForBreakpoint, updateWidgetOverride } from "../../project/responsive";
import { Screen, Widget, WidgetStyle } from "../../project/schema";

export function getEditorBreakpointId(screen: Screen, breakpointId: string | null): string | null {
  return breakpointId &&
      getScreenBreakpoints(screen).some((breakpoint) => breakpoint.id === breakpointId)
    ? breakpointId
    : null;
}

export function getInspectorWidgets(screen: Screen, breakpointId: string | null): Widget[] {
  const widgets = collectWidgetsDeep(screen.widgets);
  const breakpoint = resolveActiveBreakpoint(screen, breakpointId);
  return resolveWidgetsForBreakpoint(
    widgets,
    breakpoint,
    screen.device?.width ?? DEFAULT_DEVICE_PRESET.viewport.width,
    screen.device?.height ?? DEFAULT_DEVICE_PRESET.viewport.height,
    screen.compactLayout,
  );
}

export function updateWidgetAtBreakpoint(
  widget: Widget,
  breakpointId: string | null,
  update: Partial<
    Pick<Widget, "x" | "y" | "width" | "height" | "rotation" | "opacity" | "visible">
  > & {
    style?: Partial<WidgetStyle>;
    props?: Record<string, unknown>;
  },
): Widget {
  if (breakpointId) return updateWidgetOverride(widget, breakpointId, update);
  return {
    ...widget,
    ...update,
    style: update.style ? { ...widget.style, ...update.style } : widget.style,
    props: update.props ? { ...widget.props, ...update.props } : widget.props,
  };
}

export function updateScreenWidgetsAtBreakpoint(
  screen: Screen,
  breakpointId: string | null,
  updates: ReadonlyMap<string, Parameters<typeof updateWidgetAtBreakpoint>[2]>,
): Screen {
  return {
    ...screen,
    breakpoints: breakpointId
      ? screen.breakpoints ?? [...getScreenBreakpoints(screen)]
      : screen.breakpoints,
    widgets: mapWidgetsDeep(screen.widgets, (widget) => {
      const update = updates.get(widget.id);
      return update ? updateWidgetAtBreakpoint(widget, breakpointId, update) : widget;
    }),
  };
}

export function formatWalletSyncAge(timestamp: number): string {
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} hr${hours === 1 ? "" : "s"} ago`;
}

export function formatRefillCountdown(nextClaimAt: string | null, now: number): string {
  if (!nextClaimAt) return "Daily refill available";
  const millisecondsLeft = Date.parse(nextClaimAt) - now;
  if (millisecondsLeft <= 0) return "Daily refill available";
  const minutes = Math.ceil(millisecondsLeft / 60_000);
  if (minutes < 60) return `Next refill in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes === 0
    ? `Next refill in ${hours} hr`
    : `Next refill in ${hours} hr ${remainingMinutes} min`;
}

/** Widgets whose visible words are props.text. */
export const TEXT_CONTENT_TYPES = new Set(["text", "heading", "paragraph", "label", "link", "code"]);

/** Widgets that show several labels from one "A | B | C" list. */
export const ITEM_LIST_TYPES = new Set(["bottom-nav", "segmented-control", "tabs", "breadcrumb", "avatar-group", "step-indicator"]);
