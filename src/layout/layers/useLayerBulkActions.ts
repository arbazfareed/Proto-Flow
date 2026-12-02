/** Actions on many layers at once and reordering categories. */
import { getShapeToolDefinition } from "../../canvas/shapeTools";
import { type Widget } from "../../project/schema";
import { useStore } from "../../store";
import { buildLayerGroups, LAYER_CATEGORIES } from "../layerGrouping";
import { reorderLayerGroupIds } from "../layerTreePreferences";
import { editProject } from "./screenActions";
import { type DragEvent } from "react";
import type { LayerCollapseContext } from "./useLayerCollapse";

export type LayerBulkActionsContext = LayerCollapseContext & ReturnType<typeof useLayerBulkActions>;

export function useLayerBulkActions(ctx: LayerCollapseContext) {
  const { activeScreen, layerGroups, layerMode, updateLayerPreferences, draggedCategoryId, draggedLayerIds, setCategoryDropIndicator, layerTreeRef, categoryDropIndicator, activeScreenId, setDraggedLayerIds, setDraggedCategoryId } = ctx;
    const setWidgetsProperty = (widgets: Widget[], patch: Partial<Widget>) => {
      if (!activeScreen || widgets.length === 0) return;
      const ids = new Set(widgets.map((widget) => widget.id));
      editProject((current) => ({
        ...current,
        screens: current.screens.map((screen) =>
          screen.id !== activeScreen.id
            ? screen
            : {
                ...screen,
                widgets: screen.widgets.map((widget) =>
                  ids.has(widget.id) ? { ...widget, ...patch } : widget,
                ),
              },
        ),
      }));
      if (patch.visible === false || patch.locked === true) {
        const current = useStore.getState();
        current.select(current.selectedIds.filter((id) => !ids.has(id)));
      }
    };
    const setAllVisibility = () => {
      const widgets = activeScreen?.widgets ?? [];
      setWidgetsProperty(widgets, { visible: widgets.some((widget) => !widget.visible) });
    };
    const setAllLockState = () => {
      const widgets = activeScreen?.widgets ?? [];
      setWidgetsProperty(widgets, { locked: !widgets.every((widget) => widget.locked) });
    };
    const reorderCategoryGroups = (
      draggedId: string,
      targetId: string,
      edge: "before" | "after",
    ) => {
      const visibleIds = layerGroups.map((group) => group.id);
      const defaultOrder = layerMode === "category"
        ? [...LAYER_CATEGORIES]
        : buildLayerGroups(
            activeScreen?.widgets ?? [],
            layerMode,
            [],
            (type) => getShapeToolDefinition(type)?.label ?? type,
          ).map((group) => group.id);
      updateLayerPreferences((current) => ({
        ...current,
        groupOrder: {
          ...current.groupOrder,
          [layerMode]: reorderLayerGroupIds(
            current.groupOrder[layerMode] ?? defaultOrder,
            visibleIds,
            draggedId,
            targetId,
            edge,
          ),
        },
      }));
    };
    const categoryDragOver = (event: DragEvent<HTMLDivElement>, groupId: string) => {
      const isCategoryReorder = draggedCategoryId !== null && draggedCategoryId !== groupId;
      const isWidgetMove = draggedCategoryId === null &&
        draggedLayerIds.length > 0 &&
        layerMode === "category";
      if (!isCategoryReorder && !isWidgetMove) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      const bounds = event.currentTarget.getBoundingClientRect();
      const edge = event.clientY < bounds.top + bounds.height / 2 ? "before" : "after";
      setCategoryDropIndicator({ id: groupId, edge });
      const tree = layerTreeRef.current;
      if (tree) {
        const treeBounds = tree.getBoundingClientRect();
        const topDistance = event.clientY - treeBounds.top;
        const bottomDistance = treeBounds.bottom - event.clientY;
        if (topDistance < 28) tree.scrollTop -= Math.max(1, Math.ceil((28 - topDistance) / 28 * 6));
        else if (bottomDistance < 28) tree.scrollTop += Math.max(1, Math.ceil((28 - bottomDistance) / 28 * 6));
      }
    };
    const categoryDrop = (event: DragEvent<HTMLDivElement>, groupId: string) => {
      event.preventDefault();
      event.stopPropagation();
      const edge = categoryDropIndicator?.id === groupId ? categoryDropIndicator.edge : "before";
      if (draggedCategoryId) {
        reorderCategoryGroups(draggedCategoryId, groupId, edge);
      } else if (layerMode === "category" && draggedLayerIds.length > 0) {
        const category = LAYER_CATEGORIES.find((categoryId) => categoryId === groupId);
        if (!category) return;
        const ids = new Set(draggedLayerIds);
        editProject((current) => ({
          ...current,
          screens: current.screens.map((screen) =>
            screen.id !== activeScreenId
              ? screen
              : {
                  ...screen,
                  widgets: screen.widgets.map((widget) =>
                    ids.has(widget.id)
                      ? { ...widget, layerCategory: category }
                      : widget,
                  ),
                },
          ),
        }));
      }
      setDraggedLayerIds([]);
      setDraggedCategoryId(null);
      setCategoryDropIndicator(null);
    };
  return { setWidgetsProperty, setAllVisibility, setAllLockState, categoryDragOver, categoryDrop };
}
