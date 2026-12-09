/** The right-click menu for a screen or layer. */
import { swapSymbolReference } from "../../project/symbols";
import { useStore } from "../../store";
import { duplicateScreen, editProject } from "./screenActions";
import { ChevronDown, ChevronRight, FilePlus2, Folder, Monitor, MoreHorizontal, PanelTop, Sparkles, X } from "lucide-react";
import type { LayerMoveActionsContext } from "./useLayerMoveActions";

export function LayerContextMenu({ ctx }: { ctx: LayerMoveActionsContext }) {
  const { menu, project, startScreenRename, setMenu, setDeviceTargetScreenId, setScreenPickerOpen, deleteScreen, menuLayerWidget, menuLayerNode, setTreeCollapsed, menuLayerMaxDepth, setTreeExpandedToDepth, activeScreen, beginWidgetRename, duplicateWidget, createSymbolFromLayer, detachSymbolFromLayer, deleteWidgets, toggleGroup } = ctx;
  return (
    <>
      {menu && (
        <div
          className="tree-context-menu"
          role="menu"
          style={{ left: Math.min(menu.x, window.innerWidth - 190), top: Math.min(menu.y, window.innerHeight - 180) }}
        >
          {menu.kind === "screen" && (
            <>
              <button role="menuitem" onClick={() => {
                const screen = project.screens.find((item) => item.id === menu.id);
                if (screen) startScreenRename(screen);
                setMenu(null);
              }}>
                <MoreHorizontal size={14} /> Rename screen
              </button>
              <button role="menuitem" onClick={() => {
                setDeviceTargetScreenId(menu.id);
                setScreenPickerOpen(true);
                setMenu(null);
              }}>
                <Monitor size={14} /> Change device…
              </button>
              <button role="menuitem" onClick={() => {
                const screen = project.screens.find((item) => item.id === menu.id);
                if (!screen) return;
                const copy = duplicateScreen(screen);
                editProject((current) => ({
                  ...current,
                  screens: [...current.screens, copy],
                }));
                useStore.getState().setActiveScreen(copy.id);
                setMenu(null);
              }}>
                <FilePlus2 size={14} /> Duplicate screen
              </button>
              <button role="menuitem" onClick={() => {
                editProject((current) => ({ ...current, startScreenId: menu.id }));
                useStore.getState().setActiveScreen(menu.id);
                setMenu(null);
              }}>
                <PanelTop size={14} /> Set as start screen
              </button>
              <button role="menuitem" disabled={project.screens.length <= 1} onClick={() => deleteScreen(menu.id)}>
                <X size={14} /> Delete screen
              </button>
            </>
          )}
          {menu.kind === "layer" && (
            <>
              {menuLayerWidget && menuLayerNode?.children.length ? (
                <>
                  <button role="menuitem" onClick={() => {
                    setTreeCollapsed(menuLayerNode, false);
                    setMenu(null);
                  }}>
                    <ChevronDown size={14} /> Expand all
                  </button>
                  <button role="menuitem" onClick={() => {
                    setTreeCollapsed(menuLayerNode, true);
                    setMenu(null);
                  }}>
                    <ChevronRight size={14} /> Collapse all
                  </button>
                  <div className="tree-context-menu-levels" role="group" aria-label="Expand to level">
                    <span>Expand to level</span>
                    {Array.from({ length: menuLayerMaxDepth }, (_, index) => index + 1).map((depth) => (
                      <button
                        key={depth}
                        role="menuitem"
                        aria-label={`Expand to level ${depth}`}
                        onClick={() => {
                          setTreeExpandedToDepth(menuLayerNode, depth);
                          setMenu(null);
                        }}
                      >
                        <ChevronRight size={14} /> Level {depth}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
              <button role="menuitem" onClick={() => {
                const widget = activeScreen?.widgets.find((item) => item.id === menu.id);
                if (widget) beginWidgetRename(widget);
                setMenu(null);
              }}>
                <MoreHorizontal size={14} /> Rename layer
              </button>
              <button role="menuitem" onClick={() => duplicateWidget(menu.id)}>
                <FilePlus2 size={14} /> Duplicate layer
              </button>
              <button
                role="menuitem"
                disabled={menuLayerWidget?.type === "symbol-instance"}
                onClick={() => createSymbolFromLayer(menu.id)}
              >
                <Sparkles size={14} /> Create Symbol
              </button>
              {menuLayerWidget?.type === "symbol-instance" && (
                <>
                  <button role="menuitem" onClick={() => detachSymbolFromLayer(menu.id)}>
                    <X size={14} /> Detach from Symbol
                  </button>
                  {project.symbols
                    .filter((symbol) => symbol.id !== menuLayerWidget.symbolId)
                    .map((symbol) => (
                      <button
                        key={symbol.id}
                        role="menuitem"
                        onClick={() => {
                          editProject((current) => ({
                            ...current,
                            screens: current.screens.map((screen) =>
                              screen.id !== activeScreen?.id
                                ? screen
                                : {
                                    ...screen,
                                    widgets: screen.widgets.map((widget) =>
                                      widget.id === menu.id && widget.type === "symbol-instance"
                                        ? swapSymbolReference(widget, symbol)
                                        : widget,
                                    ),
                                  },
                            ),
                          }));
                          setMenu(null);
                        }}
                      >
                        <Sparkles size={14} /> Swap to {symbol.name}
                      </button>
                    ))}
                </>
              )}
              <button role="menuitem" onClick={() => deleteWidgets([menu.id])}>
                <X size={14} /> Delete layer
              </button>
            </>
          )}
          {menu.kind === "group" && (
            <>
              <button role="menuitem" onClick={() => toggleGroup(menu.id, `semantic:${menu.id}`)}>
                <Folder size={14} /> Toggle group
              </button>
              <button role="menuitem" onClick={() => {
                if (!activeScreen) return;
                editProject((current) => ({
                  ...current,
                  screens: current.screens.map((screen) =>
                    screen.id !== activeScreen.id
                      ? screen
                      : {
                          ...screen,
                          widgets: screen.widgets.map((widget) =>
                            widget.groupId === menu.id
                              ? { ...widget, groupId: undefined }
                              : widget,
                          ),
                        },
                  ),
                }));
                setMenu(null);
              }}>
                <X size={14} /> Ungroup
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}
