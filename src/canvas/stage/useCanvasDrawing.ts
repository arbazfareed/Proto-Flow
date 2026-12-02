/** Drawing a new shape by dragging on the canvas. */
import { useStore } from "../../store";
import { getWidgetsTouchingBounds } from "../selection";
import { createShapeWidget, getShapeDefinition } from "../shapes";
import { type CanvasPoint } from "../snapping";
import { type ShapeDraft } from "./canvasTypes";
import { useCallback } from "react";
import type { CanvasDropContext } from "./useCanvasDropHandling";

export type CanvasDrawingContext = CanvasDropContext & ReturnType<typeof useCanvasDrawing>;

export function useCanvasDrawing(ctx: CanvasDropContext) {
  const { onToolChange, editNewTextWidget, createWidgetAt, setShapeDraft, stageRef, getPointerWorldPosition, lastPointerWorldRef, activeToolRef, setSelectionDraft, shapeDraft, selectionDraft, screenWidgets } = ctx;
    const finishDrawing = useCallback(
      (draft: ShapeDraft, end: CanvasPoint) => {
        const deltaX = end.x - draft.start.x;
        const deltaY = end.y - draft.start.y;
        const dragged = Math.max(Math.abs(deltaX), Math.abs(deltaY)) >= 3;
        let bounds: { width: number; height: number; points?: number[] } | undefined;
        let position = draft.start;

        if (dragged) {
          const width = Math.max(1, Math.abs(deltaX));
          const height = Math.max(1, Math.abs(deltaY));
          position = {
            x: Math.min(draft.start.x, end.x),
            y: Math.min(draft.start.y, end.y),
          };
          bounds = { width, height };
          if (draft.tool === "line" || draft.tool === "arrow") {
            bounds.points = [
              deltaX < 0 ? width : 0,
              deltaY < 0 ? height : 0,
              deltaX < 0 ? 0 : width,
              deltaY < 0 ? 0 : height,
            ];
          }
        }

        editNewTextWidget(draft.tool, createWidgetAt(draft.tool, position, bounds, draft.altKey));
        setShapeDraft(null);
        onToolChange(null);
      },
      [createWidgetAt, editNewTextWidget, onToolChange],
    );
    const handleShapePointerDown = useCallback(
      (event: { evt: MouseEvent | TouchEvent; target: unknown; cancelBubble: boolean }) => {
        const stage = stageRef.current;
        if (!stage) return;
        const position = getPointerWorldPosition();
        if (!position) return;
        lastPointerWorldRef.current = position;
        const tool = activeToolRef.current;
        if (!tool) {
          if (event.target === stage) {
            const store = useStore.getState();
            const additive = "shiftKey" in event.evt && Boolean(event.evt.shiftKey);
            const keep = additive ? [...store.selectedIds] : [];
            if (!additive) store.clearSelection();
            setSelectionDraft({ start: position, current: position, keep });
          }
          return;
        }
        if (event.evt instanceof MouseEvent && event.evt.button !== 0) return;

        const definition = getShapeDefinition(tool);
        if (!definition) return;
        event.cancelBubble = true;
        setShapeDraft({
          tool,
          start: position,
          current: position,
          altKey: "altKey" in event.evt && Boolean(event.evt.altKey),
          preview: createShapeWidget(tool, position.x, position.y),
        });
      },
      [getPointerWorldPosition],
    );
    const handleShapePointerMove = useCallback(() => {
      const position = getPointerWorldPosition();
      if (!position) return;
      lastPointerWorldRef.current = position;
      setSelectionDraft((draft) => draft ? { ...draft, current: position } : draft);
      setShapeDraft((draft) => {
        if (!draft) return draft;
        const deltaX = position.x - draft.start.x;
        const deltaY = position.y - draft.start.y;
        const width = Math.max(1, Math.abs(deltaX));
        const height = Math.max(1, Math.abs(deltaY));
        const preview = {
          ...draft.preview,
          x: Math.min(draft.start.x, position.x),
          y: Math.min(draft.start.y, position.y),
          width,
          height,
          props:
            draft.tool === "line" || draft.tool === "arrow"
              ? {
                  ...draft.preview.props,
                  points: [
                    deltaX < 0 ? width : 0,
                    deltaY < 0 ? height : 0,
                    deltaX < 0 ? 0 : width,
                    deltaY < 0 ? 0 : height,
                  ],
                }
              : draft.preview.props,
        };
        return { ...draft, current: position, preview };
      });
    }, [getPointerWorldPosition]);
    const handleShapePointerUp = useCallback(() => {
      const draft = shapeDraft;
      const position = getPointerWorldPosition();
      if (draft && position) {
        finishDrawing(draft, position);
        return;
      }
      if (!selectionDraft || !position) return;
      const dx = position.x - selectionDraft.start.x;
      const dy = position.y - selectionDraft.start.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) >= 3) {
        useStore.getState().select([
          ...selectionDraft.keep,
          ...getWidgetsTouchingBounds(screenWidgets, {
            x: selectionDraft.start.x,
            y: selectionDraft.start.y,
            width: dx,
            height: dy,
          }),
        ]);
      }
      setSelectionDraft(null);
    }, [finishDrawing, getPointerWorldPosition, screenWidgets, selectionDraft, shapeDraft]);
  return { handleShapePointerDown, handleShapePointerMove, handleShapePointerUp };
}
