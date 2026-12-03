/** Types and constants shared by the canvas stage files. */
import { type Widget } from "../../project/schema";
import { type ShapeTool } from "../shapes";
import { type CanvasPoint } from "../snapping";

export interface CanvasSize {
  width: number;
  height: number;
}

export interface CanvasStageProps {
  onSaveAs: () => void;
  onOpen: () => void;
  onOpenPalette: () => void;
  onNotify: (message: string, isError?: boolean) => void;
  activeTool: ShapeTool | null;
  onToolChange: (tool: ShapeTool | null) => void;
}

export interface PendingView {
  zoom: number;
  pan: { x: number; y: number };
}

export interface ShapeDraft {
  tool: ShapeTool;
  start: CanvasPoint;
  current: CanvasPoint;
  altKey: boolean;
  preview: Widget;
}

export interface SelectionDraft {
  start: CanvasPoint;
  current: CanvasPoint;
  /** Widgets that stay selected while the box is dragged with Shift held (B28). */
  keep: string[];
}

/** Smallest click area, in screen pixels, for thin widgets. */
export const THIN_HIT_TARGET = 10;

export type WidgetGeometryUpdate = Partial<
  Pick<Widget, "x" | "y" | "width" | "height" | "rotation">
> & { id: string };

export interface CanvasDropFeedback {
  x: number;
  y: number;
  targetId: string | null;
  targetType?: string;
  itemCount: number;
  label: string;
  elementTool?: ShapeTool;
}

export type EditableWidgetText = {
  key: "text" | "label" | "placeholder" | "value" | "items" | "title";
  value: string;
};

/**
 * Widgets whose visible words are their label, edited in place by double-clicking (B72). Item
 * widgets keep their "A | B | C" form while editing.
 */
export const DOUBLE_CLICK_LABEL_TYPES = new Set([
  "app-bar", "bottom-nav", "segmented-control", "chip", "badge", "tag", "fab",
  "navbar", "tabs", "breadcrumb", "step-indicator", "alert", "toast", "notification",
  "tooltip", "banner", "empty-state", "metric-card", "feature-card", "pricing-card",
]);

// B4: panels drawn with a title strip (Modal, Drawer, Sidebar, Menu, Footer, Form…) edit that
// title on double-click; Card edits its title.
export const DOUBLE_CLICK_TITLE_STRIP_TYPES = new Set([
  "modal", "overlay", "drawer", "panel", "sidebar", "menu", "dropdown-menu", "footer", "form",
  "accordion", "carousel", "tabs-container",
]);

/** Shown on a repeater that is outlined because a widget over it does not fit completely (B17). */
export const REPEATER_BLOCKED_LABEL = "Must fit completely inside to join this repeater";

export const TEXT_FIRST_WIDGET_TYPES = new Set(["text", "heading", "paragraph", "link", "label"]);
