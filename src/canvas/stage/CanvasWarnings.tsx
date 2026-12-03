/** Notices about widgets outside the safe area or the breakpoint's screen. */
import type { CanvasPointerContext } from "./useCanvasPointerHandlers";

export function CanvasWarnings({ ctx }: { ctx: CanvasPointerContext }) {
  const { widgetsOutsideBreakpointViewport, widgetsOutsideSafeArea, widgetsMissingBreakpointOverrides, activeBreakpoint } = ctx;
  return (
    <>
      {(widgetsOutsideBreakpointViewport.length > 0 ||
        widgetsOutsideSafeArea.length > 0 ||
        widgetsMissingBreakpointOverrides.length > 0) && (
        <div className="canvas-warnings" aria-live="polite">
          {widgetsOutsideBreakpointViewport.length > 0 && (
            <div className="responsive-viewport-warning" role="status">
              {widgetsOutsideBreakpointViewport.length}{" "}
              {widgetsOutsideBreakpointViewport.length === 1 ? "widget overflows" : "widgets overflow"} the {activeBreakpoint?.name} viewport
            </div>
          )}
          {widgetsOutsideSafeArea.length > 0 && (
            <div className="device-safe-area-warning" role="status">
              {widgetsOutsideSafeArea.length}{" "}
              {widgetsOutsideSafeArea.length === 1 ? "widget is" : "widgets are"} outside the safe area
            </div>
          )}
          {widgetsMissingBreakpointOverrides.length > 0 && (
            <div className="responsive-override-warning" role="status">
              {widgetsMissingBreakpointOverrides.length} important{" "}
              {widgetsMissingBreakpointOverrides.length === 1 ? "widget needs" : "widgets need"} an override at {activeBreakpoint?.name}
            </div>
          )}
        </div>
      )}
    </>
  );
}
