/** Keeping the Layers panel in step: preferences, scrolling to the selection, renaming and recent changes. */
import { LAYER_DRAG_MIME, setActiveLayerDragPayload } from "../../project/layerDrag";
import { readCollapsedGroups, readLayerTreePreferences } from "./layerPreferences";
import { editProject } from "./screenActions";
import { useEffect } from "react";
import type { LayersStateContext } from "./useLayersState";

export function useLayersEffects(ctx: LayersStateContext) {
  const { screenListRef, setScreenViewportHeight, showAllScreens, previousWidgetIdsRef, activeScreen, activeScreenId, setRecentWidgetIds, recentWidgetTimersRef, autoExpandTimerRef, collapseAnimationsRef, setLayerScrollTop, layerTreeRef, setLayerViewportHeight, setCollapsedByScreen, project, setLayerPreferences, setCategorySearch, menu, setMenu, categoryMenu, setCategoryMenu, selectedIds, setMovePickerOpen, movePickerOpen, draggedLayerIds, setDraggedLayerIds, setDraggedCategoryId, setDropIndicator, setCategoryDropIndicator, setDraggingOutsideTree, autoExpandTargetRef } = ctx;
    useEffect(() => {
      const list = screenListRef.current;
      if (!list) return;
      const updateHeight = () => setScreenViewportHeight(list.clientHeight || 240);
      updateHeight();
      const observer = new ResizeObserver(updateHeight);
      observer.observe(list);
      return () => observer.disconnect();
    }, [showAllScreens]);
    useEffect(() => {
      const previous = previousWidgetIdsRef.current;
      const ids = new Set(activeScreen?.widgets.map((widget) => widget.id) ?? []);
      if (previous?.screenId === activeScreenId) {
        const added = [...ids].filter((id) => !previous.ids.has(id));
        if (added.length > 0) {
          setRecentWidgetIds((current) => new Set([...current, ...added]));
          for (const id of added) {
            const previousTimer = recentWidgetTimersRef.current.get(id);
            if (previousTimer !== undefined) window.clearTimeout(previousTimer);
            recentWidgetTimersRef.current.set(id, window.setTimeout(() => {
              setRecentWidgetIds((current) => {
                const next = new Set(current);
                next.delete(id);
                return next;
              });
              recentWidgetTimersRef.current.delete(id);
            }, 200));
          }
        }
      }
      previousWidgetIdsRef.current = { screenId: activeScreenId, ids };
    }, [activeScreen, activeScreenId]);
    useEffect(() => () => {
      for (const timer of recentWidgetTimersRef.current.values()) window.clearTimeout(timer);
      if (autoExpandTimerRef.current !== null) window.clearTimeout(autoExpandTimerRef.current);
      for (const { timer, animations } of collapseAnimationsRef.current.values()) {
        window.clearTimeout(timer);
        animations.forEach((animation) => animation.cancel());
      }
      collapseAnimationsRef.current.clear();
    }, []);
    useEffect(() => {
      setLayerScrollTop(0);
      if (layerTreeRef.current) layerTreeRef.current.scrollTop = 0;
    }, [activeScreenId]);
    useEffect(() => {
      const layerList = layerTreeRef.current;
      if (!layerList) return;
      const updateViewportHeight = () => setLayerViewportHeight(layerList.clientHeight);
      updateViewportHeight();
      const observer = new ResizeObserver(updateViewportHeight);
      observer.observe(layerList);
      return () => observer.disconnect();
    }, [activeScreenId, Boolean(activeScreen?.widgets.length)]);
    useEffect(() => {
      setCollapsedByScreen(readCollapsedGroups(project.id));
      setLayerPreferences(readLayerTreePreferences(project.id));
      setCategorySearch("");
    }, [project.id]);
    useEffect(() => {
      if (!menu) return;
      const closeMenu = (event: PointerEvent) => {
        if (!(event.target instanceof Element) || !event.target.closest(".tree-context-menu")) {
          setMenu(null);
        }
      };
      const closeOnEscape = (event: globalThis.KeyboardEvent) => {
        if (event.key === "Escape") setMenu(null);
      };
      window.addEventListener("pointerdown", closeMenu);
      window.addEventListener("keydown", closeOnEscape);
      return () => {
        window.removeEventListener("pointerdown", closeMenu);
        window.removeEventListener("keydown", closeOnEscape);
      };
    }, [menu]);
    useEffect(() => {
      if (!categoryMenu) return;
      const closeMenu = (event: PointerEvent) => {
        if (!(event.target instanceof Element) || !event.target.closest(".tree-context-menu")) {
          setCategoryMenu(null);
        }
      };
      const closeOnEscape = (event: globalThis.KeyboardEvent) => {
        if (event.key === "Escape") setCategoryMenu(null);
      };
      window.addEventListener("pointerdown", closeMenu);
      window.addEventListener("keydown", closeOnEscape);
      return () => {
        window.removeEventListener("pointerdown", closeMenu);
        window.removeEventListener("keydown", closeOnEscape);
      };
    }, [categoryMenu]);
    useEffect(() => {
      const onKeyDown = (event: globalThis.KeyboardEvent) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "p") {
          if (
            event.target instanceof HTMLElement &&
            (event.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName))
          ) return;
          if (selectedIds.length === 0) return;
          event.preventDefault();
          event.stopPropagation();
          setMovePickerOpen(true);
          return;
        }
        if (event.key === "Escape" && movePickerOpen) {
          setMovePickerOpen(false);
          return;
        }
        if (event.key === "Escape" && draggedLayerIds.length > 0) {
          setActiveLayerDragPayload(null);
          setDraggedLayerIds([]);
          setDraggedCategoryId(null);
          setDropIndicator(null);
          setCategoryDropIndicator(null);
          setDraggingOutsideTree(false);
          if (autoExpandTimerRef.current !== null) {
            window.clearTimeout(autoExpandTimerRef.current);
            autoExpandTimerRef.current = null;
            autoExpandTargetRef.current = null;
          }
          return;
        }
        if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "g") return;
        if (
          event.target instanceof HTMLElement &&
          (event.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName))
        ) return;
        if (!activeScreen || selectedIds.length === 0) return;

        const selected = new Set(selectedIds);
        if (event.shiftKey) {
          const hasGroup = activeScreen.widgets.some(
            (widget) => selected.has(widget.id) && widget.groupId,
          );
          if (!hasGroup) return;
          editProject((current) => ({
            ...current,
            screens: current.screens.map((screen) =>
              screen.id !== activeScreen.id
                ? screen
                : {
                    ...screen,
                    widgets: screen.widgets.map((widget) =>
                      selected.has(widget.id) ? { ...widget, groupId: undefined } : widget,
                    ),
                  },
            ),
          }));
        } else {
          const groupMembers = activeScreen.widgets.filter((widget) => selected.has(widget.id));
          if (groupMembers.length < 2) return;
          const groupId = crypto.randomUUID();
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
        }
        event.preventDefault();
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }, [activeScreen, draggedLayerIds.length, movePickerOpen, selectedIds]);
    useEffect(() => {
      if (draggedLayerIds.length === 0) {
        setDraggingOutsideTree(false);
        return;
      }
      const updateOutsideTreeState = (event: globalThis.DragEvent) => {
        const bounds = layerTreeRef.current?.getBoundingClientRect();
        const insideTree = Boolean(
          bounds &&
          event.clientX >= bounds.left &&
          event.clientX <= bounds.right &&
          event.clientY >= bounds.top &&
          event.clientY <= bounds.bottom,
        );
        setDraggingOutsideTree(!insideTree);
        if (
          !insideTree &&
          event.dataTransfer &&
          event.dataTransfer.types.includes(LAYER_DRAG_MIME)
        ) {
          event.dataTransfer.dropEffect = "none";
        }
      };
      const finishDrag = () => setDraggingOutsideTree(false);
      window.addEventListener("dragover", updateOutsideTreeState);
      window.addEventListener("drop", finishDrag);
      return () => {
        window.removeEventListener("dragover", updateOutsideTreeState);
        window.removeEventListener("drop", finishDrag);
      };
    }, [draggedLayerIds.length]);
}
