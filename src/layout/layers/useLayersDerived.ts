/** The rows the Layers panel shows: groups, the layer tree, the visible window and the screens. */
import { getShapeToolDefinition } from "../../canvas/shapeTools";
import { buildLayerGroups, getLayerCategory, LAYER_CATEGORIES, LAYER_CATEGORY_DEFINITIONS, type LayerCategoryId } from "../layerGrouping";
import { buildLayerHierarchy, filterLayerHierarchy, flattenLayerHierarchy, getLayerTreeCollapseKey, type LayerTreeNode } from "../layerTree";
import { layerGroupCollapseKey, layerGroupNameKey, type LayerTreePreferences } from "../layerTreePreferences";
import { getVirtualizedRange } from "../layerVirtualization";
import { widgetLabel } from "../widgetLabel";
import { collapsedStorageKey, persistLayerTreePreferences, screenCollapseKey } from "./layerPreferences";
import { LAYER_ROW_HEIGHT, type LayerTreeEntry, SCREEN_ROW_HEIGHT, SCREEN_TREE_ROW_HEIGHT } from "./layerTypes";
import { useEffect, useMemo } from "react";
import type { LayersStateContext } from "./useLayersState";

export type LayersDerivedContext = LayersStateContext & ReturnType<typeof useLayersDerived>;

export function useLayersDerived(ctx: LayersStateContext) {
  const { collapsedByScreen, activeScreenId, setLayerPreferences, project, layerPreferences, categorySearch, hierarchyWidgets, draggedLayerIds, draggedCategoryId, activeScreen, layerScrollTop, layerViewportHeight, hoveredWidgetId, selectedIds, previousFocusWidgetRef, setCollapsedByScreen, layerTreeRef, setLayerScrollTop, screenScrollTop, screenViewportHeight, showAllScreens } = ctx;
    const collapsedGroups = collapsedByScreen[activeScreenId] ?? [];
    const screenTreeCollapseKey = screenCollapseKey(activeScreenId);
    const screenTreeCollapsed = collapsedGroups.includes(screenTreeCollapseKey);
    const updateLayerPreferences = (update: (preferences: LayerTreePreferences) => LayerTreePreferences) => {
      setLayerPreferences((current) => {
        const next = update(current);
        persistLayerTreePreferences(project.id, next);
        return next;
      });
    };
    const layerMode = layerPreferences.mode;
    const layerGroups = useMemo(() => {
      const query = categorySearch.trim().toLowerCase();
      const widgets = hierarchyWidgets;
      const filteredWidgets = query
        ? widgets.filter((widget) => {
            const definition = getShapeToolDefinition(widget.type);
          const groupId = layerMode === "category"
            ? getLayerCategory(widget.type, widget.layerCategory)
            : widget.type;
          const groupName =
            layerPreferences.groupNames[layerGroupNameKey(layerMode, groupId)] ??
            (layerMode === "category"
              ? LAYER_CATEGORY_DEFINITIONS[getLayerCategory(widget.type, widget.layerCategory)].label
              : definition?.label ?? widget.type);
          const categoryLabel = layerMode === "category"
            ? LAYER_CATEGORY_DEFINITIONS[getLayerCategory(widget.type, widget.layerCategory)].label
            : "";
          return (
            widgetLabel(widget).toLowerCase().includes(query) ||
            widget.type.toLowerCase().includes(query) ||
            (definition?.label ?? "").toLowerCase().includes(query) ||
            groupName.toLowerCase().includes(query) ||
            categoryLabel.toLowerCase().includes(query)
          );
          })
        : widgets;
      const savedOrder = layerPreferences.groupOrder[layerMode] ?? [];
      let groups = buildLayerGroups(
        filteredWidgets,
        layerMode,
        savedOrder,
        (type) => getShapeToolDefinition(type)?.label ?? type,
      );
      if (layerMode === "category" && draggedLayerIds.length > 0 && draggedCategoryId === null) {
        const groupsById = new Map(groups.map((group) => [group.id, group]));
        const order: LayerCategoryId[] = [
          ...savedOrder.filter((id): id is LayerCategoryId => LAYER_CATEGORIES.includes(id as LayerCategoryId)),
          ...LAYER_CATEGORIES.filter((id) => !savedOrder.includes(id)),
        ];
        groups = order.map((id) => groupsById.get(id) ?? ({
          id,
          label: LAYER_CATEGORY_DEFINITIONS[id].label,
          category: id,
          widgets: [],
        }));
      }
      return groups.map((group) => ({
        ...group,
        label: layerPreferences.groupNames[layerGroupNameKey(layerMode, group.id)] ?? group.label,
      }));
    }, [
      activeScreen,
      hierarchyWidgets,
      categorySearch,
      layerMode,
      draggedCategoryId,
      draggedLayerIds,
      layerPreferences.groupNames,
      layerPreferences.groupOrder,
    ]);
    const hierarchyRoots = useMemo(() => {
      const roots = buildLayerHierarchy(hierarchyWidgets, widgetLabel);
      const query = categorySearch.trim().toLowerCase();
      return query
        ? filterLayerHierarchy(roots, (node) =>
            node.label.toLowerCase().includes(query) ||
            node.widget?.type.toLowerCase().includes(query) === true ||
            LAYER_CATEGORY_DEFINITIONS[node.category].label.toLowerCase().includes(query),
          )
        : roots;
    }, [categorySearch, hierarchyWidgets]);
    const hierarchyParentLabels = useMemo(() => {
      const parents = new Map<string, string>();
      const visit = (nodes: readonly LayerTreeNode[], parentLabel: string) => {
        for (const node of nodes) {
          if (node.widget) parents.set(node.widget.id, parentLabel);
          visit(node.children, node.label);
        }
      };
      visit(hierarchyRoots, `Screen: ${activeScreen?.name ?? "Screen"}`);
      return parents;
    }, [activeScreen?.name, hierarchyRoots]);
    const layerEntries = useMemo<LayerTreeEntry[]>(() => {
      const entries: LayerTreeEntry[] = [];
      const collapsedIds = new Set(collapsedGroups);
      const groupWidgetIds = new Set<string>();
      const claimedRootIds = new Set<string>();
      const addDescendantIds = (node: LayerTreeNode) => {
        if (node.widget) groupWidgetIds.add(node.widget.id);
        node.children.forEach(addDescendantIds);
      };
      const appendRoots = (roots: LayerTreeNode[]) => {
        const flattened = flattenLayerHierarchy(roots, collapsedIds);
        for (const entry of flattened) entries.push({ kind: "node", ...entry });
      };

      if (layerMode === "z-order") {
        appendRoots(hierarchyRoots);
        return entries;
      }

      for (const group of layerGroups) {
        const collapsed = collapsedGroups.includes(layerGroupCollapseKey(layerMode, group.id));
        const matchingWidgetIds = new Set(group.widgets.map((widget) => widget.id));
        const roots = hierarchyRoots.filter((root) => {
          if (claimedRootIds.has(root.id)) return false;
          groupWidgetIds.clear();
          addDescendantIds(root);
          const containsMatchingWidget = [...groupWidgetIds].some((id) => matchingWidgetIds.has(id));
          const isPrimaryGroup = layerMode === "category"
            ? root.category === group.category
            : root.widget?.type === group.id ||
              (!root.widget && root.children[0]?.widget?.type === group.id);
          const matches = categorySearch.trim()
            ? containsMatchingWidget
            : isPrimaryGroup;
          if (matches) claimedRootIds.add(root.id);
          return matches;
        });
        if (roots.length === 0) continue;
        entries.push({ kind: "category", group, collapsed, visibleCount: roots.length });
        if (!collapsed) appendRoots(roots);
        groupWidgetIds.clear();
      }
      return entries;
    }, [categorySearch, collapsedGroups, hierarchyRoots, layerGroups, layerMode]);
    const virtualizedRange = getVirtualizedRange(
      screenTreeCollapsed ? 0 : layerEntries.length,
      Math.max(0, layerScrollTop - SCREEN_TREE_ROW_HEIGHT),
      Math.max(0, layerViewportHeight - SCREEN_TREE_ROW_HEIGHT),
      LAYER_ROW_HEIGHT,
    );
    const visibleLayerEntries = layerEntries.slice(virtualizedRange.start, virtualizedRange.end);
    const lastLayerNodeId = useMemo(() => {
      for (let index = layerEntries.length - 1; index >= 0; index -= 1) {
        const entry = layerEntries[index];
        if (entry.kind === "node") return entry.node.id;
      }
      return undefined;
    }, [layerEntries]);
    const visibleLayerNodeIds = new Set(
      visibleLayerEntries
        .filter((entry): entry is Extract<LayerTreeEntry, { kind: "node" }> => entry.kind === "node")
        .map((entry) => entry.node.id),
    );
    useEffect(() => {
      const focusWidgetId = hoveredWidgetId ?? selectedIds[0];
      const previousFocus = previousFocusWidgetRef.current;
      const focusChanged =
        !previousFocus ||
        previousFocus.screenId !== activeScreenId ||
        previousFocus.widgetId !== focusWidgetId;
      previousFocusWidgetRef.current = { screenId: activeScreenId, widgetId: focusWidgetId };
      if (!focusWidgetId) return;
      const findAncestors = (
        nodes: readonly LayerTreeNode[],
        targetId: string,
        ancestors: string[] = [],
      ): string[] | null => {
        for (const node of nodes) {
          const nextAncestors = getLayerTreeCollapseKey(node)
            ? [...ancestors, getLayerTreeCollapseKey(node)!]
            : ancestors;
          if (node.widget?.id === targetId) return ancestors;
          const nested = findAncestors(node.children, targetId, nextAncestors);
          if (nested) return nested;
        }
        return null;
      };
      const ancestors = findAncestors(
        buildLayerHierarchy(hierarchyWidgets, widgetLabel),
        focusWidgetId,
      );
      const categoryKeys = layerMode === "z-order"
        ? []
        : layerGroups
            .filter((group) => group.widgets.some((widget) => widget.id === focusWidgetId))
            .map((group) => layerGroupCollapseKey(layerMode, group.id));
      const collapsedPath = [
        screenCollapseKey(activeScreenId),
        ...(ancestors ?? []),
        ...categoryKeys,
      ];
      if (
        focusChanged &&
        collapsedPath.some((key) => collapsedGroups.includes(key))
      ) {
        const nextCollapsed = collapsedGroups.filter((key) => !collapsedPath.includes(key));
        const next = { ...collapsedByScreen, [activeScreenId]: nextCollapsed };
        setCollapsedByScreen(next);
        try {
          localStorage.setItem(collapsedStorageKey(project.id), JSON.stringify(next));
        } catch (error) {
          console.error("Could not save the layer-tree collapse state.", error);
        }
        return;
      }
      const entryIndex = layerEntries.findIndex(
        (entry) => entry.kind === "node" && entry.node.widget?.id === focusWidgetId,
      );
      if (entryIndex < 0) return;
      const rowTop = entryIndex * LAYER_ROW_HEIGHT;
      const list = layerTreeRef.current;
      if (list && (rowTop < list.scrollTop || rowTop + LAYER_ROW_HEIGHT > list.scrollTop + list.clientHeight)) {
        list.scrollTop = rowTop;
        setLayerScrollTop(rowTop);
      }
      const frame = window.requestAnimationFrame(() => {
        document.getElementById(`layer-row-${focusWidgetId}`)?.scrollIntoView({ block: "nearest" });
      });
      return () => window.cancelAnimationFrame(frame);
    }, [
      activeScreen,
      activeScreenId,
      hierarchyWidgets,
      collapsedByScreen,
      collapsedGroups,
      hoveredWidgetId,
      layerEntries,
      project.id,
      layerGroups,
      layerMode,
      selectedIds,
    ]);
    const activeScreenIndex = project.screens.findIndex((screen) => screen.id === activeScreenId);
    const screenVirtualizedRange = project.screens.length > 20
      ? getVirtualizedRange(
          project.screens.length,
          screenScrollTop,
          screenViewportHeight,
          SCREEN_ROW_HEIGHT,
          3,
        )
      : {
          start: 0,
          end: project.screens.length,
          topSpacerHeight: 0,
          bottomSpacerHeight: 0,
        };
    const visibleScreens = project.screens.slice(
      screenVirtualizedRange.start,
      screenVirtualizedRange.end,
    );
    const screensToRender = showAllScreens
      ? visibleScreens
      : activeScreen ? [activeScreen] : [];
  return { collapsedGroups, screenTreeCollapseKey, screenTreeCollapsed, updateLayerPreferences, layerMode, layerGroups, hierarchyRoots, hierarchyParentLabels, layerEntries, virtualizedRange, visibleLayerEntries, lastLayerNodeId, visibleLayerNodeIds, activeScreenIndex, screenVirtualizedRange, screensToRender };
}
