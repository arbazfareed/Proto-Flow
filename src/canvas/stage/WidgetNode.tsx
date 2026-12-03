/** One widget on the canvas. Only redrawn when its own data or position changes. */
import { type SymbolDefinition, type Widget } from "../../project/schema";
import { useStore } from "../../store";
import { renderWidgetShape, type ShapeTool } from "../shapes";
import { type CanvasPoint } from "../snapping";
import Konva from "konva";
import { memo, useMemo, useRef } from "react";
import { Circle, Group, Rect, Text } from "react-konva";
import { THIN_HIT_TARGET } from "./canvasTypes";

export function WidgetNodeView({
  widget,
  selected,
  hovered,
  hoverAccent,
  overflowed,
  parentHighlighted,
  zoom,
  activeTool,
  position,
  onSelect,
  onHover,
  onDragStart,
  onDragMove,
  onDragEnd,
  onDragBound,
  onEdit,
  onContextMenu,
  symbolDefinition,
}: {
  widget: Widget;
  selected: boolean;
  hovered: boolean;
  hoverAccent: string;
  overflowed: boolean;
  parentHighlighted: boolean;
  zoom: number;
  activeTool: ShapeTool | null;
  position: CanvasPoint;
  onSelect: (event: { evt: MouseEvent | TouchEvent }) => void;
  onHover: (hovered: boolean) => void;
  onDragStart: () => void;
  onDragMove: (position: CanvasPoint, altKey: boolean) => void;
  onDragEnd: (position: CanvasPoint) => void;
  onDragBound: (position: CanvasPoint) => CanvasPoint;
  onEdit: () => void;
  onContextMenu: (event: Konva.KonvaEventObject<MouseEvent>) => void;
  symbolDefinition?: SymbolDefinition;
}) {
  const noteTooltipText = widget.notes?.description.slice(0, 100) ||
    widget.notes?.requirementId ||
    widget.notes?.tags.join(", ") ||
    "";
  const noteTooltipWidth = Math.min(
    260 / zoom,
    Math.max(140 / zoom, noteTooltipText.length * 6 / zoom + 12 / zoom),
  );
  return (
    <Group
      id={widget.id}
      x={position.x}
      y={position.y}
      rotation={widget.rotation}
      opacity={widget.opacity}
      visible={widget.visible}
      listening={!widget.locked}
      draggable={!widget.locked && activeTool === null}
      dragBoundFunc={onDragBound}
      onClick={(event) => onSelect(event)}
      onTap={(event) => onSelect(event)}
      onContextMenu={onContextMenu}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      onDblClick={(event) => {
        event.cancelBubble = true;
        onEdit();
      }}
      onDragStart={onDragStart}
      onDragMove={(event) =>
        onDragMove(
          { x: event.target.x(), y: event.target.y() },
          event.evt instanceof MouseEvent && event.evt.altKey,
        )
      }
      onDragEnd={(event) =>
        onDragEnd({ x: event.target.x(), y: event.target.y() })
      }
    >
      {symbolDefinition ? (
        <>
          <Rect
            width={widget.width}
            height={widget.height}
            fill="#000000"
            opacity={0.001}
            stroke="#a78bfa"
            strokeWidth={1 / zoom}
            perfectDrawEnabled={false}
          />
          <Group
            scaleX={widget.width / symbolDefinition.width}
            scaleY={widget.height / symbolDefinition.height}
            listening={false}
          >
            {symbolDefinition.widgets
              .slice()
              .sort((first, second) => first.zIndex - second.zIndex)
              .map((masterWidget) => {
                const symbolOverrides = widget.props.symbolOverrides;
                const overrides: Record<string, unknown> =
                  typeof symbolOverrides === "object" && symbolOverrides !== null &&
                    !Array.isArray(symbolOverrides)
                    ? symbolOverrides as Record<string, unknown>
                    : {};
                const override = overrides[masterWidget.id];
                const overrideRecord: Record<string, unknown> =
                  typeof override === "object" && override !== null && !Array.isArray(override)
                    ? override as Record<string, unknown>
                    : {};
                const overrideProps: Record<string, unknown> =
                  typeof overrideRecord.props === "object" && overrideRecord.props !== null &&
                    !Array.isArray(overrideRecord.props)
                    ? overrideRecord.props as Record<string, unknown>
                    : {};
                const overrideStyle: Record<string, unknown> =
                  typeof overrideRecord.style === "object" && overrideRecord.style !== null &&
                    !Array.isArray(overrideRecord.style)
                    ? overrideRecord.style as Record<string, unknown>
                    : {};
                const renderedWidget =
                  Object.keys(overrideProps).length > 0 || Object.keys(overrideStyle).length > 0
                  ? {
                      ...masterWidget,
                      props: { ...masterWidget.props, ...overrideProps },
                      style: { ...masterWidget.style, ...overrideStyle },
                    }
                  : masterWidget;
                return (
                  <Group
                    key={masterWidget.id}
                    x={masterWidget.x}
                    y={masterWidget.y}
                    rotation={masterWidget.rotation}
                    opacity={masterWidget.opacity}
                    visible={masterWidget.visible}
                    listening={false}
                  >
                    {renderWidgetShape(renderedWidget, false)}
                  </Group>
                );
              })}
          </Group>
        </>
      ) : renderWidgetShape(widget, selected)}
      {(widget.width * zoom < THIN_HIT_TARGET || widget.height * zoom < THIN_HIT_TARGET) && (
        // Thin lines and 1 px shapes get an invisible, finger-sized click area (B90).
        <Rect
          x={Math.min(0, (widget.width - THIN_HIT_TARGET / zoom) / 2)}
          y={Math.min(0, (widget.height - THIN_HIT_TARGET / zoom) / 2)}
          width={Math.max(widget.width, THIN_HIT_TARGET / zoom)}
          height={Math.max(widget.height, THIN_HIT_TARGET / zoom)}
          fill="#000000"
          opacity={0.001}
          perfectDrawEnabled={false}
        />
      )}
      {(selected || hovered || parentHighlighted) && (
        <Rect
          x={-2 / zoom}
          y={-2 / zoom}
          width={widget.width + 4 / zoom}
          height={widget.height + 4 / zoom}
          fillEnabled={false}
          stroke={hovered ? overflowed ? "#ef4444" : hoverAccent : selected ? "#bba5ff" : parentHighlighted ? "#63cf9c" : "#68a7ff"}
          strokeWidth={1 / zoom}
          dash={selected || hovered ? undefined : [4 / zoom, 3 / zoom]}
          listening={false}
          perfectDrawEnabled={false}
        />
      )}
      {widget.notes && (
        <Group listening={false}>
          <Circle
            x={widget.width - 9 / zoom}
            y={-9 / zoom}
            radius={9 / zoom}
            fill={{
              low: "#7196e8",
              medium: "#d5a446",
              high: "#e57945",
              critical: "#e04f59",
            }[widget.notes.priority]}
            stroke="#17181b"
            strokeWidth={1 / zoom}
            perfectDrawEnabled={false}
          />
          <Text
            x={widget.width - 13 / zoom}
            y={-13 / zoom}
            width={8 / zoom}
            height={8 / zoom}
            text="N"
            fontSize={7 / zoom}
            fontStyle="bold"
            fill="#ffffff"
            align="center"
            verticalAlign="middle"
            perfectDrawEnabled={false}
          />
        </Group>
      )}
      {widget.notes && hovered && (
        <Group listening={false} y={widget.height + 5 / zoom}>
          <Rect
            width={noteTooltipWidth}
            height={28 / zoom}
            cornerRadius={4 / zoom}
            fill="#24232b"
            stroke="#7664a7"
            strokeWidth={1 / zoom}
            perfectDrawEnabled={false}
          />
          <Text
            x={6 / zoom}
            y={5 / zoom}
            width={(noteTooltipWidth * zoom - 12) / zoom}
            height={18 / zoom}
            text={noteTooltipText}
            fontSize={10 / zoom}
            fill="#f2eff8"
            ellipsis
            wrap="none"
            perfectDrawEnabled={false}
          />
        </Group>
      )}
    </Group>
  );
}

export type WidgetNodeViewProps = Parameters<typeof WidgetNodeView>[0];

// `hovered` is not passed in: each widget reads its own, so hovering redraws two widgets, not the canvas.
export type WidgetNodeProps = Omit<WidgetNodeViewProps, "hovered">;

// B44: only the widgets that change are drawn again. Dragging used to redraw every widget on the
// screen on every mouse move (about 430 ms per move with 250 widgets in a dev build).
export function widgetNodePropsEqual(a: WidgetNodeViewProps, b: WidgetNodeViewProps): boolean {
  return a.widget === b.widget &&
    a.selected === b.selected &&
    a.hovered === b.hovered &&
    a.hoverAccent === b.hoverAccent &&
    a.overflowed === b.overflowed &&
    a.parentHighlighted === b.parentHighlighted &&
    a.zoom === b.zoom &&
    a.activeTool === b.activeTool &&
    a.position.x === b.position.x &&
    a.position.y === b.position.y &&
    a.symbolDefinition === b.symbolDefinition &&
    a.onSelect === b.onSelect &&
    a.onHover === b.onHover &&
    a.onDragStart === b.onDragStart &&
    a.onDragMove === b.onDragMove &&
    a.onDragEnd === b.onDragEnd &&
    a.onDragBound === b.onDragBound &&
    a.onEdit === b.onEdit &&
    a.onContextMenu === b.onContextMenu;
}

export const MemoWidgetNodeView = memo(WidgetNodeView, widgetNodePropsEqual);

/**
 * The canvas builds new handler functions for every widget on every render, which would defeat
 * the memo above. This wrapper hands the drawn widget handlers that never change and always call
 * the latest ones, so a widget is only drawn again when its own data or position changes.
 */
export function WidgetNode(props: WidgetNodeProps) {
  const hovered = useStore((state) => state.hoveredWidgetId === props.widget.id);
  const latest = useRef(props);
  latest.current = props;
  const handlers = useMemo(
    () => ({
      onSelect: (event: Parameters<WidgetNodeProps["onSelect"]>[0]) => latest.current.onSelect(event),
      onHover: (hovered: boolean) => latest.current.onHover(hovered),
      onDragStart: () => latest.current.onDragStart(),
      onDragMove: (position: CanvasPoint, altKey: boolean) => latest.current.onDragMove(position, altKey),
      onDragEnd: (position: CanvasPoint) => latest.current.onDragEnd(position),
      onDragBound: (position: CanvasPoint) => latest.current.onDragBound(position),
      onEdit: () => latest.current.onEdit(),
      onContextMenu: (event: Konva.KonvaEventObject<MouseEvent>) => latest.current.onContextMenu(event),
    }),
    [],
  );
  return <MemoWidgetNodeView {...props} hovered={hovered} {...handlers} />;
}
