import { SymbolNameDialog } from "../layout/SymbolNameDialog";
import { LAYER_DRAG_MIME } from "../project/layerDrag";
import { ELEMENT_DRAG_MIME } from "./elementDrag";
import { CanvasPerformanceOverlay } from "./stage/CanvasOverlays";
import { isTauri } from "@tauri-apps/api/core";
import { ArrowDownToLine, FolderOpen, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { CanvasStageProps } from "./stage/canvasTypes";
import { useCanvasState } from "./stage/useCanvasState";
import { useCanvasDerived } from "./stage/useCanvasDerived";
import { useCanvasViewport } from "./stage/useCanvasViewport";
import { useCanvasWidgetCreation } from "./stage/useCanvasWidgetCreation";
import { useCanvasTextEditing } from "./stage/useCanvasTextEditing";
import { useCanvasDropHandling } from "./stage/useCanvasDropHandling";
import { useCanvasDrawing } from "./stage/useCanvasDrawing";
import { useCanvasSelectionActions } from "./stage/useCanvasSelectionActions";
import { useCanvasShortcuts } from "./stage/useCanvasShortcuts";
import { useCanvasEffects } from "./stage/useCanvasEffects";
import { useCanvasPointerHandlers } from "./stage/useCanvasPointerHandlers";
import { CanvasImageUrlDialog } from "./stage/CanvasImageUrlDialog";
import { CanvasDropFeedback } from "./stage/CanvasDropFeedback";
import { CanvasStageSurface } from "./stage/CanvasStageSurface";
import { CanvasWarnings } from "./stage/CanvasWarnings";
import { CanvasSelectionBox } from "./stage/CanvasSelectionBox";
import { CanvasTextEditor } from "./stage/CanvasTextEditor";
import { CanvasQuickActions } from "./stage/CanvasQuickActions";
import { CanvasSymbolDialogs } from "./stage/CanvasSymbolDialogs";
import { CanvasContextMenu } from "./stage/CanvasContextMenu";

export function CanvasStage(props: CanvasStageProps) {
  const ctx1 = { ...props, ...useCanvasState(props) };
  const ctx2 = { ...ctx1, ...useCanvasDerived(ctx1) };
  const ctx3 = { ...ctx2, ...useCanvasViewport(ctx2) };
  const ctx4 = { ...ctx3, ...useCanvasWidgetCreation(ctx3) };
  const ctx5 = { ...ctx4, ...useCanvasTextEditing(ctx4) };
  const ctx6 = { ...ctx5, ...useCanvasDropHandling(ctx5) };
  const ctx7 = { ...ctx6, ...useCanvasDrawing(ctx6) };
  const ctx8 = { ...ctx7, ...useCanvasSelectionActions(ctx7) };
  useCanvasShortcuts(ctx8);
  useCanvasEffects(ctx8);
  const ctx9 = { ...ctx8, ...useCanvasPointerHandlers(ctx8) };
  const [dismissedEmptyStateKey, setDismissedEmptyStateKey] = useState<string | null>(null);
  const emptyStateKey = `${ctx9.project.id}:${ctx9.activeScreen?.id ?? ""}`;
  useEffect(() => {
    if (ctx9.screenWidgets.length > 0) setDismissedEmptyStateKey(null);
  }, [ctx9.screenWidgets.length]);
  const { activeTool, onSaveAs, onOpen, onOpenPalette, surfaceRef, spacePressed, panMode, isPanning, zoom, pan, handlePointerDown, handlePointerMove, handlePointerUp, setCanvasContextMenu, updateCanvasDropFeedback, handleLayerDrop, handleElementDrop, clearCanvasDropFeedback, getWorldPositionFromClient, lastPointerWorldRef, handleImageFiles, imageInputRef, imageTargetRef, screenWidgets, activeDevice, culledNodeCount, activePanelCount, repeaterRowCount, showDeviceFrame, symbolNameDialog, setSymbolNameDialog, createSymbolFromSelection } = ctx9;

  return (
    <div
      ref={surfaceRef}
      className={`canvas-stage-surface${spacePressed || panMode ? " is-space-ready" : ""}${panMode ? " is-pan-mode" : ""}${isPanning ? " is-panning" : ""}${activeTool ? " is-drawing" : ""}`}
      data-canvas-zoom={zoom}
      data-canvas-pan-x={pan.x}
      data-canvas-pan-y={pan.y}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onLostPointerCapture={handlePointerUp}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setCanvasContextMenu({ x: event.clientX, y: event.clientY });
      }}
      onAuxClick={(event) => {
        if (event.button === 1) event.preventDefault();
      }}
      onDragOver={(event) => {
        if (
          event.dataTransfer.types.includes(LAYER_DRAG_MIME) ||
          event.dataTransfer.types.includes(ELEMENT_DRAG_MIME)
        ) {
          event.preventDefault();
          event.dataTransfer.dropEffect = event.dataTransfer.types.includes(LAYER_DRAG_MIME) &&
            (event.ctrlKey || event.metaKey)
            ? "none"
            : "copy";
          updateCanvasDropFeedback(event);
          return;
        }
        if (!isTauri() && event.dataTransfer.types.includes("Files")) {
          event.preventDefault();
        }
      }}
      onDrop={(event) => {
        if (handleLayerDrop(event)) return;
        if (handleElementDrop(event)) return;
        clearCanvasDropFeedback();
        if (isTauri() || event.dataTransfer.files.length === 0) return;
        event.preventDefault();
        const position = getWorldPositionFromClient(event.clientX, event.clientY);
        lastPointerWorldRef.current = position;
        void handleImageFiles(Array.from(event.dataTransfer.files), position);
      }}
    >

        <CanvasImageUrlDialog ctx={ctx9} />

        <CanvasDropFeedback ctx={ctx9} />
      <input
        ref={imageInputRef}
        className="canvas-image-file-input"
        type="file"
        accept="image/*,.svg"
        multiple
        aria-label="Choose an image file"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          const targetId = imageTargetRef.current;
          imageTargetRef.current = null;
          if (files.length === 0) return;
          const target = targetId
            ? screenWidgets.find((widget) => widget.id === targetId)
            : undefined;
          const position = target
            ? { x: target.x, y: target.y }
            : {
                x: Math.max(0, (activeDevice.width - 200) / 2),
                y: Math.max(0, (activeDevice.height - 200) / 2),
              };
          void handleImageFiles(files, position, targetId);
        }}
      />

        <CanvasStageSurface ctx={ctx9} />
      {import.meta.env.DEV && (
        <CanvasPerformanceOverlay
          nodeCount={screenWidgets.length}
          culledNodeCount={culledNodeCount}
          activePanelCount={activePanelCount}
          repeaterRowCount={repeaterRowCount}
        />
      )}

        <CanvasWarnings ctx={ctx9} />

        <CanvasSelectionBox ctx={ctx9} />
      {screenWidgets.length === 0 && dismissedEmptyStateKey !== emptyStateKey && (
        <div className={`canvas-empty-state${showDeviceFrame ? " is-over-device" : ""}`}>
          <button
            type="button"
            className="icon-button small-icon canvas-empty-dismiss"
            aria-label="Dismiss empty canvas message"
            title="Dismiss"
            onClick={() => setDismissedEmptyStateKey(emptyStateKey)}
          >
            <X size={15} aria-hidden="true" />
          </button>
          <div className="empty-icon-wrap"><span className="empty-canvas-mark">PF</span></div>
          <span className="eyebrow">YOUR CANVAS IS READY</span>
          <h1>A little room to think.</h1>
          <p>Choose a shape tool above to start your prototype, or open an existing project.</p>
          <div className="canvas-empty-actions">
            <button className="button button-primary" onClick={onSaveAs}><ArrowDownToLine size={15} /> Save your project</button>
            <button className="button button-secondary" onClick={onOpen}><FolderOpen size={15} /> Open a project</button>
          </div>
          <div className="empty-shortcut"><span>Press</span> <button className="shortcut-link" onClick={onOpenPalette}>Ctrl K</button> <span>to see all actions</span></div>
        </div>
      )}

        <CanvasTextEditor ctx={ctx9} />
      {panMode && (
        <div className="canvas-pan-hint" role="status">
          Hand tool · press Esc or V to exit · hold Space to pan anytime
        </div>
      )}

        <CanvasQuickActions ctx={ctx9} />
      {symbolNameDialog !== null && (
        <SymbolNameDialog
          defaultName={symbolNameDialog}
          onCancel={() => setSymbolNameDialog(null)}
          onSubmit={createSymbolFromSelection}
        />
      )}

        <CanvasSymbolDialogs ctx={ctx9} />

        <CanvasContextMenu ctx={ctx9} />
    </div>
  );
}
