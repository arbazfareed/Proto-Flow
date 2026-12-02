/** Changing, deleting and duplicating widgets, and creating symbols from them. */
import { mapWidgetsDeep } from "../../project/dynamicPanels";
import { type Widget } from "../../project/schema";
import { createSymbolDefinition, createSymbolInstance, expandSymbolInstance, replaceWidgetsWithSymbolInstance } from "../../project/symbols";
import { useStore } from "../../store";
import { editProject } from "./screenActions";
import type { ScreenCommandsContext } from "./useScreenCommands";

export type WidgetCommandsContext = ScreenCommandsContext & ReturnType<typeof useWidgetCommands>;

export function useWidgetCommands(ctx: ScreenCommandsContext) {
  const { activeScreen, setMenu, setSymbolNameError, setSymbolNameDialog, project } = ctx;
    const setWidgetProperty = (widgetId: string, patch: Partial<Widget>) => {
      if (!activeScreen) return;
      editProject((current) => ({
        ...current,
        screens: current.screens.map((screen) =>
          screen.id !== activeScreen.id
            ? screen
            : {
                ...screen,
                widgets: mapWidgetsDeep(screen.widgets, (widget) =>
                  widget.id === widgetId ? { ...widget, ...patch } : widget,
                ),
              },
        ),
      }));
    };
    const deleteWidgets = (widgetIds: string[]) => {
      if (!activeScreen) return;
      const ids = new Set(widgetIds);
      editProject((current) => ({
        ...current,
        screens: current.screens.map((screen) =>
          screen.id !== activeScreen.id
            ? screen
            : { ...screen, widgets: mapWidgetsDeep(screen.widgets, (widget) => ids.has(widget.id) ? null : widget) },
        ),
      }));
      const current = useStore.getState();
      current.select(current.selectedIds.filter((id) => !ids.has(id)));
      setMenu(null);
    };
    const duplicateWidget = (widgetId: string) => {
      if (!activeScreen) return;
      const source = activeScreen.widgets.find((widget) => widget.id === widgetId);
      if (!source) return;
      const duplicate: Widget = {
        ...source,
        id: crypto.randomUUID(),
        name: source.name ? `${source.name} copy`.slice(0, 120) : undefined,
        x: source.x + 16,
        y: source.y + 16,
        zIndex: Math.max(0, ...activeScreen.widgets.map((widget) => widget.zIndex)) + 1,
      };
      editProject((current) => ({
        ...current,
        screens: current.screens.map((screen) =>
          screen.id === activeScreen.id
            ? { ...screen, widgets: [...screen.widgets, duplicate] }
            : screen,
        ),
      }));
      useStore.getState().select([duplicate.id]);
      setMenu(null);
    };
    const createSymbolFromLayer = (widgetId: string) => {
      if (!activeScreen) return;
      const current = useStore.getState();
      const selectedIds = current.selectedIds.includes(widgetId)
        ? current.selectedIds
        : [widgetId];
      const selected = activeScreen.widgets.filter((widget) => selectedIds.includes(widget.id));
      if (selected.length === 0) return;
      const defaultName = selected.length === 1
        ? selected[0].name ?? selected[0].type
        : `${selected.length} layers`;
      setSymbolNameError("");
      setSymbolNameDialog({ widgetId, defaultName });
      setMenu(null);
    };
    const saveSymbolFromLayer = (name: string, widgetId: string) => {
      const current = useStore.getState();
      const screenId = current.getActiveScreenId();
      const screen = current.project.screens.find((item) => item.id === screenId);
      if (!screen) return;
      const selectedIds = current.selectedIds.includes(widgetId)
        ? current.selectedIds
        : [widgetId];
      const selected = screen.widgets.filter((widget) => selectedIds.includes(widget.id));
      if (selected.length === 0) return;
      try {
        const symbol = createSymbolDefinition(name, selected);
        const ids = new Set(selected.map((widget) => widget.id));
        const instance = createSymbolInstance(
          symbol,
          Math.min(...selected.map((widget) => widget.x)),
          Math.min(...selected.map((widget) => widget.y)),
          0,
        );
        const parentId = selected[0].groupId;
        if (parentId && !ids.has(parentId) &&
          selected.every((widget) => widget.groupId === parentId)) {
          instance.groupId = parentId;
        }
        const replacementWidgets = replaceWidgetsWithSymbolInstance(
          screen.widgets,
          ids,
          instance,
        );
        current.setProject({
          ...current.project,
          updatedAt: new Date().toISOString(),
          symbols: [...current.project.symbols, symbol],
          screens: current.project.screens.map((item) =>
            item.id === screen.id
              ? {
                  ...item,
                  widgets: replacementWidgets,
                }
              : item,
          ),
        });
        useStore.getState().select([instance.id]);
        setSymbolNameDialog(null);
        setSymbolNameError("");
      } catch (error) {
        setSymbolNameError(error instanceof Error ? error.message : "Could not create symbol.");
      }
    };
    const detachSymbolFromLayer = (widgetId: string) => {
      if (!activeScreen) return;
      const instance = activeScreen.widgets.find((widget) => widget.id === widgetId);
      const symbol = instance?.symbolId
        ? project.symbols.find((item) => item.id === instance.symbolId)
        : undefined;
      if (!instance || !symbol) return;
      const detached = expandSymbolInstance(instance, symbol);
      editProject((current) => ({
        ...current,
        screens: current.screens.map((screen) =>
          screen.id === activeScreen.id
            ? {
                ...screen,
                widgets: screen.widgets.flatMap((widget) =>
                  widget.id === instance.id ? detached : [widget],
                ),
              }
            : screen,
        ),
      }));
      useStore.getState().select(detached.map((widget) => widget.id));
      setMenu(null);
    };
  return { setWidgetProperty, deleteWidgets, duplicateWidget, createSymbolFromLayer, saveSymbolFromLayer, detachSymbolFromLayer };
}
