/** Reading the layer tree: icons, finding a layer and checking that a move would not make a loop. */
import { DEFAULT_DEVICE_PRESET, findDevicePreset } from "../../devices/catalog";
import { type DeviceCategory, type ScreenDevice } from "../../devices/types";
import { type Widget } from "../../project/schema";
import { getLayerAccentColor } from "../layerGrouping";
import { type LayerTreeNode } from "../layerTree";

export function screenIconCategory(device: ScreenDevice | undefined): DeviceCategory {
  if (!device) return DEFAULT_DEVICE_PRESET.category;
  const preset = findDevicePreset(device.presetId);
  if (preset) return preset.category;
  if (device.height > device.width * 1.2) {
    return device.width >= 600 ? "tablet" : "phone";
  }
  return "desktop";
}

export function categoryAccent(widget: Widget): string {
  return getLayerAccentColor(widget);
}

export function wouldCreateLayerCycle(
  widgets: readonly Widget[],
  draggedIds: readonly string[],
  targetId: string,
): boolean {
  const dragged = new Set(draggedIds);
  if (dragged.has(targetId)) return true;
  const widgetsById = new Map(widgets.map((widget) => [widget.id, widget]));
  const visited = new Set<string>();
  let ancestorId = widgetsById.get(targetId)?.groupId;
  while (ancestorId && !visited.has(ancestorId)) {
    if (dragged.has(ancestorId)) return true;
    visited.add(ancestorId);
    ancestorId = widgetsById.get(ancestorId)?.groupId;
  }
  return false;
}

export function findLayerTreeNode(
  nodes: readonly LayerTreeNode[],
  widgetId: string,
): LayerTreeNode | undefined {
  for (const node of nodes) {
    if (node.widget?.id === widgetId) return node;
    const nested = findLayerTreeNode(node.children, widgetId);
    if (nested) return nested;
  }
  return undefined;
}

export function layerNodeDomId(node: LayerTreeNode): string {
  if (node.widget) return `layer-row-${node.widget.id}`;
  if (node.kind === "state") return `layer-state-${node.id}`;
  return `layer-group-${node.groupId ?? node.id}`;
}
