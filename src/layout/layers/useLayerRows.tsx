/** Drawing one layer row. */
import { setActiveLayerDragPayload } from "../../project/layerDrag";
import { type Widget } from "../../project/schema";
import { useStore } from "../../store";
import { type FlattenedLayerTreeEntry, getContainerBadge, getLayerTreeCollapseKey, isLayerContainer } from "../layerTree";
import { WidgetIcon } from "../widgetIcons";
import { widgetLabel } from "../widgetLabel";
import { beginLayerDrag } from "./layerDrag";
import { categoryAccent, layerNodeDomId, wouldCreateLayerCycle } from "./layerTreeHelpers";
import { AlertTriangle, ChevronDown, ChevronRight, CircleSlash, Eye, EyeOff, Lock, Sparkles, Unlock } from "lucide-react";
import { type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { LayerDragDropContext } from "./useLayerDragDrop";

export type LayerRowsContext = LayerDragDropContext & ReturnType<typeof useLayerRows>;

export function useLayerRows(ctx: LayerDragDropContext) {
  const { selectedIds, hierarchyParentLabels, overflowByWidgetId, activeBreakpoint, visibleLayerNodeIds, draggedLayerIds, hierarchyWidgets, hoveredWidgetId, recentWidgetIds, dropIndicator, renamingWidgetId, navigateLayerTree, setDraggedLayerIds, layerDragOver, clearAutoExpandTimer, layerDrop, setDropIndicator, setMenu, renameDraft, setRenameDraft, finishWidgetRename, cancelWidgetRenameRef, setRenamingWidgetId, lastLayerNodeId, layerMode, setTreeCollapsed, toggleGroup, beginWidgetRename, activeScreen, setWidgetProperty } = ctx;
    const renderWidgetRow = (
      widget: Widget,
      entry: FlattenedLayerTreeEntry,
      entryIndex: number,
    ) => {
      const selected = selectedIds.includes(widget.id);
      const label = widgetLabel(widget);
      const importedIcon = typeof widget.props.importedSuggestedIcon === "string"
        ? widget.props.importedSuggestedIcon
        : undefined;
      const hasChildren = entry.node.children.length > 0;
      const container = isLayerContainer(widget) || hasChildren;
      const parentLabel = hierarchyParentLabels.get(widget.id) ?? "Screen";
      const collapseKey = getLayerTreeCollapseKey(entry.node);
      const indentation = Math.min(entry.depth + 1, 5) * 16;
      const childBadge = getContainerBadge(widget, entry.node.children.length);
      const overflowPixels = overflowByWidgetId.get(widget.id);
      const overflowDeviceName = activeBreakpoint?.name ?? "Screen";
      const ownedChildIds = entry.node.children
        .filter((child) => visibleLayerNodeIds.has(child.id))
        .map(layerNodeDomId)
        .join(" ");
      const invalidDrop = container &&
        draggedLayerIds.length > 0 &&
        wouldCreateLayerCycle(hierarchyWidgets, draggedLayerIds, widget.id);
      return (
        <div
          key={widget.id}
          id={`layer-row-${widget.id}`}
          data-widget-id={widget.id}
          data-entry-index={entryIndex}
          className={`layer-row${entry.depth > 0 ? " is-nested" : ""}${container ? " is-container" : ""}${selected ? " is-selected" : ""}${hoveredWidgetId === widget.id ? " is-canvas-hovered" : ""}${widget.locked ? " is-locked" : ""}${!widget.visible ? " is-hidden" : ""}${invalidDrop ? " is-invalid-drop" : ""}${overflowPixels ? " is-overflowing" : ""}${["symbol", "symbol-instance", "symbolInstance"].includes(widget.type) ? " is-symbol" : ""}${recentWidgetIds.has(widget.id) ? " is-new" : ""}${dropIndicator?.id === widget.id ? ` drop-${dropIndicator.edge}` : ""}`}
          role="treeitem"
          tabIndex={selected || hoveredWidgetId === widget.id || entry.depth === 0 ? 0 : -1}
          aria-level={entry.depth + 2}
          aria-selected={selected}
          aria-posinset={entry.position}
          aria-setsize={entry.siblingCount}
          aria-owns={ownedChildIds ? `layer-child-group-${widget.id}` : undefined}
          aria-expanded={container ? (hasChildren ? !entry.collapsed : false) : undefined}
          data-collapse-key={collapseKey ?? undefined}
          data-depth={entry.depth + 1}
          style={{
            paddingLeft: `${indentation}px`,
            "--layer-accent": invalidDrop || overflowPixels ? "#EF4444" : categoryAccent(widget),
          } as CSSProperties & { "--layer-accent": string }}
          draggable={!renamingWidgetId}
          onKeyDown={navigateLayerTree}
          onMouseEnter={() => useStore.getState().setLayerHoveredWidget(widget.id)}
          onMouseLeave={() => {
            if (useStore.getState().hoveredLayerWidgetId === widget.id) {
              useStore.getState().setLayerHoveredWidget(null);
            }
          }}
          onDragStart={(event) => {
            const sourceIds = selectedIds.includes(widget.id) ? selectedIds : [widget.id];
            const sourceWidgets = hierarchyWidgets.filter((item) =>
              sourceIds.includes(item.id),
            );
            setDraggedLayerIds(sourceWidgets.map((item) => item.id));
            beginLayerDrag(event, sourceWidgets, label);
          }}
          onDragOver={(event) => layerDragOver(event, widget.id, container)}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              clearAutoExpandTimer();
            }
          }}
          onDrop={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect();
            const offset = event.clientY - bounds.top;
            const dropInside = container && offset > bounds.height * 0.2 && offset < bounds.height * 0.8;
            layerDrop(event, widget.id, dropInside ? widget.id : undefined);
          }}
          onDragEnd={() => {
            setActiveLayerDragPayload(null);
            setDraggedLayerIds([]);
            setDropIndicator(null);
            clearAutoExpandTimer();
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            setMenu({ kind: "layer", id: widget.id, x: event.clientX, y: event.clientY });
          }}
        >
          {renamingWidgetId === widget.id ? (
            <input
              className="layer-rename-input"
              aria-label="Layer name"
              autoFocus
              value={renameDraft}
              onChange={(event) => setRenameDraft(event.target.value)}
              onBlur={() => finishWidgetRename(widget.id)}
              onKeyDown={(event: ReactKeyboardEvent<HTMLInputElement>) => {
                if (event.key === "Enter") finishWidgetRename(widget.id);
                if (event.key === "Escape") {
                  cancelWidgetRenameRef.current = true;
                  setRenamingWidgetId(null);
                  event.currentTarget.blur();
                }
              }}
            />
          ) : (
            <>
              <span
                className={`layer-tree-guide layer-tree-screen-guide${entry.node.id === lastLayerNodeId ? " is-last-path" : ""}`}
                style={{ left: "8px" }}
                aria-hidden="true"
              />
              {entry.ancestorContinues.map((continues, index) => (
                <span
                  key={index}
                  className={`layer-tree-guide${continues ? "" : " is-last-path"}`}
                  style={{
                    left: `${Math.min(index + 1, 4) * 16 + 8}px`,
                    "--layer-tree-line": entry.ancestorAccents[index],
                  } as CSSProperties & { "--layer-tree-line": string }}
                  aria-hidden="true"
                />
              ))}
              {layerMode === "z-order" && (
                <span
                  className={`layer-tree-guide layer-screen-guide${entry.node.id === lastLayerNodeId ? " is-last-path" : ""}`}
                  style={{ left: "8px" }}
                  aria-hidden="true"
                />
              )}
              <span
                className={`layer-tree-branch${entry.isLastChild ? " is-last" : ""}`}
                style={{
                  left: `${Math.min(entry.depth, 4) * 16 + 8}px`,
                  "--layer-tree-line": entry.depth > 0
                    ? entry.ancestorAccents[entry.depth - 1]
                    : "var(--layer-tree-line)",
                } as CSSProperties & { "--layer-tree-line": string }}
                aria-hidden="true"
              />
              {container && collapseKey ? (
                <button
                  className="layer-expand-toggle"
                  aria-label={hasChildren
                    ? `${entry.collapsed ? "Expand" : "Collapse"} ${label}`
                    : `${label} is empty`}
                  aria-expanded={hasChildren ? !entry.collapsed : false}
                  disabled={!hasChildren}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (!hasChildren) return;
                    if (event.altKey) {
                      setTreeCollapsed(entry.node, !entry.collapsed);
                    } else {
                      toggleGroup(widget.id, collapseKey);
                    }
                  }}
                  onContextMenu={(event) => {
                    if (!hasChildren) return;
                    event.preventDefault();
                    event.stopPropagation();
                    setMenu({ kind: "layer", id: widget.id, x: event.clientX, y: event.clientY });
                  }}
                >
                  {!hasChildren
                    ? <CircleSlash size={14} aria-label="Empty container" />
                    : entry.collapsed
                      ? <ChevronRight size={13} />
                      : <ChevronDown size={13} />}
                </button>
              ) : (
                <span className="layer-chevron-spacer" aria-hidden="true" />
              )}
              <button
                className="layer-select"
                aria-pressed={selected}
                onDoubleClick={() => beginWidgetRename(widget)}
                onClick={(event) => {
                  if (widget.locked) return;
                  const current = useStore.getState().selectedIds;
                  useStore.getState().select(
                    event.shiftKey
                      ? current.includes(widget.id)
                        ? current.filter((id) => id !== widget.id)
                        : [...current, widget.id]
                      : [widget.id],
                  );
                }}
              >
                <span
                  className={`layer-hierarchy-badge${container && hasChildren ? " is-parent" : entry.depth === 0 ? " is-screen-child" : ""}`}
                  title={
                    container && hasChildren
                      ? `Parent of ${entry.node.children.length} direct ${entry.node.children.length === 1 ? "child" : "children"}`
                      : entry.depth === 0
                        ? `Direct child of Screen: ${activeScreen?.name ?? "Screen"}. Select an item before adding another to nest it inside that parent.`
                        : `Child of ${parentLabel}`
                  }
                >
                  {container && hasChildren ? "Parent" : entry.depth === 0 ? "Screen child" : "Child"}
                </span>
                <WidgetIcon type={widget.type} iconName={importedIcon} />
                <span className="layer-name">{label}</span>
                {overflowPixels && (
                  <AlertTriangle
                    className="layer-overflow-warning"
                    size={14}
                    aria-label="Overflows viewport"
                  >
                    <title>{`Overflows the ${overflowDeviceName} viewport by ${overflowPixels}px`}</title>
                  </AlertTriangle>
                )}
                {container && (
                  <span
                    className={`layer-child-count${childBadge === "empty" ? " is-empty" : ""}${entry.collapsed ? " is-collapsed" : ""}`}
                    aria-label={childBadge}
                  >
                    {entry.collapsed ? `(${childBadge})` : childBadge}
                  </span>
                )}
                {recentWidgetIds.has(widget.id) && (
                  <Sparkles className="layer-new-icon" size={13} aria-label="Just created" />
                )}
                {invalidDrop && (
                  <AlertTriangle className="layer-invalid-drop-icon" size={16} aria-label="Invalid drop target" />
                )}
              </button>
            </>
          )}
          <button
            className="layer-visibility"
            aria-label={`Toggle visibility for ${label}`}
            aria-pressed={!widget.visible}
            title={widget.visible ? "Hide layer" : "Show layer"}
            onClick={() => {
              setWidgetProperty(widget.id, { visible: !widget.visible });
              if (widget.visible && selected) {
                useStore.getState().select(selectedIds.filter((id) => id !== widget.id));
              }
            }}
          >
            {widget.visible ? <Eye size={13} /> : <EyeOff size={13} />}
          </button>
          <button
            className="layer-lock"
            aria-label={`Toggle lock for ${label}`}
            aria-pressed={widget.locked}
            title={widget.locked ? "Unlock layer" : "Lock layer"}
            onClick={() => {
              setWidgetProperty(widget.id, { locked: !widget.locked });
              if (!widget.locked && selected) {
                useStore.getState().select(selectedIds.filter((id) => id !== widget.id));
              }
            }}
          >
            {widget.locked ? <Lock size={13} /> : <Unlock size={13} />}
          </button>
          {ownedChildIds && (
            <div
              id={`layer-child-group-${widget.id}`}
              className="layer-a11y-child-group"
              role="group"
              aria-label={`${label} children`}
              aria-owns={ownedChildIds}
            />
          )}
        </div>
      );
    };
  return { renderWidgetRow };
}
