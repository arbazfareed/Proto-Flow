/** Mouse wheel, panning and pointer handling on the canvas surface. */
import { applyCanvasWheel } from "../navigation";
import { isEditingTarget } from "./canvasWidgets";
import { type Stage as KonvaStage } from "konva/lib/Stage";
import { useCallback } from "react";
import type { CanvasSelectionActionsContext } from "./useCanvasSelectionActions";

export type CanvasPointerContext = CanvasSelectionActionsContext & ReturnType<typeof useCanvasPointerHandlers>;

export function useCanvasPointerHandlers(ctx: CanvasSelectionActionsContext) {
  const { applyView, currentViewRef, spacePressedRef, panMode, panGestureRef, setIsPanning } = ctx;
    const handleWheel = useCallback(
      (event: { evt: WheelEvent; target: { getStage: () => KonvaStage | null } }) => {
        const nativeEvent = event.evt;
        nativeEvent.preventDefault();

        const stage = event.target.getStage();
        const pointer = stage?.getPointerPosition();
        if (!pointer) return;

        // B29: scroll pans, Shift+scroll pans sideways, Ctrl/Cmd+scroll (or a pinch) zooms.
        applyView(applyCanvasWheel(currentViewRef.current, nativeEvent, pointer));
      },
      [applyView],
    );
    const handlePointerDown = useCallback(
      (event: React.PointerEvent<HTMLDivElement>) => {
        const isMiddleButton = event.button === 1;
        const isSpaceDrag = event.button === 0 && (spacePressedRef.current || panMode);
        const targetIsControl =
          event.target instanceof Element &&
          Boolean(
            event.target.closest(
              "button, a, input, textarea, select, [role='button']",
            ),
          );
        if (
          (!isMiddleButton && !isSpaceDrag) ||
          isEditingTarget(event.target) ||
          targetIsControl
        ) {
          return;
        }

        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        panGestureRef.current = {
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
        };
        setIsPanning(true);
      },
      [panMode],
    );
    const handlePointerMove = useCallback(
      (event: React.PointerEvent<HTMLDivElement>) => {
        const gesture = panGestureRef.current;
        if (!gesture || gesture.pointerId !== event.pointerId) return;

        event.preventDefault();
        const deltaX = event.clientX - gesture.x;
        const deltaY = event.clientY - gesture.y;
        panGestureRef.current = {
          ...gesture,
          x: event.clientX,
          y: event.clientY,
        };
        const currentView = currentViewRef.current;
        applyView({
          zoom: currentView.zoom,
          pan: {
            x: currentView.pan.x + deltaX,
            y: currentView.pan.y + deltaY,
          },
        });
      },
      [applyView],
    );
    const handlePointerUp = useCallback(
      (event: React.PointerEvent<HTMLDivElement>) => {
        const gesture = panGestureRef.current;
        if (!gesture || gesture.pointerId !== event.pointerId) return;
        panGestureRef.current = null;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
        setIsPanning(false);
      },
      [],
    );
  return { handleWheel, handlePointerDown, handlePointerMove, handlePointerUp };
}
