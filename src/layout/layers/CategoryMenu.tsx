/** The menu for a category group. */
import { layerGroupNameKey } from "../layerTreePreferences";
import { ChevronDown, ChevronRight, Eye, EyeOff, MoreHorizontal } from "lucide-react";
import type { LayerMoveActionsContext } from "./useLayerMoveActions";

export function CategoryMenu({ ctx }: { ctx: LayerMoveActionsContext }) {
  const { categoryMenu, selectedGroup, layerMode, setRenameGroupDraft, layerPreferences, setRenamingGroupId, setCategoryMenu, setWidgetsProperty, selectedGroupAllVisible, setAllGroupsCollapsed } = ctx;
  return (
    <>
      {categoryMenu && selectedGroup && (
        <div
          className="tree-context-menu"
          role="menu"
          style={{
            left: Math.min(categoryMenu.x, window.innerWidth - 190),
            top: Math.min(categoryMenu.y, window.innerHeight - 180),
          }}
        >
          <button role="menuitem" onClick={() => {
            const nameKey = layerGroupNameKey(layerMode, selectedGroup.id);
            setRenameGroupDraft(layerPreferences.groupNames[nameKey] ?? selectedGroup.label);
            setRenamingGroupId(selectedGroup.id);
            setCategoryMenu(null);
          }}>
            <MoreHorizontal size={14} /> Rename
          </button>
          <button role="menuitem" onClick={() => {
            setWidgetsProperty(selectedGroup.widgets, { visible: !selectedGroupAllVisible });
            setCategoryMenu(null);
          }}>
            {selectedGroupAllVisible ? <EyeOff size={14} /> : <Eye size={14} />}
            {selectedGroupAllVisible ? "Hide" : "Show"}
          </button>
          <button role="menuitem" onClick={() => {
            setAllGroupsCollapsed(true);
            setCategoryMenu(null);
          }}>
            <ChevronDown size={14} /> Collapse All
          </button>
          <button role="menuitem" onClick={() => {
            setAllGroupsCollapsed(false);
            setCategoryMenu(null);
          }}>
            <ChevronRight size={14} /> Expand All
          </button>
        </div>
      )}
    </>
  );
}
