/** The box and label drawn around a selection of several widgets. */
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalDistributeCenter, AlignStartHorizontal, AlignStartVertical, AlignVerticalDistributeCenter, StretchHorizontal, StretchVertical } from "lucide-react";
import type { CanvasPointerContext } from "./useCanvasPointerHandlers";

export function CanvasSelectionBox({ ctx }: { ctx: CanvasPointerContext }) {
  const { selectionBounds, selectedWidgets, size, pan, zoom, applySelectionOperation } = ctx;
  return (
    <>
      {selectionBounds && selectedWidgets.length > 1 && (
        <div
          className="selection-actions"
          role="toolbar"
          aria-label="Selection alignment tools"
          style={{
            left: Math.max(12, Math.min(size.width - 12, pan.x + (selectionBounds.x + selectionBounds.width / 2) * zoom)),
            top: Math.max(8, pan.y + selectionBounds.y * zoom - 46),
          }}
        >
          {([
            ["align-left", "Align left", AlignStartVertical],
            ["align-center", "Align horizontal centers", AlignCenterVertical],
            ["align-right", "Align right", AlignEndVertical],
            ["align-top", "Align top", AlignStartHorizontal],
            ["align-middle", "Align vertical centers", AlignCenterHorizontal],
            ["align-bottom", "Align bottom", AlignEndHorizontal],
            ["distribute-horizontal", "Distribute horizontally", AlignHorizontalDistributeCenter],
            ["distribute-vertical", "Distribute vertically", AlignVerticalDistributeCenter],
            ["match-width", "Match width", StretchHorizontal],
            ["match-height", "Match height", StretchVertical],
          ] as const).map(([operation, title, Icon]) => (
            <button
              key={operation}
              className="selection-action"
              type="button"
              aria-label={title}
              title={title}
              disabled={
                selectedWidgets.filter((widget) => !widget.locked).length < 2 ||
                (operation.startsWith("distribute-") &&
                  selectedWidgets.filter((widget) => !widget.locked).length < 3)
              }
              onClick={() => applySelectionOperation(operation)}
            >
              <Icon size={15} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </>
  );
}
