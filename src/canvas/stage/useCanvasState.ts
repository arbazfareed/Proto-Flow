/** The canvas's refs, state and the project values it reads from the store. */
import { type Project, type Widget } from "../../project/schema";
import { useStore } from "../../store";
import { createGuideStore } from "../dragPerformance";
import { type ShapeTool } from "../shapes";
import { type CanvasGuide, type CanvasPoint } from "../snapping";
import { type CanvasDropFeedback, type CanvasSize, type EditableWidgetText, type PendingView, type SelectionDraft, type ShapeDraft } from "./canvasTypes";
import Konva from "konva";
import { type Layer as KonvaLayer } from "konva/lib/Layer";
import { type Stage as KonvaStage } from "konva/lib/Stage";
import { useMemo, useRef, useState } from "react";
import type { CanvasStageProps } from "./canvasTypes";

export type CanvasStateContext = CanvasStageProps & ReturnType<typeof useCanvasState>;

export function useCanvasState(ctx: CanvasStageProps) {
  const { activeTool } = ctx;
    const surfaceRef = useRef<HTMLDivElement>(null);
    const stageRef = useRef<KonvaStage>(null);
    const contentLayerRef = useRef<KonvaLayer>(null);
    const transformerLayerRef = useRef<KonvaLayer>(null);
    const transformerRef = useRef<Konva.Transformer>(null);
    const imageInputRef = useRef<HTMLInputElement>(null);
    const textEditorRef = useRef<HTMLTextAreaElement>(null);
    // How the inline editor places the caret when it opens: select everything so typing
    // replaces the placeholder, or put the caret at the end after a typed first letter.
    const editorOpenSelectionRef = useRef<"all" | "end">("all");
    const pendingNewTextEditRef = useRef<string | null>(null);
    // Letters typed between drawing a text widget and its editor opening (one render later).
    const pendingTypedTextRef = useRef("");
    const pendingEditRequestedRef = useRef<string | null>(null);
    const imageTargetRef = useRef<string | null>(null);
    const cancelEditRef = useRef(false);
    const panGestureRef = useRef<{ pointerId: number; x: number; y: number } | null>(
      null,
    );
    const spacePressedRef = useRef(false);
    const currentViewRef = useRef<PendingView>({
      zoom: useStore.getState().zoom,
      pan: useStore.getState().pan,
    });
    const pendingViewRef = useRef<PendingView | null>(null);
    const animationFrameRef = useRef<number | null>(null);
    const dragFeedbackFrameRef = useRef<number | null>(null);
    const pendingDragFeedbackRef = useRef<CanvasDropFeedback | null>(null);
    const [size, setSize] = useState<CanvasSize>({ width: 0, height: 0 });
    const [spacePressed, setSpacePressed] = useState(false);
    const [panMode, setPanMode] = useState(false);
    const panModeRef = useRef(false);
    const [isPanning, setIsPanning] = useState(false);
    const [previewPositions, setPreviewPositions] = useState<Record<string, CanvasPoint>>({});
    const guideStore = useMemo(createGuideStore, []);
    const setGuides = guideStore.set;
    const [dragDropTargetIds, setDragDropTargetIds] = useState<{ containerId?: string; blockedRepeaterId?: string }>({});
    const [shapeDraft, setShapeDraft] = useState<ShapeDraft | null>(null);
    const [selectionDraft, setSelectionDraft] = useState<SelectionDraft | null>(null);
    const [canvasDropFeedback, setCanvasDropFeedback] = useState<CanvasDropFeedback | null>(null);
    const [canvasContextMenu, setCanvasContextMenu] = useState<{ x: number; y: number } | null>(null);
    const [symbolNameDialog, setSymbolNameDialog] = useState<string | null>(null);
    const [symbolTextOverrideDialog, setSymbolTextOverrideDialog] = useState<{
      instance: Widget;
      masterWidget: Widget;
      property: "text" | "label";
    } | null>(null);
    const [imageUrlDialogOpen, setImageUrlDialogOpen] = useState(false);
    const [imageUrlDraft, setImageUrlDraft] = useState("");
    const [imageUrlLoading, setImageUrlLoading] = useState(false);
    const [editing, setEditing] = useState<{
      widgetId: string;
      key: EditableWidgetText["key"];
      value: string;
    } | null>(null);
    const [editValue, setEditValue] = useState("");
    const [editCursor, setEditCursor] = useState(0);
    const [variableSuggestionIndex, setVariableSuggestionIndex] = useState(0);
    const altHeldRef = useRef(false);
    const pendingGuidesRef = useRef<CanvasGuide[]>([]);
    const dragStartPositionsRef = useRef<Map<string, CanvasPoint> | null>(null);
    const dragPreviewStartedRef = useRef(false);
    const dragPrimaryIdRef = useRef<string | null>(null);
    const dragHistorySnapshotRef = useRef<Project | null>(null);
    const transformHistorySnapshotRef = useRef<Project | null>(null);
    const guideTimerRef = useRef<number | null>(null);
    const lastFitKeyRef = useRef("");
    const activeToolRef = useRef<ShapeTool | null>(activeTool);
    const lastPointerWorldRef = useRef<CanvasPoint>({ x: 0, y: 0 });
    const pasteOffsetRef = useRef(0);
    const zoom = useStore((state) => state.zoom);
    const pan = useStore((state) => state.pan);
    const gridSize = useStore((state) => state.gridSize);
    const gridStyle = useStore((state) => state.gridStyle);
    const gridVisible = useStore((state) => state.gridVisible);
    const snapEnabled = useStore((state) => state.snapEnabled);
    const showDeviceFrame = useStore((state) => state.showDeviceFrame);
    const showSafeArea = useStore((state) => state.showSafeArea);
    const statusBarTheme = useStore((state) => state.statusBarTheme);
    const statusBarTimeMode = useStore((state) => state.statusBarTimeMode);
    const showBattery = useStore((state) => state.showBattery);
    const showSignal = useStore((state) => state.showSignal);
    const notesOverlay = useStore((state) => state.notesOverlay);
    const activeScreen = useStore((state) =>
      state.project.screens.find((screen) => screen.id === state.getActiveScreenId()),
    );
    const project = useStore((state) => state.project);
    const symbols = useStore((state) => state.project.symbols);
    const activeBreakpointId = useStore((state) => state.activeBreakpointId);
    const activeRepeaterEdit = useStore((state) => state.activeRepeaterEdit);
    const selectedIds = useStore((state) => state.selectedIds);
  return { surfaceRef, stageRef, contentLayerRef, transformerLayerRef, transformerRef, imageInputRef, textEditorRef, editorOpenSelectionRef, pendingNewTextEditRef, pendingTypedTextRef, pendingEditRequestedRef, imageTargetRef, cancelEditRef, panGestureRef, spacePressedRef, currentViewRef, pendingViewRef, animationFrameRef, dragFeedbackFrameRef, pendingDragFeedbackRef, size, setSize, spacePressed, setSpacePressed, panMode, setPanMode, panModeRef, isPanning, setIsPanning, previewPositions, setPreviewPositions, guideStore, setGuides, dragDropTargetIds, setDragDropTargetIds, shapeDraft, setShapeDraft, selectionDraft, setSelectionDraft, canvasDropFeedback, setCanvasDropFeedback, canvasContextMenu, setCanvasContextMenu, symbolNameDialog, setSymbolNameDialog, symbolTextOverrideDialog, setSymbolTextOverrideDialog, imageUrlDialogOpen, setImageUrlDialogOpen, imageUrlDraft, setImageUrlDraft, imageUrlLoading, setImageUrlLoading, editing, setEditing, editValue, setEditValue, editCursor, setEditCursor, variableSuggestionIndex, setVariableSuggestionIndex, altHeldRef, pendingGuidesRef, dragStartPositionsRef, dragPreviewStartedRef, dragPrimaryIdRef, dragHistorySnapshotRef, transformHistorySnapshotRef, guideTimerRef, lastFitKeyRef, activeToolRef, lastPointerWorldRef, pasteOffsetRef, zoom, pan, gridSize, gridStyle, gridVisible, snapEnabled, showDeviceFrame, showSafeArea, statusBarTheme, statusBarTimeMode, showBattery, showSignal, notesOverlay, activeScreen, project, symbols, activeBreakpointId, activeRepeaterEdit, selectedIds };
}
