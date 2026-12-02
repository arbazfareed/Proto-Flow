/** Dropping layers, elements and picture files onto the canvas. */
import { createDraggedWidgetCopies, getActiveLayerDragPayload, LAYER_DRAG_MIME, parseLayerDragPayload } from "../../project/layerDrag";
import { isWidgetContainer } from "../../project/layers";
import { useStore } from "../../store";
import { ELEMENT_DRAG_MIME, parseElementDragPayload } from "../elementDrag";
import { readImageFile } from "../images";
import { getShapeToolDefinition } from "../shapeTools";
import { type CanvasPoint } from "../snapping";
import { duplicateScreenForCanvas } from "./canvasWidgets";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import Konva from "konva";
import { type DragEvent as ReactDragEvent, useCallback, useEffect } from "react";
import type { CanvasTextEditingContext } from "./useCanvasTextEditing";

export type CanvasDropContext = CanvasTextEditingContext & ReturnType<typeof useCanvasDropHandling>;

export function useCanvasDropHandling(ctx: CanvasTextEditingContext) {
  const { onNotify, onToolChange, surfaceRef, currentViewRef, stageRef, screenWidgets, pendingDragFeedbackRef, dragFeedbackFrameRef, setCanvasDropFeedback, lastPointerWorldRef, editNewTextWidget, createWidgetAt, applyImportedImage } = ctx;
    const getWorldPositionFromClient = useCallback(
      (clientX: number, clientY: number): CanvasPoint => {
        const bounds = surfaceRef.current?.getBoundingClientRect();
        if (!bounds) return { x: 0, y: 0 };
        return {
          x: (clientX - bounds.left - currentViewRef.current.pan.x) / currentViewRef.current.zoom,
          y: (clientY - bounds.top - currentViewRef.current.pan.y) / currentViewRef.current.zoom,
        };
      },
      [],
    );
    const getCanvasDropTarget = useCallback((clientX: number, clientY: number): string | null => {
      const surface = surfaceRef.current;
      const stage = stageRef.current;
      if (!surface || !stage) return null;
      const bounds = surface.getBoundingClientRect();
      const node = stage.getIntersection({
        x: clientX - bounds.left,
        y: clientY - bounds.top,
      });
      let current: Konva.Node | null = node;
      while (current) {
        const id = current.id();
        if (id && screenWidgets.some((widget) => widget.id === id)) return id;
        current = current.getParent();
      }
      return null;
    }, [screenWidgets]);
    const updateCanvasDropFeedback = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
      const bounds = surfaceRef.current?.getBoundingClientRect();
      if (!bounds) return;
      const elementTool = event.dataTransfer.types.includes(ELEMENT_DRAG_MIME)
        ? parseElementDragPayload(event.dataTransfer.getData(ELEMENT_DRAG_MIME))
        : null;
      const payload = getActiveLayerDragPayload() ??
        parseLayerDragPayload(event.dataTransfer.getData(LAYER_DRAG_MIME));
      const targetId = getCanvasDropTarget(event.clientX, event.clientY);
      const targetWidget = screenWidgets.find((widget) => widget.id === targetId);
      const nestedElementDrop =
        !!elementTool && !!targetWidget && isWidgetContainer(targetWidget);
      const definition = elementTool ? getShapeToolDefinition(elementTool) : undefined;
      const screenDrop = payload?.kind === "screen";
      pendingDragFeedbackRef.current = {
        x: event.clientX - bounds.left,
        y: event.clientY - bounds.top,
        targetId: elementTool && !nestedElementDrop ? null : screenDrop ? null : targetId,
        targetType: screenDrop || (elementTool && !nestedElementDrop)
          ? undefined
          : targetWidget?.type,
        itemCount: elementTool ? 1 : payload?.kind === "widgets" ? payload.widgetIds.length : 1,
        label: definition?.label ?? (payload?.kind === "widgets"
          ? screenWidgets.find((widget) => widget.id === payload.widgetIds[0])?.name ??
            screenWidgets.find((widget) => widget.id === payload.widgetIds[0])?.type ?? "Layer"
          : "Screen"),
        elementTool: elementTool ?? undefined,
      };
      if (dragFeedbackFrameRef.current !== null) return;
      dragFeedbackFrameRef.current = window.requestAnimationFrame(() => {
        dragFeedbackFrameRef.current = null;
        setCanvasDropFeedback(pendingDragFeedbackRef.current);
      });
    }, [getCanvasDropTarget]);
    const clearCanvasDropFeedback = useCallback(() => {
      if (dragFeedbackFrameRef.current !== null) {
        window.cancelAnimationFrame(dragFeedbackFrameRef.current);
        dragFeedbackFrameRef.current = null;
      }
      pendingDragFeedbackRef.current = null;
      setCanvasDropFeedback(null);
    }, []);
    const handleLayerDrop = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
      if (!event.dataTransfer.types.includes(LAYER_DRAG_MIME)) return false;
      event.preventDefault();
      clearCanvasDropFeedback();
      if (event.ctrlKey || event.metaKey) return true;
      const payload = parseLayerDragPayload(event.dataTransfer.getData(LAYER_DRAG_MIME));
      if (!payload) return true;

      const current = useStore.getState();
      if (payload.kind === "screen") {
        const source = current.project.screens.find((screen) => screen.id === payload.screenId);
        if (!source) return true;
        const duplicate = duplicateScreenForCanvas(source);
        current.setProject({
          ...current.project,
          updatedAt: new Date().toISOString(),
          screens: [...current.project.screens, duplicate],
        });
        useStore.getState().setActiveScreen(duplicate.id);
        return true;
      }

      const screenId = current.getActiveScreenId();
      const screen = current.project.screens.find((item) => item.id === screenId);
      if (!screen) return true;
      const sourceWidgets = screen.widgets.filter((widget) => payload.widgetIds.includes(widget.id));
      if (sourceWidgets.length !== payload.widgetIds.length) return true;
      const position = getWorldPositionFromClient(event.clientX, event.clientY);
      let copies = createDraggedWidgetCopies(
        sourceWidgets,
        position,
        Math.max(0, ...screen.widgets.map((widget) => widget.zIndex)),
      );
      const targetId = getCanvasDropTarget(event.clientX, event.clientY);
      let selected = copies;
      let nextWidgets = [...screen.widgets, ...copies];
      if (targetId && !sourceWidgets.some((widget) => widget.id === targetId)) {
        const target = screen.widgets.find((widget) => widget.id === targetId);
        if (target) {
          if (["group", "frame", "panel", "dynamic-panel", "dynamicPanel", "repeater", "card", "modal", "overlay"].includes(target.type)) {
            copies = copies.map((widget) => ({ ...widget, groupId: target.id }));
            selected = copies;
            nextWidgets = [...screen.widgets, ...copies];
          } else {
            const replacement = {
              ...copies[0],
              id: target.id,
              name: target.name,
              x: target.x,
              y: target.y,
              width: target.width,
              height: target.height,
              rotation: target.rotation,
              opacity: target.opacity,
              visible: target.visible,
              locked: target.locked,
              zIndex: target.zIndex,
              overrides: target.overrides,
              cascadeMode: target.cascadeMode,
              constraints: target.constraints,
            };
            selected = [replacement, ...copies.slice(1)];
            nextWidgets = screen.widgets.map((widget) =>
              widget.id === targetId ? replacement : widget,
            ).concat(copies.slice(1));
          }
        }
      }
      current.setProject({
        ...current.project,
        updatedAt: new Date().toISOString(),
        screens: current.project.screens.map((item) =>
          item.id === screenId ? { ...item, widgets: nextWidgets } : item,
        ),
      });
      useStore.getState().select(selected.map((widget) => widget.id));
      return true;
    }, [clearCanvasDropFeedback, getCanvasDropTarget, getWorldPositionFromClient, onNotify]);
    const handleElementDrop = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
      if (!event.dataTransfer.types.includes(ELEMENT_DRAG_MIME)) return false;
      event.preventDefault();
      clearCanvasDropFeedback();
      const tool = parseElementDragPayload(event.dataTransfer.getData(ELEMENT_DRAG_MIME));
      if (!tool) return true;
      const position = getWorldPositionFromClient(event.clientX, event.clientY);
      lastPointerWorldRef.current = position;
      editNewTextWidget(tool, createWidgetAt(
        tool,
        position,
        undefined,
        event.altKey,
        getCanvasDropTarget(event.clientX, event.clientY),
      ));
      onToolChange(null);
      return true;
    }, [
      clearCanvasDropFeedback,
      createWidgetAt,
      editNewTextWidget,
      getCanvasDropTarget,
      getWorldPositionFromClient,
      onToolChange,
    ]);
    useEffect(() => {
      const cancelDropFeedback = (event: KeyboardEvent) => {
        if (event.key === "Escape") clearCanvasDropFeedback();
      };
      const finishNativeDrag = () => clearCanvasDropFeedback();
      window.addEventListener("keydown", cancelDropFeedback);
      window.addEventListener("dragend", finishNativeDrag);
      return () => {
        window.removeEventListener("keydown", cancelDropFeedback);
        window.removeEventListener("dragend", finishNativeDrag);
        if (dragFeedbackFrameRef.current !== null) {
          window.cancelAnimationFrame(dragFeedbackFrameRef.current);
        }
      };
    }, [clearCanvasDropFeedback]);
    const handleDroppedImagePaths = useCallback(
      async (paths: string[], position: CanvasPoint) => {
        if (paths.length === 0) return;
        let importedCount = 0;
        for (const [index, path] of paths.entries()) {
          try {
            const image = await invoke<{
              name: string;
              mime: string;
              size: number;
              base64: string;
            }>("read_dropped_image", { path });
            const binary = atob(image.base64);
            const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
            const importedImage = await readImageFile(
              new File([bytes], image.name, { type: image.mime }),
            );
            const imported = await applyImportedImage(
              importedImage,
              { x: position.x + index * 24, y: position.y + index * 24 },
              null,
              false,
            );
            if (imported) importedCount += 1;
          } catch (error) {
            const name = path.split(/[\\/]/).at(-1) ?? path;
            onNotify(
              `${name}: ${error instanceof Error ? error.message : "Could not import the dropped image."}`,
              true,
            );
          }
        }
        if (importedCount > 0) {
          onNotify(`${importedCount} image${importedCount === 1 ? "" : "s"} added.`);
        }
      },
      [applyImportedImage, onNotify],
    );
    useEffect(() => {
      if (!isTauri()) return;
      let unlisten: (() => void) | undefined;
      void getCurrentWebview()
        .onDragDropEvent((event) => {
          if (event.payload.type !== "drop") return;
          const bounds = surfaceRef.current?.getBoundingClientRect();
          if (!bounds) return;
          const clientX = event.payload.position.x / window.devicePixelRatio;
          const clientY = event.payload.position.y / window.devicePixelRatio;
          if (
            clientX < bounds.left ||
            clientX > bounds.right ||
            clientY < bounds.top ||
            clientY > bounds.bottom
          ) {
            return;
          }
          void handleDroppedImagePaths(
            event.payload.paths,
            getWorldPositionFromClient(clientX, clientY),
          );
        })
        .then((stopListening) => {
          unlisten = stopListening;
        })
        .catch((error: unknown) => {
          onNotify(
            error instanceof Error
              ? error.message
              : "Could not listen for dropped image files.",
            true,
          );
        });
      return () => unlisten?.();
    }, [getWorldPositionFromClient, handleDroppedImagePaths, onNotify]);
  return { getWorldPositionFromClient, updateCanvasDropFeedback, clearCanvasDropFeedback, handleLayerDrop, handleElementDrop };
}
