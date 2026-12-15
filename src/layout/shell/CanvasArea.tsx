import { getShapeToolDefinition, type ShapeTool } from "../../canvas/shapeTools";
import { DEFAULT_DEVICE_PRESET, toScreenDevice } from "../../devices/catalog";
import { rotateDevice, rotateWidgetForDevice, widgetOverflowsDevice } from "../../devices/frame";
import { ScreenDevice } from "../../devices/types";
import { trackEvent } from "../../diagnostics/observability";
import { HelpLink } from "../../help/HelpLink";
import { useStore } from "../../store";
import { emitTutorialAction } from "../../tutorial/events";
import { BreakpointToolbar } from "../ResponsiveControls";
import { WidgetIcon } from "../widgetIcons";
import { WidgetNotesManager } from "../WidgetNotes";
import { ArrowRight, MoreHorizontal, PanelLeftClose, PanelRightClose, RotateCw, StickyNote, X } from "lucide-react";
import { lazy, Suspense, useState } from "react";

export const CanvasStage = lazy(() =>
  import("../../canvas/CanvasStage").then((module) => ({
    default: module.CanvasStage,
  })),
);

export const FlowDiagram = lazy(() =>
  import("../../flow/FlowDiagram").then((module) => ({
    default: module.FlowDiagram,
  })),
);

export interface CanvasAreaProps {
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onSaveAs: () => void;
  onOpen: () => void;
  onOpenPalette: () => void;
  onNotify: (message: string, isError?: boolean) => void;
  activeTool: ShapeTool | null;
  setActiveTool: (update: ShapeTool | null | ((current: ShapeTool | null) => ShapeTool | null)) => void;
}

export function CanvasArea({
  onToggleLeft,
  onToggleRight,
  onSaveAs,
  onOpen,
  onOpenPalette,
  onNotify,
  activeTool,
  setActiveTool,
}: CanvasAreaProps) {
  const project = useStore((state) => state.project);
  const leftPanelOpen = useStore((state) => state.leftPanelOpen);
  const rightPanelOpen = useStore((state) => state.rightPanelOpen);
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
  const activeScreenId = useStore((state) => state.getActiveScreenId());
  const activeScreen = project.screens.find((screen) => screen.id === activeScreenId);
  const activeOrientation =
    activeScreen?.device?.orientation ??
    ((activeScreen?.device?.width ?? DEFAULT_DEVICE_PRESET.viewport.width) >=
    (activeScreen?.device?.height ?? DEFAULT_DEVICE_PRESET.viewport.height)
      ? "landscape"
      : "portrait");
  const setGridSize = useStore((state) => state.setGridSize);
  const setGridStyle = useStore((state) => state.setGridStyle);
  const toggleGrid = useStore((state) => state.toggleGrid);
  const toggleSnap = useStore((state) => state.toggleSnap);
  const toggleDeviceFrame = useStore((state) => state.toggleDeviceFrame);
  const toggleSafeArea = useStore((state) => state.toggleSafeArea);
  const setStatusBarTheme = useStore((state) => state.setStatusBarTheme);
  const setStatusBarTimeMode = useStore((state) => state.setStatusBarTimeMode);
  const toggleBattery = useStore((state) => state.toggleBattery);
  const toggleSignal = useStore((state) => state.toggleSignal);
  const notesOverlay = useStore((state) => state.notesOverlay);
  const toggleNotesOverlay = useStore((state) => state.toggleNotesOverlay);
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [notesManagerOpen, setNotesManagerOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"design" | "flow">("design");
  const [orientationRequest, setOrientationRequest] = useState<{
    screenId: string;
    device: ScreenDevice;
    overflowingCount: number;
  } | null>(null);

  const commitOrientation = (rotateWidgets: boolean) => {
    if (!orientationRequest) return;
    const current = useStore.getState();
    const screen = current.project.screens.find(
      (item) => item.id === orientationRequest.screenId,
    );
    if (!screen) {
      setOrientationRequest(null);
      return;
    }
    const oldDevice = screen.device ?? toScreenDevice(DEFAULT_DEVICE_PRESET);
    current.setProject({
      ...current.project,
      updatedAt: new Date().toISOString(),
      screens: current.project.screens.map((item) =>
        item.id !== screen.id
          ? item
          : {
              ...item,
              device: orientationRequest.device,
              widgets: rotateWidgets
                ? item.widgets.map((widget) =>
                    rotateWidgetForDevice(
                      widget,
                      oldDevice,
                      orientationRequest.device.orientation ?? "landscape",
                    ),
                  )
                : item.widgets,
            },
      ),
    });
    if (orientationRequest.overflowingCount > 0 && !rotateWidgets) {
      onNotify(
        `Device rotated; ${orientationRequest.overflowingCount} widget${orientationRequest.overflowingCount === 1 ? "" : "s"} may extend beyond the viewport.`,
      );
    }
    setOrientationRequest(null);
  };

  const requestOrientationChange = () => {
    if (!activeScreen) return;
    const currentDevice = activeScreen.device ?? toScreenDevice(DEFAULT_DEVICE_PRESET);
    const nextDevice = rotateDevice(currentDevice);
    const overflowingCount = activeScreen.widgets.filter((widget) =>
      widgetOverflowsDevice(widget, nextDevice),
    ).length;
    if (overflowingCount > 0) {
      setOrientationRequest({
        screenId: activeScreen.id,
        device: nextDevice,
        overflowingCount,
      });
      return;
    }
    const current = useStore.getState();
    current.setProject({
      ...current.project,
      updatedAt: new Date().toISOString(),
      screens: current.project.screens.map((screen) =>
        screen.id === activeScreen.id
          ? { ...screen, device: nextDevice }
          : screen,
      ),
    });
  };

  return (
    <main className="canvas-area" data-onboarding-target="canvas">
      <div className="canvas-toolbar">
        <div className="breadcrumb">
          {!leftPanelOpen && <button className="icon-button small-icon" aria-label="Show workspace panel" onClick={onToggleLeft}><PanelLeftClose size={15} /></button>}
          <span className="breadcrumb-muted">Workspace</span><ArrowRight size={13} /><span>{project.name}</span>
        </div>
        <div data-onboarding-target="breakpoints">
          <BreakpointToolbar />
        </div>
        <div className="canvas-toolbar-actions">
          {activeTool && (
            <span
              className="active-element-tool"
              title="Drag on the canvas to place this element"
              aria-label={`Active tool: ${getShapeToolDefinition(activeTool)?.label ?? activeTool}`}
            >
              <WidgetIcon type={activeTool} size={16} />
              <span>{getShapeToolDefinition(activeTool)?.label ?? activeTool}</span>
              <button
                type="button"
                aria-label={`Cancel ${getShapeToolDefinition(activeTool)?.label ?? activeTool} tool`}
                onClick={() => setActiveTool(null)}
              >
                <X size={12} />
              </button>
            </span>
          )}
          <div className="workspace-view-toggle" role="group" aria-label="Workspace view">
            <button
              className={`workspace-view-button${viewMode === "design" ? " is-active" : ""}`}
              aria-pressed={viewMode === "design"}
              onClick={() => setViewMode("design")}
            >
              Design
            </button>
            <button
              className={`workspace-view-button${viewMode === "flow" ? " is-active" : ""}`}
              aria-pressed={viewMode === "flow"}
              onClick={() => {
                if (viewMode !== "flow") trackEvent("flow_diagram_opened");
                if (viewMode !== "flow") emitTutorialAction("flow-opened");
                setViewMode("flow");
              }}
            >
              Flow
            </button>
          </div>
          <button
            className="icon-button small-icon"
            title="Open widget notes manager"
            aria-label="Open widget notes manager"
            onClick={() => setNotesManagerOpen(true)}
          >
            <StickyNote size={15} />
          </button>
          <HelpLink article="workspace-tour" label="canvas workspace" />
          {!rightPanelOpen && (
            <button
              className="icon-button small-icon"
              aria-label="Show inspector panel"
              aria-controls="right-inspector"
              aria-expanded={false}
              title="Show inspector panel"
              onClick={onToggleRight}
            >
              <PanelRightClose size={15} />
            </button>
          )}
          <div className="canvas-view-menu-anchor">
            <button
              className={`icon-button small-icon${viewMenuOpen ? " is-active" : ""}`}
              title="Canvas view options"
              aria-label="Canvas view options"
              aria-haspopup="dialog"
              aria-expanded={viewMenuOpen}
              onClick={() => setViewMenuOpen((open) => !open)}
            >
              <MoreHorizontal size={17} />
            </button>
            {viewMenuOpen && (
              <div
                className="canvas-view-popover"
                role="dialog"
                aria-label="Canvas view options"
                onKeyDown={(event) => {
                  if (event.key === "Escape") setViewMenuOpen(false);
                }}
              >
                <div className="view-popover-heading">VIEW</div>
                <button
                  className="view-popover-toggle"
                  aria-pressed={notesOverlay}
                  onClick={toggleNotesOverlay}
                >
                  <span>Notes overlay</span>
                  <span className={`view-toggle-indicator${notesOverlay ? " is-on" : ""}`} />
                </button>
                <button
                  className="view-popover-toggle"
                  aria-pressed={gridVisible}
                  onClick={toggleGrid}
                >
                  <span>Show grid</span><kbd>Ctrl '</kbd>
                  <span className={`view-toggle-indicator${gridVisible ? " is-on" : ""}`} />
                </button>
                <button
                  className="view-popover-toggle"
                  aria-pressed={snapEnabled}
                  onClick={toggleSnap}
                >
                  <span>Snap &amp; smart guides</span><kbd>Ctrl Shift '</kbd>
                  <span className={`view-toggle-indicator${snapEnabled ? " is-on" : ""}`} />
                </button>
                <button
                  className="view-popover-toggle"
                  aria-pressed={showDeviceFrame}
                  onClick={toggleDeviceFrame}
                >
                  <span>Show device frame</span>
                  <span className={`view-toggle-indicator${showDeviceFrame ? " is-on" : ""}`} />
                </button>
                <button
                  className="view-popover-toggle"
                  aria-pressed={showSafeArea}
                  onClick={toggleSafeArea}
                >
                  <span>Show safe area</span>
                  <span className={`view-toggle-indicator${showSafeArea ? " is-on" : ""}`} />
                </button>
                <button
                  className="view-popover-toggle"
                  onClick={requestOrientationChange}
                  aria-label="Rotate device orientation"
                >
                  <span>
                    {activeOrientation === "landscape" ? "Switch to portrait" : "Switch to landscape"}
                  </span>
                  <RotateCw size={13} />
                </button>
                {orientationRequest && (
                  <div className="orientation-warning" role="group" aria-label="Orientation overflow choices">
                    <p>
                      {orientationRequest.overflowingCount} widget
                      {orientationRequest.overflowingCount === 1 ? "" : "s"} may overflow the new viewport.
                    </p>
                    <button className="view-option" onClick={() => commitOrientation(false)}>
                      Keep widgets as-is
                    </button>
                    <button className="view-option" onClick={() => commitOrientation(true)}>
                      Rotate widgets too
                    </button>
                    <button className="orientation-cancel" onClick={() => setOrientationRequest(null)}>
                      Cancel
                    </button>
                  </div>
                )}
                <div className="view-popover-divider" />
                <div className="view-popover-label">Status bar</div>
                <div className="view-option-group" role="group" aria-label="Status bar theme">
                  {(["light", "dark"] as const).map((theme) => (
                    <button
                      key={theme}
                      className={`view-option${statusBarTheme === theme ? " is-selected" : ""}`}
                      aria-pressed={statusBarTheme === theme}
                      onClick={() => setStatusBarTheme(theme)}
                    >
                      {theme === "light" ? "Light" : "Dark"}
                    </button>
                  ))}
                </div>
                <div className="view-option-group status-bar-time-options" role="group" aria-label="Status bar time">
                  {(["static", "real"] as const).map((mode) => (
                    <button
                      key={mode}
                      className={`view-option${statusBarTimeMode === mode ? " is-selected" : ""}`}
                      aria-pressed={statusBarTimeMode === mode}
                      onClick={() => setStatusBarTimeMode(mode)}
                    >
                      {mode === "static" ? "Static 9:41" : "Local time"}
                    </button>
                  ))}
                </div>
                <button
                  className="view-popover-toggle"
                  aria-pressed={showBattery}
                  onClick={toggleBattery}
                >
                  <span>Show battery</span>
                  <span className={`view-toggle-indicator${showBattery ? " is-on" : ""}`} />
                </button>
                <button
                  className="view-popover-toggle"
                  aria-pressed={showSignal}
                  onClick={toggleSignal}
                >
                  <span>Show signal</span>
                  <span className={`view-toggle-indicator${showSignal ? " is-on" : ""}`} />
                </button>
                <div className="view-popover-divider" />
                <div className="view-popover-label">Grid spacing</div>
                <div className="view-option-group" role="group" aria-label="Grid spacing">
                  {([5, 10, 20] as const).map((size) => (
                    <button
                      key={size}
                      className={`view-option${gridSize === size ? " is-selected" : ""}`}
                      aria-pressed={gridSize === size}
                      onClick={() => setGridSize(size)}
                    >
                      {size}px
                    </button>
                  ))}
                </div>
                <div className="view-popover-divider" />
                <div className="view-popover-label">Grid style</div>
                <div className="view-option-group" role="group" aria-label="Grid style">
                  {(["dots", "lines"] as const).map((style) => (
                    <button
                      key={style}
                      className={`view-option${gridStyle === style ? " is-selected" : ""}`}
                      aria-pressed={gridStyle === style}
                      onClick={() => setGridStyle(style)}
                    >
                      {style === "dots" ? "Dots" : "Lines"}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="canvas-stage">
        {viewMode === "flow" ? (
          <Suspense fallback={<div className="canvas-stage-surface" />}>
            <FlowDiagram
              onNotify={onNotify}
              onOpenScreen={(screenId, widgetId) => {
                const state = useStore.getState();
                state.setActiveScreen(screenId);
                if (widgetId) state.select([widgetId]);
                setViewMode("design");
              }}
            />
          </Suspense>
        ) : (
          <Suspense fallback={<div className="canvas-stage-surface" />}>
            <CanvasStage
              onSaveAs={onSaveAs}
              onOpen={onOpen}
              onOpenPalette={onOpenPalette}
              onNotify={onNotify}
              activeTool={activeTool}
              onToolChange={setActiveTool}
            />
          </Suspense>
        )}
      </div>
      {notesManagerOpen && <WidgetNotesManager onClose={() => setNotesManagerOpen(false)} />}
    </main>
  );
}
