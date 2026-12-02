/** The layer tree for the active screen. */
import { updatePanelState, withPanelStates } from "../../project/dynamicPanels";
import { setActiveLayerDragPayload } from "../../project/layerDrag";
import { type Widget } from "../../project/schema";
import { useStore } from "../../store";
import { CategoryHeader } from "../CategoryHeader";
import { LAYER_CATEGORY_DEFINITIONS } from "../layerGrouping";
import { getLayerTreeCollapseKey, type LayerTreeNode } from "../layerTree";
import { layerGroupNameKey } from "../layerTreePreferences";
import { ScreenIcon } from "../widgetIcons";
import { beginLayerDrag } from "./layerDrag";
import { categoryAccent, layerNodeDomId, screenIconCategory } from "./layerTreeHelpers";
import { editProject } from "./screenActions";
import { AlertTriangle, ChevronDown, ChevronRight, CircleSlash, Eye, EyeOff, Folder, Layers2, Lock, MoreHorizontal, Unlock } from "lucide-react";
import { type CSSProperties } from "react";
import type { LayerMoveActionsContext } from "./useLayerMoveActions";

export function LayerTreeBody({ ctx }: { ctx: LayerMoveActionsContext }) {
  const { activeScreen, screenTreeCollapsed, visibleLayerEntries, layerTreeRef, setLayerScrollTop, setLayerViewportHeight, draggedLayerIds, setDraggedLayerIds, setDropIndicator, draggingOutsideTree, screenTreeCollapseKey, toggleGroup, hierarchyRoots, virtualizedRange, renderWidgetRow, visibleLayerNodeIds, navigateLayerTree, hoveredWidgetId, dropIndicator, setMenu, clearAutoExpandTimer, layerDragOver, layerDrop, lastLayerNodeId, setTreeCollapsed, setWidgetsProperty, layerMode, layerPreferences, renamingGroupId, renameGroupDraft, categoryDropIndicator, draggedCategoryId, setCategoryMenu, setDraggedCategoryId, categoryDragOver, categoryDrop, setCategoryDropIndicator, setRenameGroupDraft, updateLayerPreferences, setRenamingGroupId, categorySearch } = ctx;
  return (
    <>
      {activeScreen && (
          activeScreen.widgets.length === 0 ||
          screenTreeCollapsed ||
          visibleLayerEntries.length > 0
        ) ? (
          <div
            className="layer-list"
            role="tree"
            aria-label="Widget layers"
            ref={layerTreeRef}
            onScroll={(event) => {
              setLayerScrollTop(event.currentTarget.scrollTop);
              setLayerViewportHeight(event.currentTarget.clientHeight);
            }}
            onDragOver={(event) => {
              if (event.target === event.currentTarget && draggedLayerIds.length > 0) {
                event.preventDefault();
              }
            }}
            onDrop={(event) => {
              if (
                event.target !== event.currentTarget ||
                !activeScreen ||
                draggedLayerIds.length === 0
              ) return;
              event.preventDefault();
              const groupId = crypto.randomUUID();
              const ids = new Set(draggedLayerIds);
              editProject((current) => ({
                ...current,
                screens: current.screens.map((screen) =>
                  screen.id !== activeScreen.id
                    ? screen
                    : {
                        ...screen,
                        widgets: screen.widgets.map((widget) =>
                          ids.has(widget.id) ? { ...widget, groupId } : widget,
                        ),
                      },
                ),
              }));
              setDraggedLayerIds([]);
              setDropIndicator(null);
            }}
          >
            {draggingOutsideTree && (
              <div className="layer-drag-cancel-hint" role="status" aria-live="polite">
                <CircleSlash size={15} />
                Release outside the layer tree to cancel
              </div>
            )}
            <div
              className="layer-screen-root"
              role="treeitem"
              tabIndex={0}
              aria-level={1}
              aria-selected={true}
              aria-expanded={!screenTreeCollapsed}
              title={`Screen parent. New items are added directly to ${activeScreen.name}.`}
              data-screen-id={activeScreen.id}
              data-collapse-key={screenTreeCollapseKey}
              data-entry-index="-1"
              data-depth="0"
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  toggleGroup(activeScreen.id, screenTreeCollapseKey);
                } else if (event.key === "ArrowRight" && screenTreeCollapsed) {
                  event.preventDefault();
                  toggleGroup(activeScreen.id, screenTreeCollapseKey);
                } else if (event.key === "ArrowLeft" && !screenTreeCollapsed) {
                  event.preventDefault();
                  toggleGroup(activeScreen.id, screenTreeCollapseKey);
                }
              }}
            >
              <span className="layer-screen-kind">Parent</span>
              <button
                className="layer-screen-expand-toggle"
                aria-label={`${screenTreeCollapsed ? "Expand" : "Collapse"} ${activeScreen.name}`}
                aria-expanded={!screenTreeCollapsed}
                aria-controls={`screen-tree-${activeScreen.id}`}
                onClick={() => toggleGroup(activeScreen.id, screenTreeCollapseKey)}
              >
                {screenTreeCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
              </button>
              <ScreenIcon category={screenIconCategory(activeScreen.device)} size={16} />
              <span className="layer-screen-name">{activeScreen.name}</span>
              <span className="layer-child-count">
                {hierarchyRoots.length} {hierarchyRoots.length === 1 ? "child" : "children"}
              </span>
            </div>
            {!screenTreeCollapsed && activeScreen.widgets.length === 0 && (
              <div className="sidebar-empty-state layer-tree-empty">
                <Layers2 size={16} />
                <span>Empty screen — add a widget.</span>
              </div>
            )}
            <div
              id={`screen-tree-${activeScreen.id}`}
              className="layer-tree-children"
              role="group"
              hidden={screenTreeCollapsed}
            >
            <div className="layer-virtual-spacer" style={{ height: virtualizedRange.topSpacerHeight }} aria-hidden="true" />
            {visibleLayerEntries.map((entry, visibleIndex) => {
              const entryIndex = virtualizedRange.start + visibleIndex;
              if (entry.kind === "node" && entry.node.kind === "widget" && entry.node.widget) {
                return renderWidgetRow(entry.node.widget, entry, entryIndex);
              }
              if (entry.kind === "node" && entry.node.kind === "state") {
                const node = entry.node;
                const collapseKey = getLayerTreeCollapseKey(node)!;
                const indentation = Math.min(entry.depth + 1, 5) * 16;
                const ownedChildIds = node.children
                  .filter((child) => visibleLayerNodeIds.has(child.id))
                  .map(layerNodeDomId)
                  .join(" ");
                return (
                  <div
                    key={node.id}
                    id={`layer-state-${node.id}`}
                    className={`layer-state-row${entry.depth > 0 ? " is-nested" : ""}`}
                    role="treeitem"
                    tabIndex={entry.depth === 0 ? 0 : -1}
                    data-entry-index={entryIndex}
                    aria-level={entry.depth + 2}
                    aria-expanded={!entry.collapsed}
                    aria-posinset={entry.position}
                    aria-setsize={entry.siblingCount}
                    aria-owns={ownedChildIds || undefined}
                    data-collapse-key={collapseKey}
                    data-depth={entry.depth + 1}
                    style={{ paddingLeft: `${indentation}px` }}
                    onKeyDown={navigateLayerTree}
                    onClick={() => {
                      if (!activeScreen || !node.panelId || !node.stateId) return;
                      const current = useStore.getState();
                      current.setProject({
                        ...current.project,
                        updatedAt: new Date().toISOString(),
                        screens: current.project.screens.map((screen) =>
                          screen.id === activeScreen.id
                            ? {
                                ...screen,
                                widgets: updatePanelState(screen.widgets, node.panelId!, (panel, states) =>
                                  withPanelStates(panel, states, node.stateId),
                                ),
                              }
                            : screen,
                        ),
                      });
                      current.setActivePanelEdit({ panelId: node.panelId, stateId: node.stateId });
                      current.select([node.panelId]);
                    }}
                    onDoubleClick={() => toggleGroup(node.id, collapseKey)}
                  >
                    <button
                      className="layer-expand-toggle"
                      aria-label={`${entry.collapsed ? "Expand" : "Collapse"} ${node.label}`}
                      aria-expanded={!entry.collapsed}
                      disabled={node.children.length === 0}
                      onClick={(event) => {
                        event.stopPropagation();
                        toggleGroup(node.id, collapseKey);
                      }}
                    >
                      {node.children.length > 0 && (entry.collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />)}
                    </button>
                    <span className="layer-state-label">{node.label}</span>
                    <span className="layer-state-count">{node.children.length}</span>
                  </div>
                );
              }
              if (entry.kind === "node") {
                const node = entry.node;
                const groupId = node.groupId ?? node.id;
                const members = node.children.flatMap((child) => child.widget ? [child.widget] : []);
                const allMembers: Widget[] = [];
                const collectMembers = (current: LayerTreeNode) => {
                  if (current.widget) allMembers.push(current.widget);
                  current.children.forEach(collectMembers);
                };
                node.children.forEach(collectMembers);
                const allVisible = allMembers.length > 0 && allMembers.every((member) => member.visible);
                const allLocked = allMembers.length > 0 && allMembers.every((member) => member.locked);
                const collapseKey = getLayerTreeCollapseKey(node) ?? `semantic:${groupId}`;
                const ownedChildIds = node.children
                  .filter((child) => visibleLayerNodeIds.has(child.id))
                  .map(layerNodeDomId)
                  .join(" ");
                const invalidDrop = draggedLayerIds.length > 0 &&
                  members.some((member) => draggedLayerIds.includes(member.id));
                const indentation = Math.min(entry.depth + 1, 5) * 16;
                return (
                  <div
                    key={node.id}
                    className={`layer-group-row${entry.depth > 0 ? " is-nested" : ""}${allLocked ? " is-locked" : ""}${!allVisible ? " is-hidden" : ""}${hoveredWidgetId && allMembers.some((member) => member.id === hoveredWidgetId) ? " is-canvas-hovered" : ""}${dropIndicator?.id === groupId ? ` drop-${dropIndicator.edge}` : ""}${dropIndicator?.id === groupId && draggedLayerIds.length > 0 ? invalidDrop ? " is-invalid-drop" : " is-drop-target" : ""}`}
                    role="treeitem"
                    tabIndex={entry.depth === 0 ? 0 : -1}
                    data-entry-index={entryIndex}
                    id={`layer-group-${groupId}`}
                    aria-level={entry.depth + 2}
                    aria-selected={false}
                    aria-expanded={!entry.collapsed}
                    aria-posinset={entry.position}
                    aria-setsize={entry.siblingCount}
                    aria-owns={ownedChildIds ? `layer-group-children-${groupId}` : undefined}
                    data-group-id={groupId}
                    data-collapse-key={collapseKey}
                    data-depth={entry.depth + 1}
                    style={{
                      paddingLeft: `${indentation}px`,
                      "--layer-accent": invalidDrop
                        ? "#EF4444"
                        : node.children[0]?.widget
                          ? categoryAccent(node.children[0].widget)
                          : LAYER_CATEGORY_DEFINITIONS[node.category].badge,
                    } as CSSProperties & { "--layer-accent": string }}
                    onKeyDown={navigateLayerTree}
                    onMouseEnter={() => members[0] && useStore.getState().setLayerHoveredWidget(members[0].id)}
                    onMouseLeave={() => {
                      if (members[0] && useStore.getState().hoveredLayerWidgetId === members[0].id) {
                        useStore.getState().setLayerHoveredWidget(null);
                      }
                    }}
                    onClick={() => toggleGroup(groupId, collapseKey)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      setMenu({ kind: "group", id: groupId, x: event.clientX, y: event.clientY });
                    }}
                    draggable
                    onDragStart={(event) => {
                      setDraggedLayerIds(members.map((member) => member.id));
                      beginLayerDrag(event, members, "Group");
                    }}
                    onDragEnd={() => {
                      setActiveLayerDragPayload(null);
                      setDraggedLayerIds([]);
                      setDropIndicator(null);
                      clearAutoExpandTimer();
                    }}
                    onDragOver={(event) => layerDragOver(event, groupId, true, collapseKey)}
                    onDragLeave={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                        clearAutoExpandTimer();
                      }
                    }}
                    onDrop={(event) => layerDrop(event, groupId, groupId)}
                  >
                    <span
                      className={`layer-tree-guide layer-tree-screen-guide${node.id === lastLayerNodeId ? " is-last-path" : ""}`}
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
                    <button
                      className="layer-group-toggle"
                      aria-label={`${entry.collapsed ? "Expand" : "Collapse"} ${node.label}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (event.altKey) setTreeCollapsed(node, !entry.collapsed);
                        else toggleGroup(groupId, collapseKey);
                      }}
                    >
                      {entry.collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                    </button>
                    <span
                      className="layer-hierarchy-badge is-parent"
                      title={`Parent of ${node.descendantCount} layers`}
                    >
                      Parent
                    </span>
                    <Folder size={14} aria-hidden="true" />
                    <span className="layer-group-name">{node.label}</span>
                    <span className="layer-group-count" aria-label={`${node.descendantCount} children`}>
                      {node.descendantCount} {node.descendantCount === 1 ? "child" : "children"}
                    </span>
                    <button
                      className="layer-visibility"
                      aria-label={`Toggle visibility for ${node.label}`}
                      aria-pressed={!allVisible}
                      title={allVisible ? "Hide group" : "Show group"}
                      onClick={(event) => {
                        event.stopPropagation();
                        setWidgetsProperty(allMembers, { visible: !allVisible });
                      }}
                    >
                      {allVisible ? <Eye size={13} /> : <EyeOff size={13} />}
                    </button>
                    <button
                      className="layer-lock"
                      aria-label={`Toggle lock for ${node.label}`}
                      aria-pressed={allLocked}
                      title={allLocked ? "Unlock group" : "Lock group"}
                      onClick={(event) => {
                        event.stopPropagation();
                        setWidgetsProperty(allMembers, { locked: !allLocked });
                      }}
                    >
                      {allLocked ? <Lock size={13} /> : <Unlock size={13} />}
                    </button>
                    {invalidDrop && <AlertTriangle className="layer-invalid-drop-icon" size={16} aria-label="Invalid drop target" />}
                    <button
                      className="layer-tree-action"
                      aria-label="Group options"
                      onClick={(event) => {
                        event.stopPropagation();
                        setMenu({ kind: "group", id: groupId, x: event.clientX, y: event.clientY });
                      }}
                    >
                      <MoreHorizontal size={13} />
                    </button>
                    {ownedChildIds && (
                      <div
                        id={`layer-group-children-${groupId}`}
                        className="layer-a11y-child-group"
                        role="group"
                        aria-label={`${node.label} children`}
                        aria-owns={ownedChildIds}
                      />
                    )}
                  </div>
                );
              }
              const { group, collapsed, visibleCount } = entry;
              const { id: groupId, widgets } = group;
              const category = LAYER_CATEGORY_DEFINITIONS[group.category];
              const displayNameKey = layerGroupNameKey(layerMode, groupId);
              const currentLabel = layerPreferences.groupNames[displayNameKey] ?? group.label;
              const isRenaming = renamingGroupId === groupId;
              return (
                <CategoryHeader
                  key={groupId}
                  category={category}
                  groupId={groupId}
                  entryIndex={entryIndex}
                  label={isRenaming ? renameGroupDraft : currentLabel}
                  count={visibleCount}
                  collapsed={collapsed}
                  dropEdge={categoryDropIndicator?.id === groupId ? categoryDropIndicator.edge : undefined}
                  isDropTarget={
                    layerMode === "category" &&
                    draggedCategoryId === null &&
                    draggedLayerIds.length > 0 &&
                    categoryDropIndicator?.id === groupId
                  }
                  onToggle={() => toggleGroup(groupId)}
                  onMenu={(event) => setCategoryMenu({
                    id: groupId,
                    x: event.clientX,
                    y: event.clientY,
                  })}
                  onDragStart={(event) => {
                    setDraggedCategoryId(groupId);
                    setDraggedLayerIds(widgets.map((widget) => widget.id));
                    beginLayerDrag(event, widgets, group.label);
                    event.dataTransfer.setData("text/plain", `layer-group:${groupId}`);
                  }}
                  onDragOver={(event) => categoryDragOver(event, groupId)}
                  onDrop={(event) => categoryDrop(event, groupId)}
                  onDragEnd={() => {
                    setActiveLayerDragPayload(null);
                    setDraggedCategoryId(null);
                    setDraggedLayerIds([]);
                    setCategoryDropIndicator(null);
                  }}
                  onKeyDown={navigateLayerTree}
                  {...(isRenaming ? {
                    onRename: setRenameGroupDraft,
                    onRenameCommit: (name: string) => {
                      const normalized = name.trim().slice(0, 60);
                      if (normalized) {
                        updateLayerPreferences((current) => ({
                          ...current,
                          groupNames: { ...current.groupNames, [displayNameKey]: normalized },
                        }));
                      }
                      setRenamingGroupId(null);
                    },
                  } : {})}
                />
              );
            })}
            <div className="layer-virtual-spacer" style={{ height: virtualizedRange.bottomSpacerHeight }} aria-hidden="true" />
            </div>
          </div>
        ) : (
          <div className="sidebar-empty-state">
            <Layers2 size={16} />
            <span>{categorySearch ? "No layers match your search." : "Empty screen — add a widget."}</span>
          </div>
        )}
    </>
  );
}
