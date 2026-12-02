/** The picker for moving layers into a group. */
import { LAYER_CATEGORIES, LAYER_CATEGORY_DEFINITIONS } from "../layerGrouping";
import { Folder, Layers2, Monitor, X } from "lucide-react";
import type { LayerMoveActionsContext } from "./useLayerMoveActions";

export function MovePicker({ ctx }: { ctx: LayerMoveActionsContext }) {
  const { movePickerOpen, setMovePickerOpen, selectedIds, moveSelectedToCanvasCenter, semanticGroups, moveSelectedIntoGroup, moveSelectedToCategory } = ctx;
  return (
    <>
      {movePickerOpen && (
        <div
          className="move-picker-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setMovePickerOpen(false);
          }}
        >
          <section
            className="move-picker"
            role="dialog"
            aria-modal="true"
            aria-labelledby="move-picker-title"
          >
            <div className="move-picker-heading">
              <div>
                <h2 id="move-picker-title">Move to…</h2>
                <p>{selectedIds.length} selected layer{selectedIds.length === 1 ? "" : "s"}</p>
              </div>
              <button aria-label="Close move picker" onClick={() => setMovePickerOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <div className="move-picker-options">
              <button onClick={moveSelectedToCanvasCenter}>
                <Monitor size={15} />
                <span>Canvas center</span>
                <kbd>Enter</kbd>
              </button>
              {semanticGroups.map((groupId, index) => (
                <button key={groupId} onClick={() => moveSelectedIntoGroup(groupId)}>
                  <Folder size={15} />
                  <span>Group {index + 1}</span>
                </button>
              ))}
              {LAYER_CATEGORIES.map((categoryId) => (
                <button key={categoryId} onClick={() => moveSelectedToCategory(categoryId)}>
                  <Layers2 size={15} />
                  <span>{LAYER_CATEGORY_DEFINITIONS[categoryId].label}</span>
                </button>
              ))}
              <button onClick={() => moveSelectedIntoGroup(undefined)}>
                <Layers2 size={15} />
                <span>Ungroup / root</span>
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
