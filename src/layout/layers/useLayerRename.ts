/** Renaming a layer in place. */
import { type Widget } from "../../project/schema";
import { widgetLabel } from "../widgetLabel";
import type { LayerBulkActionsContext } from "./useLayerBulkActions";

export type LayerRenameContext = LayerBulkActionsContext & ReturnType<typeof useLayerRename>;

export function useLayerRename(ctx: LayerBulkActionsContext) {
  const { setRenamingWidgetId, setRenameDraft, cancelWidgetRenameRef, renameDraft, hierarchyWidgets, setWidgetProperty } = ctx;
    const beginWidgetRename = (widget: Widget) => {
      setRenamingWidgetId(widget.id);
      setRenameDraft(widgetLabel(widget));
    };
    const finishWidgetRename = (widgetId: string) => {
      if (cancelWidgetRenameRef.current) {
        cancelWidgetRenameRef.current = false;
        setRenamingWidgetId(null);
        return;
      }
      const name = renameDraft.trim().slice(0, 120);
      if (name && hierarchyWidgets.find((widget) => widget.id === widgetId)?.name !== name) {
        setWidgetProperty(widgetId, { name });
      }
      setRenamingWidgetId(null);
    };
  return { beginWidgetRename, finishWidgetRename };
}
