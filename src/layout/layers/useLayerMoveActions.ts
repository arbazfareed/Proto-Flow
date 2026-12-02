/** Moving the selected layers into a group, a category or the canvas centre. */
import { DEFAULT_DEVICE_PRESET } from "../../devices/catalog";
import { getLayerCategory, type LayerCategoryId } from "../layerGrouping";
import { buildLayerHierarchy, getLayerTreeMaxDepth } from "../layerTree";
import { widgetLabel } from "../widgetLabel";
import { findLayerTreeNode } from "./layerTreeHelpers";
import { editProject } from "./screenActions";
import type { LayerRowsContext } from "./useLayerRows";

export type LayerMoveActionsContext = LayerRowsContext & ReturnType<typeof useLayerMoveActions>;

export function useLayerMoveActions(ctx: LayerRowsContext) {
  const { categoryMenu, layerGroups, menu, hierarchyWidgets, activeScreen, selectedIds, setMovePickerOpen } = ctx;
    const selectedGroup = categoryMenu
      ? layerGroups.find((group) => group.id === categoryMenu.id)
      : undefined;
    const menuLayerWidget = menu?.kind === "layer"
      ? hierarchyWidgets.find((widget) => widget.id === menu.id)
      : undefined;
    const menuLayerNode = menuLayerWidget
      ? findLayerTreeNode(
          buildLayerHierarchy(hierarchyWidgets, widgetLabel),
          menuLayerWidget.id,
        )
      : undefined;
    const menuLayerMaxDepth = menuLayerNode ? getLayerTreeMaxDepth(menuLayerNode) : 0;
    const selectedGroupAllVisible = selectedGroup?.widgets.some((widget) => widget.visible) ?? false;
    const semanticGroups = [...new Set(
      activeScreen?.widgets.map((widget) => widget.groupId).filter((id): id is string => Boolean(id)) ?? [],
    )];
    const moveSelectedIntoGroup = (groupId: string | undefined) => {
      if (!activeScreen || selectedIds.length === 0) return;
      const selected = new Set(selectedIds);
      editProject((current) => ({
        ...current,
        screens: current.screens.map((screen) =>
          screen.id !== activeScreen.id
            ? screen
            : {
                ...screen,
                widgets: screen.widgets.map((widget) =>
                  selected.has(widget.id) ? { ...widget, groupId } : widget,
                ),
              },
        ),
      }));
      setMovePickerOpen(false);
    };
    const moveSelectedToCategory = (category: LayerCategoryId) => {
      if (!activeScreen || selectedIds.length === 0) return;
      const selected = new Set(selectedIds);
      editProject((current) => ({
        ...current,
        screens: current.screens.map((screen) =>
          screen.id !== activeScreen.id
            ? screen
            : {
                ...screen,
                widgets: screen.widgets.map((widget) =>
                  selected.has(widget.id)
                    ? {
                        ...widget,
                        layerCategory: getLayerCategory(widget.type) === category
                          ? undefined
                          : category,
                      }
                    : widget,
                ),
              },
        ),
      }));
      setMovePickerOpen(false);
    };
    const moveSelectedToCanvasCenter = () => {
      if (!activeScreen || selectedIds.length === 0) return;
      const selected = activeScreen.widgets.filter((widget) => selectedIds.includes(widget.id));
      if (selected.length === 0) return;
      const left = Math.min(...selected.map((widget) => widget.x));
      const top = Math.min(...selected.map((widget) => widget.y));
      const right = Math.max(...selected.map((widget) => widget.x + widget.width));
      const bottom = Math.max(...selected.map((widget) => widget.y + widget.height));
      const targetX = ((activeScreen.device?.width ?? DEFAULT_DEVICE_PRESET.viewport.width) - (right - left)) / 2;
      const targetY = ((activeScreen.device?.height ?? DEFAULT_DEVICE_PRESET.viewport.height) - (bottom - top)) / 2;
      const dx = targetX - left;
      const dy = targetY - top;
      const ids = new Set(selectedIds);
      editProject((current) => ({
        ...current,
        screens: current.screens.map((screen) =>
          screen.id !== activeScreen.id
            ? screen
            : {
                ...screen,
                widgets: screen.widgets.map((widget) =>
                  ids.has(widget.id)
                    ? { ...widget, x: widget.x + dx, y: widget.y + dy }
                    : widget,
                ),
              },
        ),
      }));
      setMovePickerOpen(false);
    };
  return { selectedGroup, menuLayerWidget, menuLayerNode, menuLayerMaxDepth, selectedGroupAllVisible, semanticGroups, moveSelectedIntoGroup, moveSelectedToCategory, moveSelectedToCanvasCenter };
}
