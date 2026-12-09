/** The highlight shown while something is dragged over the canvas. */
import { isWidgetContainer } from "../../project/layers";
import { worldToScreen } from "../navigation";
import { getShapeToolDefinition } from "../shapeTools";
import { FolderOpen } from "lucide-react";
import type { CanvasPointerContext } from "./useCanvasPointerHandlers";

export function CanvasDropFeedback({ ctx }: { ctx: CanvasPointerContext }) {
  const { canvasDropFeedback, screenWidgets, zoom, pan } = ctx;
  return (
    <>
      {canvasDropFeedback && (
        <>
          {(() => {
            const target = screenWidgets.find((widget) => widget.id === canvasDropFeedback.targetId);
            if (!target) return null;
            const position = worldToScreen(target, { zoom, pan });
            return (
              <div
                className="canvas-drop-target"
                data-testid="canvas-drop-target"
                style={{
                  left: position.x,
                  top: position.y,
                  width: target.width * zoom,
                  height: target.height * zoom,
                }}
              />
            );
          })()}
          <div
            className="canvas-drop-insertion"
            aria-hidden="true"
            style={{ left: canvasDropFeedback.x, top: canvasDropFeedback.y }}
          />
          <div
            className="canvas-drop-preview"
            data-testid="canvas-drop-preview"
            style={{ left: canvasDropFeedback.x + 12, top: canvasDropFeedback.y + 12 }}
          >
            <span className="canvas-drop-thumbnail">
              {canvasDropFeedback.elementTool ? (
                (() => {
                  const DropIcon = getShapeToolDefinition(canvasDropFeedback.elementTool)?.icon;
                  return DropIcon ? <DropIcon size={18} /> : <FolderOpen size={18} />;
                })()
              ) : canvasDropFeedback.itemCount > 1 ? (
                `+${canvasDropFeedback.itemCount}`
              ) : (
                <FolderOpen size={18} />
              )}
            </span>
            <span>
              {canvasDropFeedback.elementTool && canvasDropFeedback.targetId &&
              canvasDropFeedback.targetType &&
              isWidgetContainer({ type: canvasDropFeedback.targetType })
                ? `Add ${canvasDropFeedback.label} to ${canvasDropFeedback.targetType}`
                : canvasDropFeedback.elementTool
                ? `Create ${canvasDropFeedback.label}`
                : canvasDropFeedback.targetType &&
              ["group", "frame", "panel", "dynamic-panel", "dynamicPanel", "repeater", "card", "modal", "overlay"].includes(canvasDropFeedback.targetType)
                ? `Add to ${canvasDropFeedback.targetType}`
                : canvasDropFeedback.targetId
                  ? "Replace widget"
                  : `Create ${canvasDropFeedback.label}`}
              {canvasDropFeedback.itemCount > 1 ? ` · ${canvasDropFeedback.itemCount} layers` : ""}
            </span>
          </div>
        </>
      )}
    </>
  );
}
