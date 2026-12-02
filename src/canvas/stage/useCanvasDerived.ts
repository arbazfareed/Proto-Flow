/** Values worked out from the project: which widgets are drawn, the device, the selection. */
import { DEFAULT_DEVICE_PRESET, findDevicePreset, toScreenDevice } from "../../devices/catalog";
import { getSafeAreaBounds, getWidgetsOutsideSafeArea } from "../../devices/frame";
import { type ScreenDevice } from "../../devices/types";
import { clearExpressionCache } from "../../project/expressions";
import { getRepeaterDataset } from "../../project/repeaters";
import { getWidgetsMissingBreakpointOverrides, getWidgetsOutsideBreakpointViewport, resolveActiveBreakpoint, resolveWidgetsForBreakpoint } from "../../project/responsive";
import { type Widget } from "../../project/schema";
import { getAutoLayoutPositions } from "../../project/widgetLayout";
import { computeDropTargets } from "../dragPerformance";
import { getCanvasViewportBounds, intersectsCanvasViewport } from "../navigation";
import { getSelectedParentWidgetIds, getSelectionBounds } from "../selection";
import { getCanvasWidgets } from "./canvasWidgets";
import { useEffect, useMemo } from "react";
import type { CanvasStateContext } from "./useCanvasState";

export type CanvasDerivedContext = CanvasStateContext & ReturnType<typeof useCanvasDerived>;

export function useCanvasDerived(ctx: CanvasStateContext) {
  const { activeTool, activeToolRef, project, activeScreen, activeBreakpointId, activeRepeaterEdit, shapeDraft, previewPositions, dragDropTargetIds, setDragDropTargetIds, size, zoom, pan, selectedIds } = ctx;
    useEffect(() => {
      activeToolRef.current = activeTool;
    }, [activeTool]);
    useEffect(() => {
      clearExpressionCache();
      return () => clearExpressionCache();
    }, [project.id]);
    const activeBreakpoint = activeScreen
      ? resolveActiveBreakpoint(activeScreen, activeBreakpointId)
      : undefined;
    const baseScreenWidgets = useMemo(
      () => activeScreen ? getCanvasWidgets(activeScreen, activeRepeaterEdit) : [],
      [activeRepeaterEdit, activeScreen],
    );
    const screenWidgets = useMemo(
      () => activeScreen && activeBreakpoint
        ? resolveWidgetsForBreakpoint(
            baseScreenWidgets,
            activeBreakpoint,
            activeScreen.device?.width ?? DEFAULT_DEVICE_PRESET.viewport.width,
            activeScreen.device?.height ?? DEFAULT_DEVICE_PRESET.viewport.height,
            activeScreen.compactLayout,
          )
        : [...baseScreenWidgets].sort((first, second) => first.zIndex - second.zIndex),
      [activeBreakpoint, activeScreen, baseScreenWidgets],
    );
    // B4: while a widget is dragged (or drawn) over a container, outline the container it will be
    // placed inside, using the same centre-point rule that nests it on drop.
    const dropTargets = useMemo(() => {
      const none: { container: Widget | undefined; blockedRepeater: Widget | undefined } = {
        container: undefined,
        blockedRepeater: undefined,
      };
      if (shapeDraft) {
        return computeDropTargets(shapeDraft.preview, new Set(Object.keys(previewPositions)), screenWidgets);
      }
      // While dragging, the drag handler works out the targets and only changes this when they change.
      if (Object.keys(previewPositions).length === 0) return none;
      return {
        container: dragDropTargetIds.containerId
          ? screenWidgets.find((item) => item.id === dragDropTargetIds.containerId)
          : undefined,
        blockedRepeater: dragDropTargetIds.blockedRepeaterId
          ? screenWidgets.find((item) => item.id === dragDropTargetIds.blockedRepeaterId)
          : undefined,
      };
    }, [dragDropTargetIds, previewPositions, screenWidgets, shapeDraft]);
    const updateDragDropTargets = (moving: Widget, excludedIds: ReadonlySet<string>) => {
      const targets = computeDropTargets(moving, excludedIds, screenWidgets);
      const containerId = targets.container?.id;
      const blockedRepeaterId = targets.blockedRepeater?.id;
      setDragDropTargetIds((current) =>
        current.containerId === containerId && current.blockedRepeaterId === blockedRepeaterId
          ? current
          : { containerId, blockedRepeaterId },
      );
    };
    const dropContainer = dropTargets.container;
    const blockedRepeater = dropTargets.blockedRepeater;
    const autoLayoutPositions = useMemo(
      () => getAutoLayoutPositions(screenWidgets),
      [screenWidgets],
    );
    const canvasViewportBounds = useMemo(
      () => getCanvasViewportBounds(size, { zoom, pan }),
      [pan, size, zoom],
    );
    const renderableWidgets = useMemo(
      () => screenWidgets.filter((widget) =>
        widget.visible &&
        intersectsCanvasViewport(
          {
            x: previewPositions[widget.id]?.x ?? autoLayoutPositions.get(widget.id)?.x ?? widget.x,
            y: previewPositions[widget.id]?.y ?? autoLayoutPositions.get(widget.id)?.y ?? widget.y,
            width: widget.width,
            height: widget.height,
            rotation: widget.rotation,
          },
          canvasViewportBounds,
        ),
      ),
      [autoLayoutPositions, canvasViewportBounds, previewPositions, screenWidgets],
    );
    const renderableWidgetIds = useMemo(
      () => new Set(renderableWidgets.map((widget) => widget.id)),
      [renderableWidgets],
    );
    const selectedParentWidgetIds = useMemo(
      () => getSelectedParentWidgetIds(screenWidgets, selectedIds),
      [screenWidgets, selectedIds],
    );
    const baseDevice: ScreenDevice =
      activeScreen?.device ?? toScreenDevice(DEFAULT_DEVICE_PRESET);
    const activeDevice: ScreenDevice = activeBreakpoint
      ? {
          ...baseDevice,
          width: activeBreakpoint.width,
          height: activeBreakpoint.height,
          insets: {
            top: Math.min(baseDevice.insets.top, Math.max(0, activeBreakpoint.height - 1)),
            bottom: Math.min(baseDevice.insets.bottom, Math.max(0, activeBreakpoint.height - 1)),
            left: Math.min(baseDevice.insets.left, Math.max(0, activeBreakpoint.width - 1)),
            right: Math.min(baseDevice.insets.right, Math.max(0, activeBreakpoint.width - 1)),
          },
        }
      : baseDevice;
    const activeDevicePreset = findDevicePreset(activeDevice.presetId);
    const safeAreaBounds = getSafeAreaBounds(activeDevice);
    const widgetsOutsideSafeArea = getWidgetsOutsideSafeArea(screenWidgets, activeDevice);
    const widgetsOutsideBreakpointViewport = activeBreakpoint
      ? getWidgetsOutsideBreakpointViewport(screenWidgets, activeBreakpoint)
      : [];
    const widgetsMissingBreakpointOverrides = activeBreakpoint
      ? getWidgetsMissingBreakpointOverrides(screenWidgets, activeBreakpoint.id)
      : [];
    const selectedWidgets = screenWidgets.filter((widget) =>
      selectedIds.includes(widget.id),
    );
    const activePanelCount = useMemo(
      () => screenWidgets.filter((widget) => widget.type === "dynamic-panel").length,
      [screenWidgets],
    );
    const culledNodeCount = useMemo(
      () => screenWidgets.filter((widget) =>
        widget.visible && !renderableWidgetIds.has(widget.id),
      ).length,
      [renderableWidgetIds, screenWidgets],
    );
    const repeaterRowCount = useMemo(
      () => screenWidgets
        .filter((widget) => widget.type === "repeater")
        .reduce((total, widget) => total + getRepeaterDataset(widget).length, 0),
      [screenWidgets],
    );
    const selectedHasSemanticGroup = selectedWidgets.some(
      (widget) =>
        widget.groupId &&
        !baseScreenWidgets.some((candidate) => candidate.id === widget.groupId),
    );
    const selectionBounds = getSelectionBounds(selectedWidgets);
  return { activeBreakpoint, baseScreenWidgets, screenWidgets, updateDragDropTargets, dropContainer, blockedRepeater, autoLayoutPositions, canvasViewportBounds, renderableWidgets, renderableWidgetIds, selectedParentWidgetIds, activeDevice, activeDevicePreset, safeAreaBounds, widgetsOutsideSafeArea, widgetsOutsideBreakpointViewport, widgetsMissingBreakpointOverrides, selectedWidgets, activePanelCount, culledNodeCount, repeaterRowCount, selectedHasSemanticGroup, selectionBounds };
}
