/** The text box shown over a widget while its text is edited, with variable suggestions. */
import { collectWidgetsDeep } from "../../project/dynamicPanels";
import { evaluateExpression, EXPRESSION_FUNCTIONS } from "../../project/expressions";
import { richTextRunsToPlainText } from "../../project/richText";
import { worldToScreen } from "../navigation";
import { RichTextEditor } from "../RichTextEditor";
import { MAX_WIDGET_TEXT_LENGTH } from "../shapes";
import { DEFAULT_TEXT_FONT_SIZE, DEFAULT_TEXT_LINE_HEIGHT } from "../../project/textDefaults";
import { updateWidgetProps } from "./canvasWidgets";
import type { CanvasPointerContext } from "./useCanvasPointerHandlers";

export function CanvasTextEditor({ ctx }: { ctx: CanvasPointerContext }) {
  const { editing, screenWidgets, zoom, pan, editValue, editCursor, project, activeScreen, setEditing, cancelWidgetTextEdit, textEditorRef, setEditValue, setEditCursor, setVariableSuggestionIndex, cancelEditRef, commitWidgetTextEdit, visibleVariableSuggestions, variableSuggestionIndex, insertVariableSuggestion, variableCompletion } = ctx;
  return (
    <>
      {editing && (() => {
        const widget = screenWidgets.find((item) => item.id === editing.widgetId);
        if (!widget) return null;
        const toggleLabel = widget.type === "toggle" && editing.key === "label";
        const screenPosition = worldToScreen(
          { x: widget.x + (toggleLabel ? widget.width + 10 : 0), y: widget.y },
          { zoom, pan },
        );
        const left = screenPosition.x;
        const top = screenPosition.y;
        const width = Math.max(80, widget.width * zoom * (toggleLabel ? 1 : 1));
        const height = Math.max(28, widget.height * zoom);
        const expressionMatch = /\[\[\s*([A-Za-z_$][\w$]*)?$/.exec(editValue.slice(0, editCursor));
        const expressionQuery = expressionMatch?.[1] ?? "";
        const expressionSuggestions = expressionMatch
          ? [...new Set([
              ...project.variables
                .filter((variable) => variable.scope === "project" || variable.screenId === activeScreen?.id)
                .map((variable) => variable.name),
              ...collectWidgetsDeep(screenWidgets).flatMap((candidate) =>
                [candidate.name, typeof candidate.props.name === "string" ? candidate.props.name : ""],
              ).filter((name): name is string => Boolean(name)),
              "item.field",
              "this.x",
              ...EXPRESSION_FUNCTIONS.map((name) => `${name}(`),
            ])].filter((suggestion) => suggestion.toLowerCase().startsWith(expressionQuery.toLowerCase())).slice(0, 8)
          : [];
        let expressionError = "";
        const liveExpressionPreview = editValue.replace(/\[\[([\s\S]*?)\]\]/g, (whole, source: string) => {
          try {
            const result = evaluateExpression(source.trim(), {
              variables: Object.fromEntries(project.variables.map((variable) => [variable.name, variable.initial])),
              widgets: collectWidgetsDeep(screenWidgets),
              thisWidget: widget,
            });
            return result === null || result === undefined ? "" : String(result);
          } catch (error) {
            expressionError ||= error instanceof Error ? error.message : "Invalid expression.";
            return whole;
          }
        });
        if (widget.type === "text" && widget.props.richText === true) {
          return (
            <RichTextEditor
              label={`Edit ${widget.type} rich text`}
              text={editValue}
              runs={widget.props.richTextRuns}
              contrastBackground={typeof widget.style.fill === "string" ? widget.style.fill : "#ffffff"}
              style={{
                left,
                top: Math.max(0, top - 38),
                width: Math.max(180, width),
                minHeight: height + 38,
                transform: `rotate(${widget.rotation}deg)`,
                transformOrigin: "top left",
                fontFamily: typeof widget.props.fontFamily === "string" ? widget.props.fontFamily : "Arial",
                fontSize: `${(typeof widget.props.fontSize === "number" ? widget.props.fontSize : DEFAULT_TEXT_FONT_SIZE) * zoom}px`,
                lineHeight: String(typeof widget.props.lineHeight === "number" ? widget.props.lineHeight : DEFAULT_TEXT_LINE_HEIGHT),
              }}
              onCommit={(runs) => {
                updateWidgetProps(widget.id, {
                  richTextRuns: runs,
                  text: richTextRunsToPlainText(runs),
                });
                setEditing(null);
              }}
              onCancel={cancelWidgetTextEdit}
            />
          );
        }
        return (
          <>
            <textarea
              ref={textEditorRef}
              className="canvas-inline-editor"
              aria-label={`Edit ${widget.type} text`}
              style={{
                left,
                top,
                width,
                height,
                transform: `rotate(${widget.rotation}deg)`,
                fontFamily: typeof widget.props.fontFamily === "string" ? widget.props.fontFamily : "Arial",
                fontSize: `${(typeof widget.props.fontSize === "number" ? widget.props.fontSize : DEFAULT_TEXT_FONT_SIZE) * zoom}px`,
                lineHeight: String(typeof widget.props.lineHeight === "number" ? widget.props.lineHeight : DEFAULT_TEXT_LINE_HEIGHT),
              }}
              maxLength={MAX_WIDGET_TEXT_LENGTH}
              value={editValue}
              autoFocus
              onChange={(event) => {
                setEditValue(event.currentTarget.value.slice(0, MAX_WIDGET_TEXT_LENGTH));
                setEditCursor(event.currentTarget.selectionStart);
                setVariableSuggestionIndex(0);
              }}
              onClick={(event) => setEditCursor(event.currentTarget.selectionStart)}
              onKeyUp={(event) => setEditCursor(event.currentTarget.selectionStart)}
              onMouseDown={(event) => event.stopPropagation()}
              onBlur={() => {
                if (cancelEditRef.current) {
                  cancelEditRef.current = false;
                  return;
                }
                commitWidgetTextEdit();
              }}
              onKeyDown={(event) => {
                if (visibleVariableSuggestions.length > 0 && event.key === "ArrowDown") {
                  event.preventDefault();
                  setVariableSuggestionIndex((index) =>
                    (index + 1) % visibleVariableSuggestions.length,
                  );
                } else if (visibleVariableSuggestions.length > 0 && event.key === "ArrowUp") {
                  event.preventDefault();
                  setVariableSuggestionIndex((index) =>
                    (index - 1 + visibleVariableSuggestions.length) % visibleVariableSuggestions.length,
                  );
                } else if (
                  visibleVariableSuggestions.length > 0 &&
                  (event.key === "Tab" || (event.key === "Enter" && !event.shiftKey))
                ) {
                  event.preventDefault();
                  const suggestion = visibleVariableSuggestions[variableSuggestionIndex];
                  if (suggestion) insertVariableSuggestion(suggestion.name);
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  cancelWidgetTextEdit();
                } else if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  commitWidgetTextEdit();
                }
              }}
            />
            {editValue.includes("[[") && (
              <output
                className={`expression-field-preview canvas-expression-preview${expressionError ? " is-error" : ""}`}
                role={expressionError ? "alert" : "status"}
                style={{ left, top: top + height + 3, width: Math.max(width, 180) }}
              >{expressionError ? `Expression error: ${expressionError}` : `Preview: ${liveExpressionPreview}`}</output>
            )}
            <button
              type="button"
              className="expression-insert-button"
              aria-label="Insert expression"
              style={{ left, top: Math.max(0, top - 28) }}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                const editor = textEditorRef.current;
                const start = editor?.selectionStart ?? editCursor;
                const end = editor?.selectionEnd ?? start;
                const insertion = "[[ ]]";
                const next = `${editValue.slice(0, start)}${insertion}${editValue.slice(end)}`;
                const cursor = start + 3;
                setEditValue(next);
                setEditCursor(cursor);
                requestAnimationFrame(() => {
                  textEditorRef.current?.focus();
                  textEditorRef.current?.setSelectionRange(cursor, cursor);
                });
              }}
            >Insert [[ ]]</button>
            {variableCompletion && visibleVariableSuggestions.length > 0 && (
              <div
                className="variable-completion-popover"
                role="listbox"
                aria-label="Variable suggestions"
                style={{ left, top: top + height + 4, minWidth: Math.min(width, 220) }}
              >
                {visibleVariableSuggestions.map((variable, index) => (
                  <button
                    className={`variable-completion-option${index === variableSuggestionIndex ? " is-active" : ""}`}
                    key={variable.id}
                    type="button"
                    role="option"
                    aria-selected={index === variableSuggestionIndex}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => insertVariableSuggestion(variable.name)}
                  >
                    <span className="variable-token-chip">{variable.name}</span>
                    <small>{variable.type} · {variable.scope}</small>
                  </button>
                ))}
                <div className="variable-completion-hint">Enter or Tab to insert</div>
              </div>
            )}
            {expressionMatch && expressionSuggestions.length > 0 && (
              <div
                className="variable-completion-popover"
                role="listbox"
                aria-label="Expression suggestions"
                style={{ left, top: top + height + 4, minWidth: Math.min(width, 220) }}
              >
                {expressionSuggestions.map((suggestion) => (
                  <button
                    className="variable-completion-option"
                    key={suggestion}
                    type="button"
                    role="option"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      const start = editCursor - expressionMatch[0].length;
                      const insertion = `[[${suggestion}`;
                      const next = `${editValue.slice(0, start)}${insertion}${editValue.slice(editCursor)}`;
                      const cursor = start + insertion.length;
                      setEditValue(next);
                      setEditCursor(cursor);
                      requestAnimationFrame(() => {
                        textEditorRef.current?.focus();
                        textEditorRef.current?.setSelectionRange(cursor, cursor);
                      });
                    }}
                  >{suggestion}</button>
                ))}
                <div className="variable-completion-hint">Expression names and functions</div>
              </div>
            )}
          </>
        );
      })()}
    </>
  );
}
