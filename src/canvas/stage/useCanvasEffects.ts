/** Keeping the canvas in step: transformer, selection, edit state and focus. */
import { DEFAULT_DEVICE_PRESET, findDevicePreset, toScreenDevice } from "../../devices/catalog";
import { getDeviceFrameBounds } from "../../devices/frame";
import { useStore } from "../../store";
import { OPEN_IMAGE_URL_EVENT } from "../elementDrag";
import { fitCanvasBounds, getWidgetBounds, isZoomToFitAllShortcut, keyboardZoomStep, normalizeCanvasViewport, zoomAroundPointer } from "../navigation";
import { getEditableWidgetText, getEffectiveScreenWidgets, isEditingTarget } from "./canvasWidgets";
import { useEffect } from "react";
import type { CanvasSelectionActionsContext } from "./useCanvasSelectionActions";

export function useCanvasEffects(ctx: CanvasSelectionActionsContext) {
  const { activeTool, guideTimerRef, canvasContextMenu, setCanvasContextMenu, surfaceRef, setSize, altHeldRef, currentViewRef, zoom, pan, stageRef, animationFrameRef, setImageUrlDialogOpen, setPanMode, panModeRef, panMode, spacePressedRef, setSpacePressed, setIsPanning, panGestureRef, size, applyView, showDeviceFrame } = ctx;
    useEffect(
      () => () => {
        if (guideTimerRef.current !== null) window.clearTimeout(guideTimerRef.current);
      },
      [],
    );
    useEffect(() => {
      if (!canvasContextMenu) return;
      const closeOnOutsidePointerDown = (event: PointerEvent) => {
        if (
          event.target instanceof Element &&
          event.target.closest(".canvas-context-menu")
        ) return;
        setCanvasContextMenu(null);
      };
      window.addEventListener("pointerdown", closeOnOutsidePointerDown);
      return () => window.removeEventListener("pointerdown", closeOnOutsidePointerDown);
    }, [canvasContextMenu]);
    useEffect(() => {
      const surface = surfaceRef.current;
      if (!surface) return;

      const resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        const nextSize = normalizeCanvasViewport(entry.contentRect);
        setSize((previous) =>
          previous.width === nextSize.width && previous.height === nextSize.height
            ? previous
            : nextSize,
        );
      });

      resizeObserver.observe(surface);
      return () => resizeObserver.disconnect();
    }, []);
    useEffect(() => {
      const setAltHeld = (event: KeyboardEvent) => {
        if (event.key === "Alt") altHeldRef.current = event.type === "keydown";
      };
      const clearAltHeld = () => {
        altHeldRef.current = false;
      };
      window.addEventListener("keydown", setAltHeld);
      window.addEventListener("keyup", setAltHeld);
      window.addEventListener("blur", clearAltHeld);
      return () => {
        window.removeEventListener("keydown", setAltHeld);
        window.removeEventListener("keyup", setAltHeld);
        window.removeEventListener("blur", clearAltHeld);
      };
    }, []);
    useEffect(() => {
      currentViewRef.current = { zoom, pan };
      stageRef.current?.setAttrs({
        x: pan.x,
        y: pan.y,
        scaleX: zoom,
        scaleY: zoom,
      });
      stageRef.current?.batchDraw();
    }, [zoom, pan]);
    useEffect(
      () => () => {
        if (animationFrameRef.current !== null) {
          window.cancelAnimationFrame(animationFrameRef.current);
        }
      },
      [],
    );
    useEffect(() => {
      const openImageUrlDialog = () => setImageUrlDialogOpen(true);
      window.addEventListener(OPEN_IMAGE_URL_EVENT, openImageUrlDialog);
      return () => window.removeEventListener(OPEN_IMAGE_URL_EVENT, openImageUrlDialog);
    }, []);
    useEffect(() => {
      if (activeTool) setPanMode(false);
    }, [activeTool]);
    useEffect(() => {
      panModeRef.current = panMode;
    }, [panMode]);
    useEffect(() => {
      const resetSpacePan = () => {
        spacePressedRef.current = false;
        setSpacePressed(false);
        setIsPanning(false);
        panGestureRef.current = null;
      };
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.code !== "Space" || isEditingTarget(event.target)) return;
        event.preventDefault();
        if (event.repeat) return;
        spacePressedRef.current = true;
        setSpacePressed(true);
      };
      const onKeyUp = (event: KeyboardEvent) => {
        if (event.code !== "Space") return;
        resetSpacePan();
      };

      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
      window.addEventListener("blur", resetSpacePan);
      return () => {
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
        window.removeEventListener("blur", resetSpacePan);
      };
    }, []);
    useEffect(() => {
      const onFitShortcut = (event: KeyboardEvent) => {
        // B31: Shift+1 zooms to fit everything on the screen.
        if (isZoomToFitAllShortcut(event)) {
          if (isEditingTarget(event.target) || size.width === 0 || size.height === 0) return;
          const store = useStore.getState();
          const screen = store.project.screens.find(
            (item) => item.id === store.getActiveScreenId(),
          );
          // With one text-editable widget selected, typing replaces its text, so the key stays a
          // typing key there (it would otherwise type "!" into the widget).
          if (store.selectedIds.length === 1 && screen) {
            const selected = getEffectiveScreenWidgets(screen, store.activeBreakpointId, store.activeRepeaterEdit)
              .find((widget) => widget.id === store.selectedIds[0] && !widget.locked);
            const editable = selected ? getEditableWidgetText(selected) : null;
            if (selected && editable && editable.key !== "items") return;
          }
          event.preventDefault();
          const device = screen?.device ?? toScreenDevice(DEFAULT_DEVICE_PRESET);
          const bounds = getWidgetBounds(screen?.widgets ?? []);
          applyView(
            bounds
              ? fitCanvasBounds(bounds, size)
              : fitCanvasBounds(
                  getDeviceFrameBounds(
                    device,
                    findDevicePreset(device.presetId)?.frameChrome?.bezel ?? 0,
                    showDeviceFrame,
                  ),
                  size,
                  40,
                ),
          );
          return;
        }
        if (!(event.ctrlKey || event.metaKey) || isEditingTarget(event.target)) return;

        // B31: Ctrl+= / Ctrl++ zoom in and Ctrl+- zoom out around the middle of the canvas.
        const zoomStep = keyboardZoomStep(event);
        if (zoomStep !== 0) {
          event.preventDefault();
          if (size.width === 0 || size.height === 0) return;
          applyView(
            zoomAroundPointer(
              currentViewRef.current,
              { x: size.width / 2, y: size.height / 2 },
              currentViewRef.current.zoom + zoomStep,
            ),
          );
          return;
        }
        if (event.shiftKey) return;

        const key = event.key;
        if (key !== "0" && key !== "1") return;
        event.preventDefault();

        const store = useStore.getState();
        const screen = store.project.screens.find(
          (item) => item.id === store.getActiveScreenId(),
        );
        const device = screen?.device ?? toScreenDevice(DEFAULT_DEVICE_PRESET);
        const widgets = screen?.widgets ?? [];
        const bounds =
          key === "1"
            ? getWidgetBounds(
                widgets.filter((widget) => store.selectedIds.includes(widget.id)),
              )
            : getWidgetBounds(widgets);
        if (key === "1" && !bounds) return;

        const viewport = size;
        if (viewport.width === 0 || viewport.height === 0) return;
        applyView(
          key === "1" && bounds
            ? fitCanvasBounds(bounds, viewport)
            : fitCanvasBounds(
                getDeviceFrameBounds(
                  device,
                  findDevicePreset(device.presetId)?.frameChrome?.bezel ?? 0,
                  showDeviceFrame,
                ),
                viewport,
                40,
              ),
        );
      };

      window.addEventListener("keydown", onFitShortcut);
      return () => window.removeEventListener("keydown", onFitShortcut);
    }, [applyView, showDeviceFrame, size]);
}
