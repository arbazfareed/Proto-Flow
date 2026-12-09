/** The drawing surface: the grid, the device frame, every widget, guides and the selection handles. */
import { DeviceFrame } from "../../devices/DeviceFrame";
import { getWidgetViewportOverflow } from "../../devices/frame";
import { getLayerAccentColor } from "../../layout/layerGrouping";
import { type Widget } from "../../project/schema";
import { useStore } from "../../store";
import { intersectsCanvasViewport } from "../navigation";
import { constrainTransformerBounds } from "../selection";
import { renderWidgetShape } from "../shapes";
import { type CanvasPoint, snapWidgetPosition } from "../snapping";
import { GridLayer, LiveGuideLayer } from "./CanvasOverlays";
import { REPEATER_BLOCKED_LABEL, type WidgetGeometryUpdate } from "./canvasTypes";
import { commitWidgetGeometry, getEffectiveScreenWidgets, withNestedWidgets } from "./canvasWidgets";
import { WidgetNode } from "./WidgetNode";
import { Circle, Group, Layer, Rect, Stage, Text, Transformer } from "react-konva";
import type { CanvasPointerContext } from "./useCanvasPointerHandlers";

export function CanvasStageSurface({ ctx }: { ctx: CanvasPointerContext }) {
  const { activeTool, size, stageRef, pan, zoom, handleWheel, handleShapePointerDown, handleShapePointerMove, handleShapePointerUp, gridSize, gridStyle, gridVisible, activeDevice, activeDevicePreset, screenWidgets, showDeviceFrame, canvasViewportBounds, showSafeArea, statusBarTheme, statusBarTimeMode, showBattery, showSignal, contentLayerRef, renderableWidgets, altHeldRef, snapEnabled, safeAreaBounds, selectedIds, selectedParentWidgetIds, previewPositions, autoLayoutPositions, beginWidgetTextEdit, symbols, handleCanvasWidgetContextMenu, dragStartPositionsRef, dragPrimaryIdRef, dragHistorySnapshotRef, pendingGuidesRef, dragPreviewStartedRef, setPreviewPositions, updateDragDropTargets, setGuides, setDragDropTargetIds, transformerLayerRef, dropContainer, blockedRepeater, transformerRef, transformHistorySnapshotRef, notesOverlay, renderableWidgetIds, selectionDraft, shapeDraft, guideStore } = ctx;
  return (
    <>
      {size.width > 0 && size.height > 0 && (
        <Stage
          ref={stageRef}
          width={size.width}
          height={size.height}
          x={pan.x}
          y={pan.y}
          scaleX={zoom}
          scaleY={zoom}
          onWheel={handleWheel}
          onMouseDown={handleShapePointerDown}
          onMouseMove={handleShapePointerMove}
          onMouseUp={handleShapePointerUp}
          onTouchStart={handleShapePointerDown}
          onTouchMove={handleShapePointerMove}
          onTouchEnd={handleShapePointerUp}
        >
          <GridLayer
            size={size}
            zoom={zoom}
            pan={pan}
            gridSize={gridSize}
            gridStyle={gridStyle}
            visible={gridVisible}
          />
          <DeviceFrame
            device={activeDevice}
            preset={activeDevicePreset}
            widgets={screenWidgets}
            visible={intersectsCanvasViewport(
              {
                x: -(showDeviceFrame ? activeDevicePreset?.frameChrome?.bezel ?? 0 : 0),
                y: -(showDeviceFrame
                  ? Math.max(
                      activeDevicePreset?.frameChrome?.bezel ?? 0,
                      activeDevicePreset?.frameChrome?.notch === "browser" ? 30 : 0,
                    )
                  : 0),
                width: activeDevice.width +
                  (showDeviceFrame ? (activeDevicePreset?.frameChrome?.bezel ?? 0) * 2 : 0),
                height: activeDevice.height +
                  (showDeviceFrame ? (activeDevicePreset?.frameChrome?.bezel ?? 0) * 2 : 0) +
                  (showDeviceFrame && activeDevicePreset?.id.startsWith("macbook-") ? 10 : 0),
              },
              canvasViewportBounds,
            )}
            showFrame={showDeviceFrame}
            showSafeArea={showSafeArea}
            statusBarTheme={statusBarTheme}
            statusBarTimeMode={statusBarTimeMode}
            showBattery={showBattery}
            showSignal={showSignal}
          />
          <Layer
            ref={contentLayerRef}
            clipX={0}
            clipY={0}
            clipWidth={activeDevice.width}
            clipHeight={activeDevice.height}
            visible={renderableWidgets.length > 0}
            perfectDrawEnabled={false}
          >
            {renderableWidgets.map((widget) => {
              const snapPosition = (position: CanvasPoint, altKey = altHeldRef.current) =>
                snapWidgetPosition(
                  {
                    id: widget.id,
                    x: position.x,
                    y: position.y,
                    width: widget.width,
                    height: widget.height,
                  },
                  screenWidgets
                    .filter((sibling) => !useStore.getState().selectedIds.includes(sibling.id))
                    .map((sibling) => ({
                      id: sibling.id,
                      x: sibling.x,
                      y: sibling.y,
                      width: sibling.width,
                      height: sibling.height,
                    })),
                  gridSize,
                  snapEnabled,
                  altKey,
                  safeAreaBounds,
                );
              return (
                <WidgetNode
                  key={widget.id}
                  widget={widget}
                  selected={selectedIds.includes(widget.id)}
                  hoverAccent={getLayerAccentColor(widget)}
                  overflowed={getWidgetViewportOverflow(widget, activeDevice) > 0}
                  parentHighlighted={selectedParentWidgetIds.has(widget.id)}
                  zoom={zoom}
                  activeTool={activeTool}
                  position={
                    previewPositions[widget.id] ??
                    autoLayoutPositions.get(widget.id) ??
                    { x: widget.x, y: widget.y }
                  }
                  onEdit={() => beginWidgetTextEdit(widget)}
                  symbolDefinition={symbols.find((symbol) => symbol.id === widget.symbolId)}
                  onContextMenu={(event) =>
                    handleCanvasWidgetContextMenu(widget.id, event)
                  }
                  onHover={(hovered) =>
                    useStore.getState().setCanvasHoveredWidget(hovered ? widget.id : null)
                  }
                  onSelect={(event) => {
                    if (event.evt instanceof MouseEvent && event.evt.button !== 0) return;
                    if (widget.locked) return;
                    const selected = useStore.getState().selectedIds;
                    if (event.evt.shiftKey) {
                      useStore.getState().select(
                        selected.includes(widget.id)
                          ? selected.filter((id) => id !== widget.id)
                          : [...selected, widget.id],
                      );
                    } else {
                      useStore.getState().select([widget.id]);
                    }
                  }}
                  onDragStart={() => {
                    let current = useStore.getState();
                    if (!current.selectedIds.includes(widget.id)) {
                      current.select([widget.id]);
                      current = useStore.getState();
                    }
                    const selectedMovable = current.selectedIds.filter((id) =>
                      current.project.screens
                        .find((screen) => screen.id === current.getActiveScreenId())
                        ?.widgets.some((item) => item.id === id && !item.locked),
                    );
                    if (!selectedMovable.includes(widget.id)) return;
                    // B4: what is inside a container moves with it.
                    const movableIds = withNestedWidgets(screenWidgets, selectedMovable);
                    const positions = new Map<string, CanvasPoint>();
                    for (const id of movableIds) {
                      const node = stageRef.current?.findOne(`#${id}`);
                      const item = screenWidgets.find((candidate) => candidate.id === id);
                      if (!item) continue;
                      positions.set(id, node ? { x: node.x(), y: node.y() } : { x: item.x, y: item.y });
                    }
                    dragStartPositionsRef.current = positions;
                    dragPrimaryIdRef.current = widget.id;
                    dragHistorySnapshotRef.current = current.project;
                    current.pushHistory(current.project);
                  }}
                  onDragBound={(position) => {
                    const stageTransform = stageRef.current?.getAbsoluteTransform();
                    if (!stageTransform) return position;
                    const stagePosition = stageTransform
                      .copy()
                      .invert()
                      .point(position);
                    const result = snapPosition(stagePosition);
                    pendingGuidesRef.current = result.guides;
                    return stageTransform.point(result.position);
                  }}
                  onDragMove={(position, altKey) => {
                    const starts = dragStartPositionsRef.current;
                    const primaryStart = starts?.get(widget.id);
                    if (starts && primaryStart && dragPrimaryIdRef.current === widget.id) {
                      const delta = {
                        x: position.x - primaryStart.x,
                        y: position.y - primaryStart.y,
                      };
                      const nextPositions: Record<string, CanvasPoint> = {};
                      for (const [id, start] of starts) {
                        const next = { x: start.x + delta.x, y: start.y + delta.y };
                        nextPositions[id] = next;
                        if (id === widget.id) continue;
                        stageRef.current?.findOne(`#${id}`)?.position(next);
                      }
                      // B44: React only needs to know a drag has started. The nodes are moved
                      // directly, so no per-move state update (and no redraw of every widget).
                      if (!dragPreviewStartedRef.current) {
                        dragPreviewStartedRef.current = true;
                        setPreviewPositions(nextPositions);
                      }
                      updateDragDropTargets(
                        { ...widget, x: position.x, y: position.y },
                        new Set(starts.keys()),
                      );
                    } else {
                      setPreviewPositions((current) => ({
                        ...current,
                        [widget.id]: position,
                      }));
                      updateDragDropTargets(
                        { ...widget, x: position.x, y: position.y },
                        new Set([widget.id]),
                      );
                    }
                    setGuides(altKey ? [] : pendingGuidesRef.current);
                  }}
                  onDragEnd={() => {
                    const starts = dragStartPositionsRef.current;
                    const snapshot = dragHistorySnapshotRef.current ?? undefined;
                    const updates: WidgetGeometryUpdate[] = [];
                    if (starts) {
                      for (const id of starts.keys()) {
                        const node = stageRef.current?.findOne(`#${id}`);
                        if (node) updates.push({ id, x: node.x(), y: node.y() });
                      }
                    }
                    commitWidgetGeometry(updates, snapshot);
                    dragStartPositionsRef.current = null;
                    dragPrimaryIdRef.current = null;
                    dragHistorySnapshotRef.current = null;
                    dragPreviewStartedRef.current = false;
                    setPreviewPositions({});
                    setDragDropTargetIds({});
                    setGuides([]);
                  }}
                />
              );
            })}
          </Layer>
          <Layer ref={transformerLayerRef} perfectDrawEnabled={false}>
            {dropContainer && (
              <Rect
                name="drop-container-highlight"
                x={dropContainer.x}
                y={dropContainer.y}
                width={dropContainer.width}
                height={dropContainer.height}
                rotation={dropContainer.rotation ?? 0}
                stroke="#2f80ed"
                strokeWidth={2 / zoom}
                dash={[6 / zoom, 4 / zoom]}
                fill="rgba(47, 128, 237, 0.06)"
                listening={false}
                perfectDrawEnabled={false}
              />
            )}
            {blockedRepeater && (
              <Group
                name="drop-repeater-blocked"
                x={blockedRepeater.x}
                y={blockedRepeater.y}
                rotation={blockedRepeater.rotation ?? 0}
                listening={false}
              >
                <Rect
                  width={blockedRepeater.width}
                  height={blockedRepeater.height}
                  stroke="#d97706"
                  strokeWidth={2 / zoom}
                  dash={[6 / zoom, 4 / zoom]}
                  fill="rgba(217, 119, 6, 0.06)"
                  perfectDrawEnabled={false}
                />
                <Rect
                  x={6 / zoom}
                  y={6 / zoom}
                  width={(REPEATER_BLOCKED_LABEL.length * 5.6 + 12) / zoom}
                  height={20 / zoom}
                  fill="#fff7e6"
                  stroke="#d97706"
                  strokeWidth={1 / zoom}
                  cornerRadius={3 / zoom}
                  perfectDrawEnabled={false}
                />
                <Text
                  x={12 / zoom}
                  y={11 / zoom}
                  text={REPEATER_BLOCKED_LABEL}
                  fontSize={11 / zoom}
                  fill="#7c4a03"
                  perfectDrawEnabled={false}
                />
              </Group>
            )}
            <Transformer
              ref={transformerRef}
              enabledAnchors={[
                "top-left",
                "top-center",
                "top-right",
                "middle-left",
                "middle-right",
                "bottom-left",
                "bottom-center",
                "bottom-right",
              ]}
              rotateEnabled
              rotateAnchorOffset={30}
              rotationSnapTolerance={5}
              keepRatio={false}
              shiftBehavior="default"
              anchorSize={7}
              anchorCornerRadius={2}
              anchorFill="#ffffff"
              anchorStroke="#9a7cf4"
              anchorStrokeWidth={1}
              borderStroke="#9a7cf4"
              borderStrokeWidth={1}
              boundBoxFunc={(oldBox, newBox) =>
                constrainTransformerBounds(oldBox, newBox) === oldBox
                  ? oldBox
                  : newBox
              }
              onTransformStart={() => {
                const current = useStore.getState();
                current.clearGeometryPreview();
                transformHistorySnapshotRef.current = current.project;
                current.pushHistory(current.project);
              }}
              onTransform={() => {
                const current = useStore.getState();
                const screen = current.project.screens.find(
                  (item) => item.id === current.getActiveScreenId(),
                );
                const widgets = screen
                  ? getEffectiveScreenWidgets(screen, current.activeBreakpointId, current.activeRepeaterEdit).filter(
                      (item) =>
                        current.selectedIds.includes(item.id) &&
                        !item.locked &&
                        item.visible,
                    )
                  : [];
                const preview: Record<
                  string,
                  Pick<Widget, "x" | "y" | "width" | "height" | "rotation">
                > = {};
                for (const item of widgets) {
                  const node = stageRef.current?.findOne(`#${item.id}`);
                  if (!node) continue;
                  preview[item.id] = {
                    x: node.x(),
                    y: node.y(),
                    width: Math.max(1, item.width * Math.abs(node.scaleX())),
                    height: Math.max(1, item.height * Math.abs(node.scaleY())),
                    rotation: node.rotation(),
                  };
                }
                current.setGeometryPreview(preview);
              }}
              onTransformEnd={() => {
                const snapshot = transformHistorySnapshotRef.current ?? undefined;
                const current = useStore.getState();
                const screen = current.project.screens.find(
                  (item) => item.id === current.getActiveScreenId(),
                );
                const selected = screen
                  ? getEffectiveScreenWidgets(screen, current.activeBreakpointId, current.activeRepeaterEdit).filter(
                    (item) => current.selectedIds.includes(item.id) && !item.locked && item.visible,
                  )
                  : [];
                const updates: WidgetGeometryUpdate[] = [];
                for (const item of selected) {
                  const node = stageRef.current?.findOne(`#${item.id}`);
                  if (!node) continue;
                  const scaleX = node.scaleX();
                  const scaleY = node.scaleY();
                  updates.push({
                    id: item.id,
                    x: node.x(),
                    y: node.y(),
                    width: Math.max(1, item.width * Math.abs(scaleX)),
                    height: Math.max(1, item.height * Math.abs(scaleY)),
                    rotation: node.rotation(),
                  });
                  node.scale({ x: 1, y: 1 });
                }
                commitWidgetGeometry(updates, snapshot);
                current.clearGeometryPreview();
                transformHistorySnapshotRef.current = null;
              }}
              perfectDrawEnabled={false}
            />
          </Layer>
          {notesOverlay && (
            <Layer>
              {screenWidgets.filter((widget) =>
                widget.notes && renderableWidgetIds.has(widget.id),
              ).map((widget) => {
                const priorityColor = {
                  low: "#7196e8",
                  medium: "#d5a446",
                  high: "#e57945",
                  critical: "#e04f59",
                }[widget.notes!.priority];
                return (
                  <Group
                    key={`note-pin-${widget.id}`}
                    x={widget.x + widget.width - 8}
                    y={widget.y - 10}
                    onClick={() => {
                      const state = useStore.getState();
                      state.select([widget.id]);
                      state.setInspectorTab("notes");
                    }}
                    onTap={() => {
                      const state = useStore.getState();
                      state.select([widget.id]);
                      state.setInspectorTab("notes");
                    }}
                  >
                    <Circle
                      radius={11}
                      fill={priorityColor}
                      stroke="#fff"
                      strokeWidth={1}
                      shadowColor="#000"
                      shadowBlur={4}
                      shadowOpacity={0.35}
                    />
                    <Text
                      x={-7}
                      y={-7}
                      width={14}
                      height={14}
                      text="N"
                      fontSize={10}
                      fontStyle="bold"
                      fill="#fff"
                      align="center"
                      verticalAlign="middle"
                      listening={false}
                    />
                  </Group>
                );
              })}
            </Layer>
          )}
          {selectionDraft && (
            <Layer listening={false} perfectDrawEnabled={false}>
              <Rect
                x={Math.min(selectionDraft.start.x, selectionDraft.current.x)}
                y={Math.min(selectionDraft.start.y, selectionDraft.current.y)}
                width={Math.abs(selectionDraft.current.x - selectionDraft.start.x)}
                height={Math.abs(selectionDraft.current.y - selectionDraft.start.y)}
                fill="#9a7cf4"
                opacity={0.12}
                stroke="#a98df5"
                strokeWidth={1 / zoom}
                listening={false}
                perfectDrawEnabled={false}
              />
            </Layer>
          )}
          {shapeDraft && (
            <Layer listening={false} perfectDrawEnabled={false}>
              <Group
                x={shapeDraft.preview.x}
                y={shapeDraft.preview.y}
                opacity={0.55}
                listening={false}
              >
                {renderWidgetShape(shapeDraft.preview, false)}
              </Group>
            </Layer>
          )}
          <LiveGuideLayer store={guideStore} size={size} zoom={zoom} pan={pan} />
        </Stage>
      )}
    </>
  );
}
