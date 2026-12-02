/** Keyboard shortcuts on the canvas. */
import { useStore } from "../../store";
import { arrangeShortcut } from "../arrangeShortcuts";
import { type ShapeTool } from "../shapes";
import { commitWidgetGeometry, getEditableWidgetText, getEffectiveScreenWidgets, isEditingTarget, isModalDialogOpen, isTypingKey, withNestedWidgets } from "./canvasWidgets";
import { useEffect } from "react";
import type { CanvasSelectionActionsContext } from "./useCanvasSelectionActions";

export function useCanvasShortcuts(ctx: CanvasSelectionActionsContext) {
  const { onToolChange, pendingNewTextEditRef, pendingTypedTextRef, requestCreateSymbolFromSelection, copyStyleSelection, pasteStyleSelection, copySelection, pasteSelection, duplicateSelection, groupSelection, toggleSelectionLock, hideSelection, changeSelectionZOrder, selectAllWidgets, canvasContextMenu, setCanvasContextMenu, panModeRef, setPanMode, activeToolRef, setShapeDraft, deleteSelection, beginWidgetTextEdit, editNewTextWidget, createWidgetAt, lastPointerWorldRef } = ctx;
    useEffect(() => {
      const shortcuts: Record<string, ShapeTool> = {
        r: "rectangle",
        o: "ellipse",
        t: "text",
        l: "line",
        b: "button",
        i: "input",
        m: "image",
        c: "checkbox",
      };
      const onKeyDown = (event: KeyboardEvent) => {
        if (isEditingTarget(event.target) || isModalDialogOpen()) {
          return;
        }
        if (
          pendingNewTextEditRef.current &&
          event.key.length === 1 &&
          !event.ctrlKey && !event.metaKey && !event.altKey
        ) {
          // Spaces count too here: the user is clearly typing into the new text.
          // A text widget was just drawn and its editor opens on the next render: keep the
          // letter for it instead of running a tool shortcut ("O" used to add an ellipse).
          event.preventDefault();
          pendingTypedTextRef.current += event.key;
          return;
        }
        if (
          (event.ctrlKey || event.metaKey) &&
          event.altKey &&
          event.key.toLowerCase() === "k"
        ) {
          event.preventDefault();
          requestCreateSymbolFromSelection();
          return;
        }
        if ((event.ctrlKey || event.metaKey) && event.altKey) {
          const key = event.key.toLowerCase();
          if (key === "c") {
            event.preventDefault();
            copyStyleSelection();
            return;
          }
          if (key === "v") {
            event.preventDefault();
            pasteStyleSelection();
            return;
          }
        }
        if (event.altKey) return;
        if (event.ctrlKey || event.metaKey) {
          const key = event.key.toLowerCase();
          if (key === "c" || key === "x") {
            event.preventDefault();
            void copySelection(key === "x");
            return;
          }
          if (key === "v") {
            event.preventDefault();
            void pasteSelection();
            return;
          }
          if (key === "d") {
            event.preventDefault();
            duplicateSelection();
            return;
          }
          const arrange = arrangeShortcut(event);
          if (arrange) {
            // B47: Group, Ungroup, Bring forward / Send backward, Lock and Hide from the keyboard.
            event.preventDefault();
            if (useStore.getState().selectedIds.length === 0) return;
            if (arrange === "group") {
              if (useStore.getState().selectedIds.length >= 2) groupSelection();
            } else if (arrange === "ungroup") groupSelection(true);
            else if (arrange === "lock") toggleSelectionLock();
            else if (arrange === "hide") hideSelection();
            else changeSelectionZOrder(arrange);
            return;
          }
          if (key === "a") {
            // B27: Select All for the current screen.
            event.preventDefault();
            selectAllWidgets();
            return;
          }
          return;
        }
        if (event.key === "Escape" && canvasContextMenu) {
          setCanvasContextMenu(null);
          event.preventDefault();
          return;
        }
        if (event.key === "Escape" && panModeRef.current) {
          // B3: Escape always leaves the hand tool.
          setPanMode(false);
          event.preventDefault();
          return;
        }
        if (event.key === "Escape" && activeToolRef.current) {
          onToolChange(null);
          setShapeDraft(null);
          event.preventDefault();
          return;
        }
        if (
          (event.key === "Delete" || event.key === "Backspace") &&
          !activeToolRef.current
        ) {
          deleteSelection();
          event.preventDefault();
          return;
        }
        if (
          !activeToolRef.current &&
          ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)
        ) {
          const current = useStore.getState();
          const screen = current.project.screens.find(
            (item) => item.id === current.getActiveScreenId(),
          );
          const effective = screen
            ? getEffectiveScreenWidgets(screen, current.activeBreakpointId, current.activeRepeaterEdit)
            : [];
          const selectedIds = effective
            .filter((widget) => current.selectedIds.includes(widget.id) && !widget.locked)
            .map((widget) => widget.id);
          // B4: nudging a container nudges what is inside it.
          const movingIds = new Set(withNestedWidgets(effective, selectedIds));
          const selected = effective.filter((widget) => movingIds.has(widget.id));
          if (selected.length === 0) return;
          const distance = event.shiftKey ? 10 : 1;
          const delta = {
            x: event.key === "ArrowLeft" ? -distance : event.key === "ArrowRight" ? distance : 0,
            y: event.key === "ArrowUp" ? -distance : event.key === "ArrowDown" ? distance : 0,
          };
          commitWidgetGeometry(
            selected.map((widget) => ({
              id: widget.id,
              x: widget.x + delta.x,
              y: widget.y + delta.y,
            })),
          );
          event.preventDefault();
          return;
        }
        if (!activeToolRef.current && (event.key === "Enter" || isTypingKey(event))) {
          const current = useStore.getState();
          const screen = current.project.screens.find(
            (item) => item.id === current.getActiveScreenId(),
          );
          const selected = current.selectedIds.length === 1 && screen
            ? getEffectiveScreenWidgets(screen, current.activeBreakpointId, current.activeRepeaterEdit)
                .find((widget) => widget.id === current.selectedIds[0] && !widget.locked)
            : undefined;
          const editable = selected ? getEditableWidgetText(selected) : null;
          if (selected && editable) {
            if (event.key === "Enter") {
              event.preventDefault();
              beginWidgetTextEdit(selected);
              return;
            }
            if (editable.key !== "items" && !event.repeat) {
              // Typing on a selected text widget replaces its text instead of running a tool shortcut.
              event.preventDefault();
              beginWidgetTextEdit(selected, event.key);
              return;
            }
          }
        }
        const key = event.key.toLowerCase();
        if (!event.shiftKey && key === "v") {
          // B3: V = select tool; leaves pan mode and any drawing tool.
          event.preventDefault();
          setPanMode(false);
          onToolChange(null);
          setShapeDraft(null);
          return;
        }
        const tool = event.shiftKey
          ? key === "r"
            ? "radio"
            : key === "t"
              ? "toggle"
              : undefined
          : shortcuts[key];
        if (!tool) return;
        event.preventDefault();
        editNewTextWidget(tool, createWidgetAt(tool, lastPointerWorldRef.current));
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }, [
      beginWidgetTextEdit,
      canvasContextMenu,
      changeSelectionZOrder,
      groupSelection,
      toggleSelectionLock,
      hideSelection,
      copySelection,
      copyStyleSelection,
      createWidgetAt,
      editNewTextWidget,
      requestCreateSymbolFromSelection,
      deleteSelection,
      duplicateSelection,
      selectAllWidgets,
      onToolChange,
      pasteSelection,
      pasteStyleSelection,
    ]);
}
