import { getDefaultTextProperties, isTextStyleWidget, normalizeListItems } from "../../canvas/styleInspector";
import { measureTextBounds } from "../../canvas/textMeasurement";
import { collectWidgetsDeep } from "../../project/dynamicPanels";
import { Project, Widget } from "../../project/schema";
import { useStore } from "../../store";
import { Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { getEditorBreakpointId, updateScreenWidgetsAtBreakpoint, updateWidgetAtBreakpoint } from "./shellHelpers";

export function TextSizeControl({ widgets }: { widgets: Widget[] }) {
  const activeBreakpointId = useStore((state) => state.activeBreakpointId);
  const eligibleWidgets = widgets.filter(
    (widget) => !widget.locked && isTextStyleWidget(widget),
  );
  const sessionRef = useRef<{
    snapshot: Project;
    screenId: string;
    widgetIds: string[];
    timer: number | null;
  } | null>(null);
  const [draft, setDraft] = useState("");
  const selectionKey = `${activeBreakpointId ?? "base"}:${eligibleWidgets.map((widget) => widget.id).join("\u0000")}`;
  const readFontSize = (widget: Widget): number =>
    typeof widget.props.fontSize === "number"
      ? widget.props.fontSize
      : Number(getDefaultTextProperties(widget).fontSize ?? 14);
  const values = eligibleWidgets.map(readFontSize);
  const mixedSize = values.some((value) => value !== values[0]);
  const currentSize = values.length > 0 && !mixedSize ? values[0] : null;

  const finishEdit = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    if (session.timer !== null) window.clearTimeout(session.timer);
    sessionRef.current = null;
    const current = useStore.getState();
    const beforeWidgets = collectWidgetsDeep(
      session.snapshot.screens.find((screen) => screen.id === session.screenId)?.widgets ?? [],
    );
    const afterWidgets = collectWidgetsDeep(
      current.project.screens.find((screen) => screen.id === session.screenId)?.widgets ?? [],
    );
    const changed = session.widgetIds.some((id) => {
      const before = beforeWidgets.find((widget) => widget.id === id);
      const after = afterWidgets.find((widget) => widget.id === id);
      return Boolean(
        before &&
        after &&
        JSON.stringify(before) !== JSON.stringify(after),
      );
    });
    if (changed) current.pushHistory(session.snapshot);
  }, []);

  useEffect(() => {
    finishEdit();
    setDraft("");
  }, [finishEdit, selectionKey]);

  useEffect(() => () => finishEdit(), [finishEdit]);

  const applySize = (rawValue: string) => {
    if (!rawValue.trim()) {
      setDraft(rawValue);
      return;
    }
    const parsedValue = Number(rawValue);
    if (!Number.isFinite(parsedValue)) {
      setDraft(rawValue);
      return;
    }
    const fontSize = Math.min(500, Math.max(1, parsedValue));
    setDraft(String(fontSize));
    if (eligibleWidgets.length === 0) return;
    let session = sessionRef.current;
    if (!session) {
      const current = useStore.getState();
      session = {
        snapshot: current.project,
        screenId: current.getActiveScreenId(),
        widgetIds: eligibleWidgets.map((widget) => widget.id),
        timer: null,
      };
      sessionRef.current = session;
    }
    const current = useStore.getState();
    const screen = current.project.screens.find(
      (item) => item.id === session!.screenId,
    );
    if (!screen) return;
    const breakpointId = getEditorBreakpointId(screen, current.activeBreakpointId);
    const updates = new Map<string, Parameters<typeof updateWidgetAtBreakpoint>[2]>();
    for (const widget of eligibleWidgets) {
      if (!session!.widgetIds.includes(widget.id)) continue;
      const props: Record<string, unknown> = { ...widget.props, fontSize };
      const measured = props.autoSize === true
        ? measureTextBounds(
            widget.type === "list"
              ? normalizeListItems(props.items).join("\n")
              : typeof props.text === "string" ? props.text : "",
            typeof props.fontFamily === "string" ? props.fontFamily : "Arial",
            fontSize,
            typeof props.fontWeight === "string" ? props.fontWeight : "normal",
            typeof props.lineHeight === "number" ? props.lineHeight : 1.2,
          )
        : null;
      updates.set(widget.id, {
        props,
        ...(measured ? { width: measured.width, height: measured.height } : {}),
      });
    }
    const project: Project = {
      ...current.project,
      updatedAt: new Date().toISOString(),
      screens: current.project.screens.map((screen) =>
        screen.id !== session!.screenId
          ? screen
          : updateScreenWidgetsAtBreakpoint(screen, breakpointId, updates),
      ),
    };
    useStore.setState({ project, isDirty: true });
    if (session.timer !== null) window.clearTimeout(session.timer);
    session.timer = window.setTimeout(finishEdit, 500);
  };

  const stepSize = (direction: -1 | 1) => {
    const base = draft && Number.isFinite(Number(draft))
      ? Number(draft)
      : currentSize ?? values[0] ?? 14;
    applySize(String(Math.min(500, Math.max(1, base + direction))));
  };

  if (!widgets.some(isTextStyleWidget)) return null;

  return (
    <section className="inspector-font-size" aria-label="Text size">
      <span className="inspector-font-size-label">TEXT SIZE</span>
      <div className="inspector-font-size-stepper">
        <button
          type="button"
          aria-label="Decrease font size"
          title="Decrease font size"
          disabled={!eligibleWidgets.length}
          onClick={() => stepSize(-1)}
        >
          <Minus size={13} />
        </button>
        <input
          type="number"
          min="1"
          max="500"
          step="1"
          aria-label="Font size"
          value={draft || (currentSize === null ? "" : String(currentSize))}
          placeholder={mixedSize ? "Mixed" : "14"}
          disabled={!eligibleWidgets.length}
          onChange={(event) => applySize(event.currentTarget.value)}
          onBlur={finishEdit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              finishEdit();
              event.currentTarget.blur();
            }
          }}
        />
        <span>px</span>
        <button
          type="button"
          aria-label="Increase font size"
          title="Increase font size"
          disabled={!eligibleWidgets.length}
          onClick={() => stepSize(1)}
        >
          <Plus size={13} />
        </button>
      </div>
    </section>
  );
}
