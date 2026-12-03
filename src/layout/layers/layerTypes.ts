/** Types and sizes shared by the Layers panel files. */
import { type LayerGroup } from "../layerGrouping";
import { type FlattenedLayerTreeEntry } from "../layerTree";

export type MenuState =
  | { kind: "screen" | "layer" | "group"; id: string; x: number; y: number }
  | null;

export type DropIndicator = { id: string; edge: "before" | "after" } | null;

export type LayerDropIndicator = { id: string; edge: "before" | "after" | "inside" } | null;

export type LayerTreeEntry =
  | { kind: "category"; group: LayerGroup; collapsed: boolean; visibleCount: number }
  | ({ kind: "node" } & FlattenedLayerTreeEntry);

export const LAYER_ROW_HEIGHT = 30;

export const SCREEN_TREE_ROW_HEIGHT = 34;

export const SCREEN_ROW_HEIGHT = 152;

export const SHOW_ALL_SCREENS_KEY = "protoflow.screens.showAll";

export type ScreenLayerSidebarProps = { tutorialProjectId: string | null };
