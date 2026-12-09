/** What the Layers panel remembers between visits: collapsed groups and the screen list setting. */
import { createDefaultLayerTreePreferences, type LayerTreePreferences, parseLayerTreePreferences, serializeLayerTreePreferences } from "../layerTreePreferences";
import { SHOW_ALL_SCREENS_KEY } from "./layerTypes";

export function collapsedStorageKey(projectId: string): string {
  return `protoflow:collapsed-layer-groups:${projectId}`;
}

export function preferencesStorageKey(projectId: string): string {
  return `protoflow:layer-tree-view:${projectId}`;
}

export function screenCollapseKey(screenId: string): string {
  return `screen:${screenId}`;
}

export function readLayerTreePreferences(projectId: string): LayerTreePreferences {
  try {
    return parseLayerTreePreferences(localStorage.getItem(preferencesStorageKey(projectId)));
  } catch (error) {
    console.error("Could not read the saved layer-tree view preferences.", error);
    return createDefaultLayerTreePreferences();
  }
}

export function persistLayerTreePreferences(projectId: string, preferences: LayerTreePreferences): void {
  try {
    localStorage.setItem(preferencesStorageKey(projectId), serializeLayerTreePreferences(preferences));
  } catch (error) {
    console.error("Could not save the layer-tree view preferences.", error);
  }
}

export function readCollapsedGroups(projectId: string): Record<string, string[]> {
  try {
    const stored = localStorage.getItem(collapsedStorageKey(projectId));
    if (!stored) return {};
    const parsed: unknown = JSON.parse(stored);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string[]] =>
          Array.isArray(entry[1]) && entry[1].every((id) => typeof id === "string"),
      ),
    );
  } catch (error) {
    console.error("Could not read the saved layer-tree collapse state.", error);
    return {};
  }
}

/** The screens list shows every screen (with thumbnails) unless the user chose "Current". */
export function readShowAllScreens(): boolean {
  try {
    return window.localStorage.getItem(SHOW_ALL_SCREENS_KEY) !== "false";
  } catch {
    return true;
  }
}

export function writeShowAllScreens(value: boolean) {
  try {
    window.localStorage.setItem(SHOW_ALL_SCREENS_KEY, String(value));
  } catch {
    // Storage can be unavailable; the choice then lasts for this session only.
  }
}
