/** Pan and zoom: applying a view, fitting the screen and finding a pointer's place on the canvas. */
import { getDeviceFrameBounds } from "../../devices/frame";
import { useStore } from "../../store";
import { clampCanvasZoom, fitCanvasBounds } from "../navigation";
import { type CanvasPoint } from "../snapping";
import { type PendingView } from "./canvasTypes";
import Konva from "konva";
import { useCallback, useEffect } from "react";
import type { CanvasDerivedContext } from "./useCanvasDerived";

export type CanvasViewportContext = CanvasDerivedContext & ReturnType<typeof useCanvasViewport>;

export function useCanvasViewport(ctx: CanvasDerivedContext) {
  const { transformerRef, stageRef, renderableWidgets, selectedIds, contentLayerRef, transformerLayerRef, pendingViewRef, animationFrameRef, currentViewRef, size, activeDevice, activeDevicePreset, showDeviceFrame, activeScreen, lastFitKeyRef } = ctx;
    useEffect(() => {
      const transformer = transformerRef.current;
      const stage = stageRef.current;
      if (!transformer || !stage) return;
      // Resize handles go on the selection only. They used to wrap every visible widget, even with
      // nothing selected, and their invisible handles swallowed clicks on thin shapes (B90).
      transformer.nodes(
        renderableWidgets
          .filter((widget) => selectedIds.includes(widget.id) && !widget.locked && widget.visible)
          .map((widget) => stage.findOne(`#${widget.id}`))
          .filter((node): node is Konva.Node => node !== undefined),
      );
      contentLayerRef.current?.batchDraw();
      transformerLayerRef.current?.batchDraw();
    }, [renderableWidgets, selectedIds]);
    const commitViewOnFrame = useCallback((view: PendingView) => {
      pendingViewRef.current = view;
      if (animationFrameRef.current !== null) return;

      animationFrameRef.current = window.requestAnimationFrame(() => {
        animationFrameRef.current = null;
        const pendingView = pendingViewRef.current;
        if (!pendingView) return;
        pendingViewRef.current = null;
        useStore.setState({ zoom: pendingView.zoom, pan: pendingView.pan });
      });
    }, []);
    const applyView = useCallback(
      (view: PendingView) => {
        const normalizedView = {
          zoom: clampCanvasZoom(view.zoom),
          pan: view.pan,
        };
        currentViewRef.current = normalizedView;
        stageRef.current?.setAttrs({
          x: normalizedView.pan.x,
          y: normalizedView.pan.y,
          scaleX: normalizedView.zoom,
          scaleY: normalizedView.zoom,
        });
        stageRef.current?.batchDraw();
        commitViewOnFrame(normalizedView);
      },
      [commitViewOnFrame],
    );
    useEffect(() => {
      if (size.width === 0 || size.height === 0) return;
      const frameBounds = getDeviceFrameBounds(
        activeDevice,
        activeDevicePreset?.frameChrome?.bezel ?? 0,
        showDeviceFrame,
      );
      const fitKey = [
        activeScreen?.id ?? "",
        activeDevice.presetId,
        activeDevice.width,
        activeDevice.height,
        activeDevicePreset?.frameChrome?.bezel ?? 0,
        showDeviceFrame,
      ].join(":");
      if (lastFitKeyRef.current === fitKey) return;
      lastFitKeyRef.current = fitKey;
      applyView(fitCanvasBounds(frameBounds, size, 40));
    }, [
      activeDevice,
      activeDevicePreset?.frameChrome?.bezel,
      activeScreen?.id,
      applyView,
      showDeviceFrame,
      size,
    ]);
    const getPointerWorldPosition = useCallback((): CanvasPoint | null => {
      const stage = stageRef.current;
      const pointer = stage?.getPointerPosition();
      if (!stage || !pointer) return null;
      return stage.getAbsoluteTransform().copy().invert().point(pointer);
    }, []);
  return { applyView, getPointerWorldPosition };
}
