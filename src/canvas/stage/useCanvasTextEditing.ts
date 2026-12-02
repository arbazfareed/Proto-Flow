/** Editing a widget's text on the canvas, including variable suggestions. */
import { type Widget } from "../../project/schema";
import { getVariableCompletions } from "../../project/variables";
import { MAX_WIDGET_TEXT_LENGTH } from "../shapes";
import { normalizeListItems } from "../styleInspector";
import { TEXT_FIRST_WIDGET_TYPES } from "./canvasTypes";
import { getEditableWidgetText, updateWidgetProps } from "./canvasWidgets";
import { useCallback, useEffect, useLayoutEffect } from "react";
import type { CanvasCreationContext } from "./useCanvasWidgetCreation";

export type CanvasTextEditingContext = CanvasCreationContext & ReturnType<typeof useCanvasTextEditing>;

export function useCanvasTextEditing(ctx: CanvasCreationContext) {
  const { openImagePicker, editorOpenSelectionRef, setEditing, setEditValue, setEditCursor, setVariableSuggestionIndex, editing, editValue, activeScreen, project, editCursor, textEditorRef, cancelEditRef, pendingNewTextEditRef, pendingEditRequestedRef, pendingTypedTextRef, screenWidgets } = ctx;
    const beginWidgetTextEdit = useCallback(
      (widget: Widget, typedText?: string) => {
        if (widget.type === "image") {
          if (typedText === undefined) openImagePicker(widget.id);
          return;
        }
        const editable = getEditableWidgetText(widget);
        if (!editable) return;
        const initialValue = (typedText ?? editable.value).slice(0, MAX_WIDGET_TEXT_LENGTH);
        editorOpenSelectionRef.current = typedText === undefined ? "all" : "end";
        setEditing({ widgetId: widget.id, ...editable });
        setEditValue(initialValue);
        setEditCursor(initialValue.length);
        setVariableSuggestionIndex(0);
      },
      [openImagePicker],
    );
    const commitWidgetTextEdit = useCallback(() => {
      if (!editing) return;
      updateWidgetProps(
        editing.widgetId,
        editing.key === "items"
          ? { items: normalizeListItems(editValue) }
          : { [editing.key]: editValue },
      );
      setEditing(null);
    }, [editValue, editing]);
    const variableCompletion = editing && activeScreen
      ? getVariableCompletions(project, activeScreen.id, editValue, editCursor)
      : null;
    const completionVariables = variableCompletion?.variables ?? [];
    const visibleVariableSuggestions = completionVariables.slice(0, 8);
    const insertVariableSuggestion = (name: string) => {
      if (!variableCompletion) return;
      const insertion = `{{${name}}}`;
      const value = `${editValue.slice(0, variableCompletion.start)}${insertion}${editValue.slice(variableCompletion.end)}`;
      const cursor = variableCompletion.start + insertion.length;
      setEditValue(value);
      setEditCursor(cursor);
      setVariableSuggestionIndex(0);
      requestAnimationFrame(() => {
        textEditorRef.current?.focus();
        textEditorRef.current?.setSelectionRange(cursor, cursor);
      });
    };
    const cancelWidgetTextEdit = useCallback(() => {
      cancelEditRef.current = true;
      setEditing(null);
    }, []);
    const editingWidgetId = editing?.widgetId ?? null;
    // Place the caret as soon as the editor is in the page, before the browser handles the
    // next key. Waiting a frame let fast typing land before the caret moved ("tool" -> "oolt").
    useLayoutEffect(() => {
      if (!editingWidgetId) return;
      const placeCaret = (editor: HTMLTextAreaElement) => {
        editor.focus();
        if (editorOpenSelectionRef.current === "all") {
          editor.select();
        } else {
          editor.setSelectionRange(editor.value.length, editor.value.length);
        }
        setEditCursor(editor.selectionStart);
      };
      const editor = textEditorRef.current;
      if (editor) placeCaret(editor);
      if (pendingNewTextEditRef.current === editingWidgetId) {
        // Letters typed while the editor was mounting: replace the placeholder or extend
        // what was already typed.
        pendingNewTextEditRef.current = null;
        pendingEditRequestedRef.current = null;
        const late = pendingTypedTextRef.current;
        pendingTypedTextRef.current = "";
        if (late) {
          const replace = editorOpenSelectionRef.current === "all";
          editorOpenSelectionRef.current = "end";
          setEditValue((value) => {
            const next = (replace ? late : value + late).slice(0, MAX_WIDGET_TEXT_LENGTH);
            setEditCursor(next.length);
            return next;
          });
        }
      }
      // A pointer release from drawing can move focus away; take it back only if it was lost,
      // so letters typed in the meantime are never reselected or reordered.
      const frame = requestAnimationFrame(() => {
        const current = textEditorRef.current;
        if (current && document.activeElement !== current) placeCaret(current);
      });
      return () => cancelAnimationFrame(frame);
    }, [editingWidgetId]);
    // A text widget that was just drawn opens straight into editing, once it is on screen.
    // The edit stays "pending" (and keeps collecting typed letters) until the editor is mounted
    // and focused, because the editor appears one render after this asks for it.
    useEffect(() => {
      const pendingId = pendingNewTextEditRef.current;
      if (!pendingId || pendingEditRequestedRef.current === pendingId) return;
      const widget = screenWidgets.find((item) => item.id === pendingId);
      if (!widget) return;
      pendingEditRequestedRef.current = pendingId;
      const typed = pendingTypedTextRef.current;
      pendingTypedTextRef.current = "";
      beginWidgetTextEdit(widget, typed || undefined);
    }, [beginWidgetTextEdit, screenWidgets]);
    const editNewTextWidget = useCallback((tool: string, widgetId: string | null) => {
      if (widgetId && TEXT_FIRST_WIDGET_TYPES.has(tool)) {
        pendingNewTextEditRef.current = widgetId;
        pendingTypedTextRef.current = "";
        // Never let a pending edit hold back shortcuts if the widget does not appear.
        window.setTimeout(() => {
          if (pendingNewTextEditRef.current === widgetId) {
            pendingNewTextEditRef.current = null;
            pendingEditRequestedRef.current = null;
          }
        }, 1000);
      }
    }, []);
  return { beginWidgetTextEdit, commitWidgetTextEdit, variableCompletion, visibleVariableSuggestions, insertVariableSuggestion, cancelWidgetTextEdit, editNewTextWidget };
}
