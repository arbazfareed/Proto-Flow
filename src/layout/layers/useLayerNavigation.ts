/** Moving through the layer tree with the keyboard. */
import { type Widget } from "../../project/schema";
import { useStore } from "../../store";
import { type LayerTreeNode } from "../layerTree";
import { LAYER_ROW_HEIGHT } from "./layerTypes";
import { type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { LayerRenameContext } from "./useLayerRename";

export type LayerNavigationContext = LayerRenameContext & ReturnType<typeof useLayerNavigation>;

export function useLayerNavigation(ctx: LayerRenameContext) {
  const { activeScreen, layerEntries, layerTreeRef, setLayerScrollTop, beginWidgetRename, toggleGroup, setWidgetProperty, selectedIds, setWidgetsProperty } = ctx;
    const navigateLayerTree = (event: ReactKeyboardEvent<HTMLDivElement>) => {
      const targetIsChildControl =
        event.target !== event.currentTarget &&
        event.target instanceof HTMLElement &&
        Boolean(event.target.closest("button, input, textarea, select"));
      if (targetIsChildControl && !event.key.startsWith("Arrow")) return;
      if (targetIsChildControl && event.target instanceof HTMLElement &&
        event.target.closest("input, textarea, select")) return;
      const collapseKey = event.currentTarget.dataset.collapseKey;
      const widgetId = event.currentTarget.dataset.widgetId;
      const widget = widgetId ? activeScreen?.widgets.find((item) => item.id === widgetId) : undefined;
      const expanded = event.currentTarget.getAttribute("aria-expanded") === "true";
      const currentIndex = Number(event.currentTarget.dataset.entryIndex);
      const getDepth = (index: number) => {
        const entry = layerEntries[index];
        return entry?.kind === "node" ? entry.depth : 0;
      };
      const focusEntry = (index: number) => {
        const list = layerTreeRef.current;
        if (!list || index < 0 || index >= layerEntries.length) return;
        const row = list.querySelector<HTMLElement>(`[data-entry-index="${index}"]`);
        if (row) {
          row.focus();
          return;
        }
        const top = index * LAYER_ROW_HEIGHT;
        list.scrollTop = Math.max(0, top - Math.floor(list.clientHeight / 2));
        setLayerScrollTop(list.scrollTop);
        window.requestAnimationFrame(() => {
          list.querySelector<HTMLElement>(`[data-entry-index="${index}"]`)?.focus();
        });
      };
      const consumeTreeKey = () => {
        event.preventDefault();
        event.stopPropagation();
      };
      if (event.key === "Enter") {
        consumeTreeKey();
        if (widget) {
          beginWidgetRename(widget);
        } else if (collapseKey) {
          const groupId = event.currentTarget.dataset.groupId;
          toggleGroup(widgetId ?? groupId?.replace(/^semantic:/, "") ?? collapseKey, collapseKey);
        } else if (event.currentTarget.dataset.groupId) {
          const groupId = event.currentTarget.dataset.groupId;
          toggleGroup(groupId);
        }
        return;
      }
      if (event.key === " " && widget) {
        consumeTreeKey();
        setWidgetProperty(widget.id, { visible: !widget.visible });
        if (widget.visible && selectedIds.includes(widget.id)) {
          useStore.getState().select(selectedIds.filter((id) => id !== widget.id));
        }
        return;
      }
      if (event.key === " " && currentIndex >= 0) {
        const entry = layerEntries[currentIndex];
        if (entry?.kind === "node" && entry.node.kind === "group") {
          consumeTreeKey();
          const members: Widget[] = [];
          const collectMembers = (node: LayerTreeNode) => {
            if (node.widget) members.push(node.widget);
            node.children.forEach(collectMembers);
          };
          entry.node.children.forEach(collectMembers);
          if (members.length > 0) {
            setWidgetsProperty(members, { visible: !members.every((member) => member.visible) });
          }
          return;
        }
      }
      if (event.key === "ArrowRight" && collapseKey) {
        consumeTreeKey();
        if (!expanded) {
          toggleGroup(widgetId ?? collapseKey.replace(/^semantic:/, ""), collapseKey);
        } else {
          if (getDepth(currentIndex + 1) === getDepth(currentIndex) + 1) {
            focusEntry(currentIndex + 1);
          }
        }
        return;
      }
      if (event.key === "ArrowLeft") {
        consumeTreeKey();
        if (collapseKey && expanded) {
          toggleGroup(widgetId ?? collapseKey.replace(/^semantic:/, ""), collapseKey);
        } else {
          const currentLevel = Number(event.currentTarget.getAttribute("aria-level") ?? 1);
          let parentIndex = currentIndex - 1;
          while (parentIndex >= 0 && getDepth(parentIndex) + 1 >= currentLevel) parentIndex -= 1;
          if (parentIndex >= 0) focusEntry(parentIndex);
        }
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      consumeTreeKey();
      const nextIndex = event.key === "ArrowDown"
        ? Math.min(layerEntries.length - 1, currentIndex + 1)
        : Math.max(0, currentIndex - 1);
      focusEntry(nextIndex);
    };
  return { navigateLayerTree };
}
