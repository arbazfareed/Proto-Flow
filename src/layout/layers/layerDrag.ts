/** Starting a drag of a layer or a screen from the Layers panel. */
import { LAYER_DRAG_MIME, serializeLayerDragPayload, setActiveLayerDragPayload } from "../../project/layerDrag";
import { type Screen, type Widget } from "../../project/schema";
import { type DragEvent } from "react";

export function beginLayerDrag(
  event: DragEvent<HTMLElement>,
  widgets: Widget[],
  label: string,
): void {
  if (widgets.length === 0) return;
  const payload = {
    version: 1 as const,
    kind: "widgets" as const,
    widgetIds: widgets.map((widget) => widget.id),
  };
  setActiveLayerDragPayload(payload);
  event.dataTransfer.effectAllowed = "copyMove";
  event.dataTransfer.setData(
    LAYER_DRAG_MIME,
    serializeLayerDragPayload(payload),
  );
  event.dataTransfer.setData("text/plain", label);

  const ghost = document.createElement("div");
  Object.assign(ghost.style, {
    position: "fixed",
    left: "-10000px",
    top: "0",
    display: "flex",
    alignItems: "center",
    gap: "8px",
    minWidth: "120px",
    padding: "8px",
    border: "1px solid #625486",
    borderRadius: "7px",
    color: "#f0edf7",
    background: "#24222c",
    font: "12px sans-serif",
    opacity: "0.6",
    pointerEvents: "none",
  });
  const sourceIcon =
    event.currentTarget.querySelector<SVGElement>(".layer-select > svg") ??
    event.currentTarget.querySelector<SVGElement>(".layer-group-row > svg");
  if (sourceIcon) {
    const icon = sourceIcon.cloneNode(true) as SVGElement;
    Object.assign(icon.style, { width: "24px", height: "24px", flex: "0 0 24px" });
    ghost.append(icon);
  } else {
    const placeholder = document.createElement("span");
    Object.assign(placeholder.style, {
      display: "grid",
      width: "64px",
      height: "64px",
      placeItems: "center",
      border: "1px solid #625486",
      borderRadius: "4px",
    });
    placeholder.textContent = "PF";
    ghost.append(placeholder);
  }
  const caption = document.createElement("span");
  caption.textContent = `${label} · ${widgets.length} item${widgets.length === 1 ? "" : "s"}`;
  ghost.append(caption);
  document.body.append(ghost);
  event.dataTransfer.setDragImage(ghost, 34, 34);
  window.setTimeout(() => ghost.remove(), 1200);
}

export function beginScreenDrag(event: DragEvent<HTMLElement>, screen: Screen): void {
  setActiveLayerDragPayload({ version: 1, kind: "screen", screenId: screen.id });
  event.dataTransfer.effectAllowed = "copyMove";
  event.dataTransfer.setData(
    LAYER_DRAG_MIME,
    serializeLayerDragPayload({ version: 1, kind: "screen", screenId: screen.id }),
  );
  event.dataTransfer.setData("text/plain", screen.name);
  const ghost = document.createElement("div");
  Object.assign(ghost.style, {
    position: "fixed",
    left: "-10000px",
    top: "0",
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "8px",
    border: "1px solid #625486",
    borderRadius: "7px",
    color: "#f0edf7",
    background: "#24222c",
    font: "12px sans-serif",
    opacity: "0.6",
    pointerEvents: "none",
  });
  const sourceThumbnail =
    event.currentTarget.querySelector<HTMLImageElement>(".screen-thumbnail img");
  if (sourceThumbnail) {
    const preview = sourceThumbnail.cloneNode() as HTMLImageElement;
    Object.assign(preview.style, {
      width: "64px",
      height: "40px",
      objectFit: "contain",
      border: "1px solid #625486",
      borderRadius: "4px",
    });
    ghost.append(preview);
  }
  ghost.append(document.createTextNode(screen.name));
  document.body.append(ghost);
  event.dataTransfer.setDragImage(ghost, 34, 34);
  window.setTimeout(() => ghost.remove(), 1200);
}
