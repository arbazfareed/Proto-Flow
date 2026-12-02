/** What can be done to the selection: copy, paste, duplicate, delete, group, lock, symbols. */
import { mergeActivePanelWidgets } from "../../project/dynamicPanels";
import { mergeActiveRepeaterWidgets } from "../../project/repeaters";
import { type Widget } from "../../project/schema";
import { createSymbolDefinition, createSymbolInstance, expandSymbolInstance, replaceWidgetsWithSymbolInstance, swapSymbolReference } from "../../project/symbols";
import { copyWidgetsToClipboard, copyWidgetStyle, createWidgetCopies, getCopiedWidgetStyle, pasteWidgetStyle, readWidgetClipboard, reorderWidgetSelection } from "../../project/widgetClipboard";
import { getDeletableWidgetIds } from "../../project/widgetSelection";
import { useStore } from "../../store";
import { getSelectAllIds, getSelectionUpdates, type SelectionOperation } from "../selection";
import { commitWidgetGeometry, getCanvasWidgets, getEffectiveScreenWidgets } from "./canvasWidgets";
import Konva from "konva";
import { useCallback } from "react";
import type { CanvasDrawingContext } from "./useCanvasDrawing";

export type CanvasSelectionActionsContext = CanvasDrawingContext & ReturnType<typeof useCanvasSelectionActions>;

export function useCanvasSelectionActions(ctx: CanvasDrawingContext) {
  const { onNotify, pasteOffsetRef, transformerRef, contentLayerRef, setSymbolNameDialog, setCanvasContextMenu } = ctx;
    const applySelectionOperation = useCallback((operation: SelectionOperation) => {
      const current = useStore.getState();
      const screen = current.project.screens.find(
        (item) => item.id === current.getActiveScreenId(),
      );
      const selected = screen
        ? getEffectiveScreenWidgets(screen, current.activeBreakpointId, current.activeRepeaterEdit)
            .filter((widget) => current.selectedIds.includes(widget.id) && !widget.locked)
        : [];
      const updates = getSelectionUpdates(selected, operation);
      commitWidgetGeometry(updates);
    }, []);
    const updateActiveScreenWidgets = useCallback((widgets: Widget[]) => {
      const current = useStore.getState();
      const screenId = current.getActiveScreenId();
      const activeScreen = current.project.screens.find((screen) => screen.id === screenId);
      if (!activeScreen) return;
      const nextWidgets = current.activeRepeaterEdit
        ? mergeActiveRepeaterWidgets(activeScreen.widgets, widgets, current.activeRepeaterEdit)
        : mergeActivePanelWidgets(activeScreen.widgets, widgets, current.activePanelEdit);
      if (nextWidgets === activeScreen.widgets) return;
      current.setProject({
        ...current.project,
        updatedAt: new Date().toISOString(),
        screens: current.project.screens.map((screen) =>
          screen.id === screenId ? { ...screen, widgets: nextWidgets } : screen,
        ),
      });
    }, []);
    const copySelection = useCallback(async (cut = false) => {
      const current = useStore.getState();
      const screen = current.project.screens.find(
        (item) => item.id === current.getActiveScreenId(),
      );
      if (!screen) return;
      const visibleWidgets = getCanvasWidgets(screen, current.activeRepeaterEdit);
      const selected = visibleWidgets.filter((widget) =>
        current.selectedIds.includes(widget.id) && (!cut || !widget.locked),
      );
      if (selected.length === 0) return;
      try {
        const wroteSystemClipboard = await copyWidgetsToClipboard(selected);
        if (!wroteSystemClipboard) {
          onNotify("Copied layers internally; system clipboard access is unavailable.");
        }
      } catch (error) {
        console.error("Could not write ProtoFlow widgets to the system clipboard.", error);
        onNotify("Copied layers internally, but the system clipboard could not be updated.", true);
      }
      if (cut) {
        const ids = new Set(selected.map((widget) => widget.id));
        updateActiveScreenWidgets(visibleWidgets.filter((widget) => !ids.has(widget.id)));
        current.clearSelection();
      }
    }, [onNotify, updateActiveScreenWidgets]);
    const copyStyleSelection = useCallback(() => {
      const current = useStore.getState();
      const screen = current.project.screens.find(
        (item) => item.id === current.getActiveScreenId(),
      );
      const selected = screen ? getCanvasWidgets(screen, current.activeRepeaterEdit).filter((widget) =>
        current.selectedIds.includes(widget.id),
      ) : [];
      if (selected.length !== 1) return;
      copyWidgetStyle(selected[0]);
      onNotify("Style copied. Select one or more widgets and paste the style.");
    }, [onNotify]);
    const pasteStyleSelection = useCallback(() => {
      const copiedStyle = getCopiedWidgetStyle();
      if (!copiedStyle) return;
      const current = useStore.getState();
      const screen = current.project.screens.find(
        (item) => item.id === current.getActiveScreenId(),
      );
      if (!screen) return;
      const visibleWidgets = getCanvasWidgets(screen, current.activeRepeaterEdit);
      const selected = visibleWidgets.filter((widget) =>
        current.selectedIds.includes(widget.id),
      );
      if (selected.length === 0) return;
      const updated = new Map(
        pasteWidgetStyle(copiedStyle, selected).map((widget) => [widget.id, widget]),
      );
      updateActiveScreenWidgets(visibleWidgets.map((widget) => updated.get(widget.id) ?? widget));
    }, [updateActiveScreenWidgets]);
    const pasteSelection = useCallback(async () => {
      try {
        const source = await readWidgetClipboard();
        const current = useStore.getState();
        const screenId = current.getActiveScreenId();
        const screen = current.project.screens.find((item) => item.id === screenId);
        if (!screen) return;
        pasteOffsetRef.current += 20;
        const copies = createWidgetCopies(
          source,
          current.project.screens.flatMap((item) => item.widgets),
          { x: pasteOffsetRef.current, y: pasteOffsetRef.current },
        );
        updateActiveScreenWidgets([...getCanvasWidgets(screen, current.activeRepeaterEdit), ...copies]);
        current.select(copies.map((widget) => widget.id));
      } catch (error) {
        console.error("Could not paste ProtoFlow widgets.", error);
        onNotify(error instanceof Error ? error.message : "Could not paste layers.", true);
      }
    }, [onNotify, updateActiveScreenWidgets]);
    const duplicateSelection = useCallback(() => {
      const current = useStore.getState();
      const screen = current.project.screens.find(
        (item) => item.id === current.getActiveScreenId(),
      );
      if (!screen) return;
      const visibleWidgets = getCanvasWidgets(screen, current.activeRepeaterEdit);
      const selected = visibleWidgets.filter((widget) =>
        current.selectedIds.includes(widget.id),
      );
      if (selected.length === 0) return;
      const copies = createWidgetCopies(
        selected,
        current.project.screens.flatMap((item) => item.widgets),
        { x: 20, y: 20 },
      );
      updateActiveScreenWidgets([...visibleWidgets, ...copies]);
      current.select(copies.map((widget) => widget.id));
    }, [updateActiveScreenWidgets]);
    const selectAllWidgets = useCallback(() => {
      const current = useStore.getState();
      const screen = current.project.screens.find(
        (item) => item.id === current.getActiveScreenId(),
      );
      if (!screen) return;
      current.select(getSelectAllIds(getCanvasWidgets(screen, current.activeRepeaterEdit)));
    }, []);
    const deleteSelection = useCallback(() => {
      const current = useStore.getState();
      const screen = current.project.screens.find(
        (item) => item.id === current.getActiveScreenId(),
      );
      if (!screen || current.selectedIds.length === 0) return;
      const canvasWidgets = getCanvasWidgets(screen, current.activeRepeaterEdit);
      const deletableRoots = canvasWidgets
        .filter((widget) => current.selectedIds.includes(widget.id) && !widget.locked)
        .map((widget) => widget.id);
      if (deletableRoots.length === 0) return;

      // Deleting a container also removes its unlocked descendants. Locked children
      // are intentionally retained and become independent instead of being deleted.
      const deletable = getDeletableWidgetIds(canvasWidgets, deletableRoots);
      transformerRef.current?.nodes([]);
      contentLayerRef.current?.batchDraw();
      updateActiveScreenWidgets(canvasWidgets.filter((widget) => !deletable.has(widget.id)));

      // Keep locked selections selected so the user can see why they were not removed.
      current.select(current.selectedIds.filter((id) => !deletable.has(id)));
    }, [updateActiveScreenWidgets]);
    const changeSelectionZOrder = useCallback((
      action: "forward" | "backward" | "front" | "back",
    ) => {
      const current = useStore.getState();
      const screen = current.project.screens.find(
        (item) => item.id === current.getActiveScreenId(),
      );
      if (!screen) return;
      updateActiveScreenWidgets(
        reorderWidgetSelection(getCanvasWidgets(screen, current.activeRepeaterEdit), current.selectedIds, action),
      );
    }, [updateActiveScreenWidgets]);
    const toggleSelectionLock = useCallback(() => {
      const current = useStore.getState();
      const selected = new Set(current.selectedIds);
      const screen = current.project.screens.find(
        (item) => item.id === current.getActiveScreenId(),
      );
      if (!screen || selected.size === 0) return;
      const visibleWidgets = getCanvasWidgets(screen, current.activeRepeaterEdit);
      const lock = !visibleWidgets
        .filter((widget) => selected.has(widget.id))
        .every((widget) => widget.locked);
      updateActiveScreenWidgets(visibleWidgets.map((widget) =>
        selected.has(widget.id) ? { ...widget, locked: lock } : widget,
      ));
    }, [updateActiveScreenWidgets]);
    // B47: hide the selected widgets, like the eye in the Layers panel. A hidden widget cannot be
    // clicked on the canvas, so it leaves the selection; show it again from the Layers panel.
    const hideSelection = useCallback(() => {
      const current = useStore.getState();
      const selected = new Set(current.selectedIds);
      const screen = current.project.screens.find(
        (item) => item.id === current.getActiveScreenId(),
      );
      if (!screen || selected.size === 0) return;
      const canvasWidgets = getCanvasWidgets(screen, current.activeRepeaterEdit);
      const hiding = new Set(canvasWidgets.filter((widget) => selected.has(widget.id)).map((widget) => widget.id));
      if (hiding.size === 0) return;
      updateActiveScreenWidgets(canvasWidgets.map((widget) =>
        hiding.has(widget.id) ? { ...widget, visible: false } : widget,
      ));
      const after = useStore.getState();
      after.select(after.selectedIds.filter((id) => !hiding.has(id)));
    }, [updateActiveScreenWidgets]);
    const groupSelection = useCallback((ungroup = false) => {
      const current = useStore.getState();
      const selected = new Set(current.selectedIds);
      const screen = current.project.screens.find(
        (item) => item.id === current.getActiveScreenId(),
      );
      if (!screen || selected.size === 0) return;
      if (ungroup) {
        const visibleWidgets = getCanvasWidgets(screen, current.activeRepeaterEdit);
        const groupIds = new Set(visibleWidgets
          .filter((widget) => selected.has(widget.id) && widget.groupId)
          .map((widget) => widget.groupId!));
        updateActiveScreenWidgets(visibleWidgets.map((widget) => {
          if (selected.has(widget.id) && widget.groupId && groupIds.has(widget.groupId)) {
            const { groupId: _groupId, ...rest } = widget;
            return rest;
          }
          return widget;
        }));
        return;
      }
      if (selected.size < 2) return;
      const groupId = crypto.randomUUID();
      updateActiveScreenWidgets(getCanvasWidgets(screen, current.activeRepeaterEdit).map((widget) =>
        selected.has(widget.id) ? { ...widget, groupId } : widget,
      ));
    }, [updateActiveScreenWidgets]);
    const requestCreateSymbolFromSelection = useCallback(() => {
      const current = useStore.getState();
      const screen = current.project.screens.find(
        (item) => item.id === current.getActiveScreenId(),
      );
      if (!screen) return;
      const selected = getCanvasWidgets(screen, current.activeRepeaterEdit).filter((widget) =>
        current.selectedIds.includes(widget.id),
      );
      if (selected.length === 0) return;
      const defaultName = selected.length === 1
        ? selected[0].name ?? selected[0].type
        : `${selected.length} layers`;
      setSymbolNameDialog(defaultName);
      setCanvasContextMenu(null);
    }, []);
    const createSymbolFromSelection = useCallback((name: string) => {
      const current = useStore.getState();
      const screen = current.project.screens.find(
        (item) => item.id === current.getActiveScreenId(),
      );
      if (!screen) return;
      const selected = screen.widgets.filter((widget) =>
        current.selectedIds.includes(widget.id),
      );
      if (selected.length === 0) return;
      try {
        const symbol = createSymbolDefinition(name, selected);
        const selectedIds = new Set(selected.map((widget) => widget.id));
        const instance = createSymbolInstance(
          symbol,
          Math.min(...selected.map((widget) => widget.x)),
          Math.min(...selected.map((widget) => widget.y)),
          0,
        );
        const parentId = selected[0].groupId;
        if (parentId && !selectedIds.has(parentId) &&
          selected.every((widget) => widget.groupId === parentId)) {
          instance.groupId = parentId;
        }
        const replacementWidgets = replaceWidgetsWithSymbolInstance(
          screen.widgets,
          selectedIds,
          instance,
        );
        current.setProject({
          ...current.project,
          updatedAt: new Date().toISOString(),
          symbols: [...current.project.symbols, symbol],
          screens: current.project.screens.map((item) =>
            item.id === screen.id
              ? {
                  ...item,
                  widgets: replacementWidgets.map((widget, index) => ({
                    ...widget,
                    zIndex: index,
                  })),
                }
              : item,
          ),
        });
        useStore.getState().select([instance.id]);
        onNotify(`Created symbol "${symbol.name}".`);
        setSymbolNameDialog(null);
      } catch (error) {
        onNotify(error instanceof Error ? error.message : "Could not create symbol.", true);
      }
    }, [onNotify]);
    const detachSymbolInstance = useCallback((widgetId: string) => {
      const current = useStore.getState();
      const screen = current.project.screens.find(
        (item) => item.id === current.getActiveScreenId(),
      );
      const instance = screen?.widgets.find((widget) => widget.id === widgetId);
      const symbol = instance?.symbolId
        ? current.project.symbols.find((item) => item.id === instance.symbolId)
        : undefined;
      if (!screen || !instance || !symbol) return;
      const detached = expandSymbolInstance(instance, symbol);
      current.setProject({
        ...current.project,
        updatedAt: new Date().toISOString(),
        screens: current.project.screens.map((item) =>
          item.id !== screen.id
            ? item
            : {
                ...item,
                widgets: item.widgets.flatMap((widget) =>
                  widget.id === instance.id ? detached : [widget],
                ),
              },
        ),
      });
      useStore.getState().select(detached.map((widget) => widget.id));
    }, []);
    const swapSymbolInstance = useCallback((widgetId: string, symbolId: string) => {
      const current = useStore.getState();
      const screenId = current.getActiveScreenId();
      const symbol = current.project.symbols.find((item) => item.id === symbolId);
      if (!symbol) return;
      const screen = current.project.screens.find((item) => item.id === screenId);
      if (!screen) return;
      updateActiveScreenWidgets(screen.widgets.map((widget) =>
        widget.id === widgetId && widget.type === "symbol-instance"
          ? swapSymbolReference(widget, symbol)
          : widget,
      ));
    }, [updateActiveScreenWidgets]);
    const setSymbolTextOverride = useCallback((
      instance: Widget,
      masterWidget: Widget,
      property: "text" | "label",
      value: string,
    ) => {
      const previous = instance.props.symbolOverrides;
      const previousOverrides: Record<string, unknown> =
        typeof previous === "object" && previous !== null && !Array.isArray(previous)
          ? previous as Record<string, unknown>
          : {};
      const previousEntry = previousOverrides[masterWidget.id];
      const entry: Record<string, unknown> =
        typeof previousEntry === "object" && previousEntry !== null && !Array.isArray(previousEntry)
          ? previousEntry as Record<string, unknown>
          : {};
      const previousProps =
        typeof entry.props === "object" && entry.props !== null && !Array.isArray(entry.props)
          ? entry.props
          : {};
      updateActiveScreenWidgets((useStore.getState().project.screens.find(
        (screen) => screen.id === useStore.getState().getActiveScreenId(),
      )?.widgets ?? []).map((widget) =>
        widget.id === instance.id
          ? {
              ...widget,
              props: {
                ...widget.props,
                symbolOverrides: {
                  ...previousOverrides,
                  [masterWidget.id]: {
                    ...entry,
                    props: { ...previousProps, [property]: value },
                  },
                },
              },
            }
          : widget,
      ));
    }, [updateActiveScreenWidgets]);
    const handleCanvasWidgetContextMenu = useCallback((
      widgetId: string,
      event: Konva.KonvaEventObject<MouseEvent>,
    ) => {
      event.cancelBubble = true;
      event.evt.preventDefault();
      event.evt.stopPropagation();
      const current = useStore.getState();
      if (!current.selectedIds.includes(widgetId)) current.select([widgetId]);
      setCanvasContextMenu({ x: event.evt.clientX, y: event.evt.clientY });
    }, []);
  return { applySelectionOperation, copySelection, copyStyleSelection, pasteStyleSelection, pasteSelection, duplicateSelection, selectAllWidgets, deleteSelection, changeSelectionZOrder, toggleSelectionLock, hideSelection, groupSelection, requestCreateSymbolFromSelection, createSymbolFromSelection, detachSymbolInstance, swapSymbolInstance, setSymbolTextOverride, handleCanvasWidgetContextMenu };
}
