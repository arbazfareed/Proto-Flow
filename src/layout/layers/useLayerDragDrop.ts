/** Dragging screens and layers to reorder or regroup them. */
import { reorderWidgetSet } from "../../project/layerDrag";
import { reorderScreens } from "../../project/layers";
import { wouldCreateLayerCycle } from "./layerTreeHelpers";
import { editProject } from "./screenActions";
import { type DragEvent } from "react";
import type { LayerNavigationContext } from "./useLayerNavigation";

export type LayerDragDropContext = LayerNavigationContext & ReturnType<typeof useLayerDragDrop>;

export function useLayerDragDrop(ctx: LayerNavigationContext) {
  const { draggedScreenId, setDraggedScreenId, autoExpandTimerRef, autoExpandTargetRef, draggedLayerIds, setDropIndicator, layerTreeRef, collapsedGroups, toggleGroup, activeScreen, setDraggedLayerIds, dropIndicator } = ctx;
    const updateScreenOrder = (draggedId: string, targetId: string, edge: "before" | "after") => {
      editProject((current) => ({
        ...current,
        screens: reorderScreens(current.screens, draggedId, targetId, edge),
      }));
    };
    const screenDragOver = (event: DragEvent<HTMLDivElement>, screenId: string) => {
      if (!draggedScreenId || draggedScreenId === screenId) return;
      event.preventDefault();
      const bounds = event.currentTarget.getBoundingClientRect();
      const edge = event.clientY < bounds.top + bounds.height / 2 ? "before" : "after";
      event.currentTarget.dataset.dropEdge = edge;
    };
    const screenDrop = (event: DragEvent<HTMLDivElement>, screenId: string) => {
      event.preventDefault();
      const edge = event.currentTarget.dataset.dropEdge === "after" ? "after" : "before";
      if (draggedScreenId) updateScreenOrder(draggedScreenId, screenId, edge);
      setDraggedScreenId(null);
      delete event.currentTarget.dataset.dropEdge;
    };
    const clearAutoExpandTimer = () => {
      if (autoExpandTimerRef.current !== null) {
        window.clearTimeout(autoExpandTimerRef.current);
        autoExpandTimerRef.current = null;
      }
      autoExpandTargetRef.current = null;
    };
    const layerDragOver = (
      event: DragEvent<HTMLElement>,
      targetId: string,
      canContain = false,
      collapseKey = canContain ? `container:${targetId}` : null,
    ) => {
      if (draggedLayerIds.length === 0 || draggedLayerIds.includes(targetId)) return;
      event.preventDefault();
      const bounds = event.currentTarget.getBoundingClientRect();
      const offset = event.clientY - bounds.top;
      const edge = canContain && offset > bounds.height * 0.2 && offset < bounds.height * 0.8
        ? "inside"
        : offset < bounds.height / 2 ? "before" : "after";
      setDropIndicator({ id: targetId, edge });
      const tree = layerTreeRef.current;
      if (tree) {
        const treeBounds = tree.getBoundingClientRect();
        const topDistance = event.clientY - treeBounds.top;
        const bottomDistance = treeBounds.bottom - event.clientY;
        if (topDistance < 28) tree.scrollTop -= Math.max(1, Math.ceil((28 - topDistance) / 28 * 6));
        else if (bottomDistance < 28) tree.scrollTop += Math.max(1, Math.ceil((28 - bottomDistance) / 28 * 6));
      }
      if (edge === "inside" && canContain && collapseKey) {
        if (collapsedGroups.includes(collapseKey) && autoExpandTargetRef.current !== targetId) {
          if (autoExpandTimerRef.current !== null) window.clearTimeout(autoExpandTimerRef.current);
          autoExpandTargetRef.current = targetId;
          autoExpandTimerRef.current = window.setTimeout(() => {
            toggleGroup(targetId, collapseKey);
            autoExpandTimerRef.current = null;
            autoExpandTargetRef.current = null;
          }, 500);
        } else if (!collapsedGroups.includes(collapseKey) && autoExpandTargetRef.current !== targetId) {
          clearAutoExpandTimer();
        }
      } else if (autoExpandTimerRef.current !== null) {
        window.clearTimeout(autoExpandTimerRef.current);
        autoExpandTimerRef.current = null;
        autoExpandTargetRef.current = null;
      }
    };
    const layerDrop = (event: DragEvent<HTMLElement>, targetId: string, groupId?: string) => {
      event.preventDefault();
      event.stopPropagation();
      if (!activeScreen || draggedLayerIds.length === 0) {
        clearAutoExpandTimer();
        return;
      }
      clearAutoExpandTimer();
      if (draggedLayerIds.includes(targetId)) {
        setDraggedLayerIds([]);
        setDropIndicator(null);
        return;
      }
      if (groupId) {
        if (wouldCreateLayerCycle(activeScreen.widgets, draggedLayerIds, groupId)) {
          setDraggedLayerIds([]);
          setDropIndicator(null);
          return;
        }
        if (draggedLayerIds.every((id) =>
          activeScreen.widgets.find((widget) => widget.id === id)?.groupId === groupId,
        )) {
          setDraggedLayerIds([]);
          setDropIndicator(null);
          return;
        }
        editProject((current) => ({
          ...current,
          screens: current.screens.map((screen) =>
            screen.id !== activeScreen.id
              ? screen
              : {
                  ...screen,
                  widgets: screen.widgets.map((widget) =>
                    draggedLayerIds.includes(widget.id) ? { ...widget, groupId } : widget,
                  ),
                },
          ),
        }));
      } else if (dropIndicator?.id === targetId && dropIndicator.edge !== "inside") {
        editProject((current) => ({
          ...current,
          screens: current.screens.map((screen) =>
            screen.id !== activeScreen.id
              ? screen
              : (() => {
                  const target = screen.widgets.find((widget) => widget.id === targetId);
                  const reordered = reorderWidgetSet(
                    screen.widgets,
                    draggedLayerIds,
                    targetId,
                    dropIndicator.edge === "after" ? "after" : "before",
                  );
                  return {
                    ...screen,
                    widgets: reordered.map((widget) =>
                      draggedLayerIds.includes(widget.id)
                        ? { ...widget, groupId: target?.groupId }
                        : widget,
                    ),
                  };
                })(),
          ),
        }));
      }
      setDraggedLayerIds([]);
      setDropIndicator(null);
    };
  return { screenDragOver, screenDrop, clearAutoExpandTimer, layerDragOver, layerDrop };
}
