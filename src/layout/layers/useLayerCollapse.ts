/** Collapsing and expanding groups, with the animation. */
import { buildLayerGroups } from "../layerGrouping";
import { buildLayerHierarchy, getLayerTreeCollapseKey, getLayerTreeCollapseStateAtDepth, type LayerTreeNode } from "../layerTree";
import { layerGroupCollapseKey } from "../layerTreePreferences";
import { widgetLabel } from "../widgetLabel";
import { collapsedStorageKey } from "./layerPreferences";
import type { WidgetCommandsContext } from "./useWidgetCommands";

export type LayerCollapseContext = WidgetCommandsContext & ReturnType<typeof useLayerCollapse>;

export function useLayerCollapse(ctx: WidgetCommandsContext) {
  const { collapsedByScreenRef, activeScreenId, setCollapsedByScreen, project, collapseAnimationsRef, layerTreeRef, layerEntries, layerMode, collapsedGroups, activeScreen, hierarchyWidgets, collapsedByScreen } = ctx;
    const updateScreenCollapseState = (update: (current: string[]) => string[]) => {
      const next = {
        ...collapsedByScreenRef.current,
        [activeScreenId]: update(collapsedByScreenRef.current[activeScreenId] ?? []),
      };
      collapsedByScreenRef.current = next;
      setCollapsedByScreen(next);
      try {
        localStorage.setItem(collapsedStorageKey(project.id), JSON.stringify(next));
      } catch (error) {
        console.error("Could not save the layer-tree collapse state.", error);
      }
    };
    const cancelCollapseAnimation = (collapseKey: string) => {
      const pending = collapseAnimationsRef.current.get(collapseKey);
      if (!pending) return false;
      window.clearTimeout(pending.timer);
      pending.animations.forEach((animation) => animation.cancel());
      collapseAnimationsRef.current.delete(collapseKey);
      return true;
    };
    const animateLayerCollapse = (collapseKey: string, complete: () => void) => {
      cancelCollapseAnimation(collapseKey);
      const tree = layerTreeRef.current;
      const root = [...(tree?.querySelectorAll<HTMLElement>("[data-collapse-key]") ?? [])]
        .find((row) => row.dataset.collapseKey === collapseKey);
      const rootIndex = Number(root?.dataset.entryIndex);
      const rootDepth = Number(root?.dataset.depth);
      if (
        !tree ||
        !root ||
        !Number.isFinite(rootIndex) ||
        !Number.isFinite(rootDepth) ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        complete();
        return;
      }

      const descendants: HTMLElement[] = [];
      if (rootIndex < 0) {
        descendants.push(
          ...tree.querySelectorAll<HTMLElement>("[data-entry-index]:not([data-entry-index='-1'])"),
        );
      } else {
        for (let index = rootIndex + 1; index < layerEntries.length; index += 1) {
          const entry = layerEntries[index];
          const depth = entry?.kind === "node" ? entry.depth + 1 : 0;
          if (depth <= rootDepth) break;
          const row = tree.querySelector<HTMLElement>(`[data-entry-index="${index}"]`);
          if (row) descendants.push(row);
        }
      }
      if (descendants.length === 0) {
        complete();
        return;
      }

      const animations = descendants.map((row) =>
        row.animate(
          [
            { opacity: 1, transform: "translateY(0)" },
            { opacity: 0, transform: "translateY(-2px)" },
          ],
          { duration: 150, easing: "ease-out", fill: "forwards" },
        ),
      );
      const timer = window.setTimeout(() => {
        collapseAnimationsRef.current.delete(collapseKey);
        complete();
      }, 150);
      collapseAnimationsRef.current.set(collapseKey, { timer, animations });
    };
    const toggleGroup = (groupId: string, collapseKey = layerGroupCollapseKey(layerMode, groupId)) => {
      if (cancelCollapseAnimation(collapseKey)) return;
      if (collapsedGroups.includes(collapseKey)) {
        updateScreenCollapseState((current) => current.filter((id) => id !== collapseKey));
        return;
      }
      animateLayerCollapse(collapseKey, () =>
        updateScreenCollapseState((current) =>
          current.includes(collapseKey) ? current : [...current, collapseKey],
        ),
      );
    };
    const setTreeCollapsed = (root: LayerTreeNode, collapsed: boolean) => {
      const keys = new Set<string>();
      const visit = (node: LayerTreeNode) => {
        const key = getLayerTreeCollapseKey(node);
        if (key && node.children.length > 0) keys.add(key);
        node.children.forEach(visit);
      };
      visit(root);
      const rootKey = getLayerTreeCollapseKey(root) ?? root.id;
      for (const key of keys) cancelCollapseAnimation(key);
      const update = () => updateScreenCollapseState((current) =>
        collapsed
          ? [...new Set([...current, ...keys])]
          : current.filter((key) => !keys.has(key)),
      );
      if (collapsed) animateLayerCollapse(rootKey, update);
      else update();
    };
    const setTreeExpandedToDepth = (root: LayerTreeNode, expandedDepth: number) => {
      const { expandedKeys, collapsedKeys } = getLayerTreeCollapseStateAtDepth(root, expandedDepth);
      const keys = new Set([...expandedKeys, ...collapsedKeys]);
      for (const key of keys) cancelCollapseAnimation(key);
      updateScreenCollapseState((current) => [
        ...current.filter((key) => !keys.has(key)),
        ...collapsedKeys,
      ]);
    };
    const setAllGroupsCollapsed = (collapsed: boolean) => {
      const activeKeys = new Set(
        buildLayerGroups(activeScreen?.widgets ?? [], layerMode, []).map(
          (group) => layerGroupCollapseKey(layerMode, group.id),
        ),
      );
      const collectTreeKeys = (node: LayerTreeNode) => {
        const key = getLayerTreeCollapseKey(node);
        if (key && node.children.length > 0) activeKeys.add(key);
        node.children.forEach(collectTreeKeys);
      };
      buildLayerHierarchy(hierarchyWidgets, widgetLabel).forEach(collectTreeKeys);
      const nextForScreen = collapsed
        ? [...new Set([...collapsedGroups, ...activeKeys])]
        : collapsedGroups.filter((id) => !activeKeys.has(id));
      const next = { ...collapsedByScreen, [activeScreenId]: nextForScreen };
      setCollapsedByScreen(next);
      try {
        localStorage.setItem(collapsedStorageKey(project.id), JSON.stringify(next));
      } catch (error) {
        console.error("Could not save the layer-tree collapse state.", error);
      }
    };
  return { toggleGroup, setTreeCollapsed, setTreeExpandedToDepth, setAllGroupsCollapsed };
}
