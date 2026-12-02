/** The small toolbar of actions for the current selection. */
import { DEFAULT_DEVICE_PRESET, findDevicePreset, toScreenDevice } from "../../devices/catalog";
import { getDeviceFrameBounds } from "../../devices/frame";
import { useStore } from "../../store";
import { fitCanvasBounds, zoomAroundPointer } from "../navigation";
import { Hand, Maximize2, Minus, MousePointer2, Plus } from "lucide-react";
import type { CanvasPointerContext } from "./useCanvasPointerHandlers";

export function CanvasQuickActions({ ctx }: { ctx: CanvasPointerContext }) {
  const { activeTool, onToolChange, panMode, setPanMode, zoom, applyView, currentViewRef, size, showDeviceFrame } = ctx;
  return (
    <>
      <div className="canvas-zoom-controls" role="group" aria-label="Canvas view controls">
        <button
          className={`icon-button small-icon${!panMode && !activeTool ? " is-active" : ""}`}
          type="button"
          title="Select (V)"
          aria-label="Select tool"
          aria-pressed={!panMode && !activeTool}
          onClick={() => {
            setPanMode(false);
            onToolChange(null);
          }}
        >
          <MousePointer2 size={14} />
        </button>
        <button
          className={`icon-button small-icon${panMode ? " is-active" : ""}`}
          type="button"
          title={panMode ? "Exit hand tool (Esc or V)" : "Hand tool (or hold Space)"}
          aria-label={panMode ? "Exit canvas pan mode" : "Pan canvas"}
          aria-pressed={panMode}
          onClick={() => {
            setPanMode((current) => !current);
            onToolChange(null);
          }}
        >
          <Hand size={14} />
        </button>
        <button
          className="icon-button small-icon"
          title="Zoom out"
          aria-label="Zoom out"
          disabled={zoom <= 0.1}
          onClick={() =>
            applyView(
              zoomAroundPointer(
                currentViewRef.current,
                { x: size.width / 2, y: size.height / 2 },
                zoom - 0.1,
              ),
            )
          }
        >
          <Minus size={14} />
        </button>
        <span className="canvas-zoom-value" aria-live="polite">
          {Math.round(zoom * 100)}%
        </span>
        <button
          className="icon-button small-icon"
          title="Zoom in"
          aria-label="Zoom in"
          disabled={zoom >= 4}
          onClick={() =>
            applyView(
              zoomAroundPointer(
                currentViewRef.current,
                { x: size.width / 2, y: size.height / 2 },
                zoom + 0.1,
              ),
            )
          }
        >
          <Plus size={14} />
        </button>
        <button
          className="icon-button small-icon"
          type="button"
          title="Fit screen"
          aria-label="Fit screen"
          onClick={() => {
            const current = useStore.getState();
            const screen = current.project.screens.find(
              (item) => item.id === current.getActiveScreenId(),
            );
            if (!screen || size.width === 0 || size.height === 0) return;
            const device = screen.device ?? toScreenDevice(DEFAULT_DEVICE_PRESET);
            applyView(
              fitCanvasBounds(
                getDeviceFrameBounds(
                  device,
                  findDevicePreset(device.presetId)?.frameChrome?.bezel ?? 0,
                  showDeviceFrame,
                ),
                size,
                40,
              ),
            );
          }}
        >
          <Maximize2 size={14} />
        </button>
      </div>
    </>
  );
}
