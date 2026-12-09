/** The right-click menu for widgets and the canvas. */
import { getCopiedWidgetStyle } from "../../project/widgetClipboard";
import type { CanvasPointerContext } from "./useCanvasPointerHandlers";

export function CanvasContextMenu({ ctx }: { ctx: CanvasPointerContext }) {
  const { canvasContextMenu, selectedWidgets, copySelection, setCanvasContextMenu, copyStyleSelection, baseScreenWidgets, selectedIds, pasteSelection, pasteStyleSelection, duplicateSelection, changeSelectionZOrder, groupSelection, selectedHasSemanticGroup, toggleSelectionLock, hideSelection, deleteSelection, requestCreateSymbolFromSelection, detachSymbolInstance, symbols, swapSymbolInstance, setSymbolTextOverrideDialog } = ctx;
  return (
    <>
      {canvasContextMenu && (
        <div
          className="tree-context-menu canvas-context-menu"
          role="menu"
          aria-label="Element actions"
          style={{
            left: Math.max(8, Math.min(canvasContextMenu.x, window.innerWidth - 200)),
            top: Math.max(
              8,
              Math.min(
                canvasContextMenu.y,
                window.innerHeight - 8 - Math.min(420, window.innerHeight - 16),
              ),
            ),
          }}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
        >
          <button type="button" role="menuitem" disabled={selectedWidgets.length === 0} onClick={() => { void copySelection(); setCanvasContextMenu(null); }}>
            Copy
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={selectedWidgets.length !== 1}
            onClick={() => { copyStyleSelection(); setCanvasContextMenu(null); }}
          >
            Copy Style
          </button>
          <button type="button" role="menuitem" disabled={!baseScreenWidgets.some((widget) => selectedIds.includes(widget.id) && !widget.locked)} onClick={() => { void copySelection(true); setCanvasContextMenu(null); }}>
            Cut
          </button>
          <button type="button" role="menuitem" onClick={() => { void pasteSelection(); setCanvasContextMenu(null); }}>
            Paste
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!getCopiedWidgetStyle() || selectedWidgets.length === 0}
            onClick={() => { pasteStyleSelection(); setCanvasContextMenu(null); }}
          >
            Paste Style
          </button>
          <button type="button" role="menuitem" disabled={selectedWidgets.length === 0} onClick={() => { duplicateSelection(); setCanvasContextMenu(null); }}>
            Duplicate
          </button>
          <button type="button" role="menuitem" disabled={selectedWidgets.length === 0} onClick={() => { changeSelectionZOrder("forward"); setCanvasContextMenu(null); }}>
            Bring Forward
          </button>
          <button type="button" role="menuitem" disabled={selectedWidgets.length === 0} onClick={() => { changeSelectionZOrder("front"); setCanvasContextMenu(null); }}>
            Bring to Front
          </button>
          <button type="button" role="menuitem" disabled={selectedWidgets.length === 0} onClick={() => { changeSelectionZOrder("backward"); setCanvasContextMenu(null); }}>
            Send Backward
          </button>
          <button type="button" role="menuitem" disabled={selectedWidgets.length === 0} onClick={() => { changeSelectionZOrder("back"); setCanvasContextMenu(null); }}>
            Send to Back
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={selectedIds.length < 2}
            onClick={() => { groupSelection(); setCanvasContextMenu(null); }}
          >
            Group
          </button>
          <button type="button" role="menuitem" disabled={!selectedHasSemanticGroup} onClick={() => { groupSelection(true); setCanvasContextMenu(null); }}>
            Ungroup
          </button>
          <button type="button" role="menuitem" disabled={selectedWidgets.length === 0} onClick={() => { toggleSelectionLock(); setCanvasContextMenu(null); }}>
            {selectedWidgets.length > 0 && selectedWidgets.every((widget) => widget.locked)
              ? "Unlock"
              : "Lock"}
          </button>
          <button type="button" role="menuitem" disabled={selectedWidgets.length === 0} onClick={() => { hideSelection(); setCanvasContextMenu(null); }}>
            Hide
          </button>
          <button
            type="button"
            role="menuitem"
            aria-label="Delete selected element"
            disabled={selectedIds.length === 0}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              deleteSelection();
              setCanvasContextMenu(null);
            }}
          >
            Delete
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={selectedWidgets.length === 0 || selectedWidgets.some((widget) => widget.type === "symbol-instance")}
            onClick={requestCreateSymbolFromSelection}
          >
            Create Symbol
          </button>
          {selectedWidgets.length === 1 && selectedWidgets[0].type === "symbol-instance" && (
            <>
              <button type="button"
                role="menuitem"
                onClick={() => {
                  detachSymbolInstance(selectedWidgets[0].id);
                  setCanvasContextMenu(null);
                }}
              >
                Detach from Symbol
              </button>
              {symbols.length > 1 && (
                <div className="tree-context-menu-levels" role="group" aria-label="Swap symbol">
                  <span>Swap Symbol</span>
                  {symbols
                    .filter((symbol) => symbol.id !== selectedWidgets[0].symbolId)
                    .map((symbol) => (
                      <button type="button"
                        key={symbol.id}
                        role="menuitem"
                        onClick={() => {
                          swapSymbolInstance(selectedWidgets[0].id, symbol.id);
                          setCanvasContextMenu(null);
                        }}
                      >
                        {symbol.name}
                      </button>
                    ))}
                </div>
              )}
              {symbols
                .find((symbol) => symbol.id === selectedWidgets[0].symbolId)
                ?.widgets.flatMap((masterWidget) => {
                  const textProperty = masterWidget.type === "text"
                    ? "text"
                    : ["button", "checkbox", "radio", "toggle"].includes(masterWidget.type)
                      ? "label"
                      : null;
                  if (!textProperty || typeof masterWidget.props[textProperty] !== "string") return [];
                  return (
                    <button type="button"
                      key={`symbol-text-${masterWidget.id}`}
                      role="menuitem"
                      onClick={() => {
                        setSymbolTextOverrideDialog({
                          instance: selectedWidgets[0],
                          masterWidget,
                          property: textProperty,
                        });
                        setCanvasContextMenu(null);
                      }}
                    >
                      Edit {masterWidget.name ?? masterWidget.type} text
                    </button>
                  );
                })}
            </>
          )}
        </div>
      )}
    </>
  );
}
