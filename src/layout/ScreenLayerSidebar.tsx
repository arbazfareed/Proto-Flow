import { DevicePicker } from "../devices/DevicePicker";
import { DeleteScreenDialog } from "./DeleteScreenDialog";
import { itemCountLabel } from "./itemCountLabel";
import { LAYER_VIEW_MODES, type LayerViewMode } from "./layerGrouping";
import { SymbolNameDialog } from "./SymbolNameDialog";
import { Eye, EyeOff, Lock, Search, Unlock, X } from "lucide-react";
import type { ScreenLayerSidebarProps } from "./layers/layerTypes";
import { useLayersState } from "./layers/useLayersState";
import { useLayersEffects } from "./layers/useLayersEffects";
import { useLayersDerived } from "./layers/useLayersDerived";
import { useScreenCommands } from "./layers/useScreenCommands";
import { useWidgetCommands } from "./layers/useWidgetCommands";
import { useLayerCollapse } from "./layers/useLayerCollapse";
import { useLayerBulkActions } from "./layers/useLayerBulkActions";
import { useLayerRename } from "./layers/useLayerRename";
import { useLayerNavigation } from "./layers/useLayerNavigation";
import { useLayerDragDrop } from "./layers/useLayerDragDrop";
import { useLayerRows } from "./layers/useLayerRows";
import { useLayerMoveActions } from "./layers/useLayerMoveActions";
import { ScreensSection } from "./layers/ScreensSection";
import { LayerTreeBody } from "./layers/LayerTreeBody";
import { CategoryMenu } from "./layers/CategoryMenu";
import { LayerContextMenu } from "./layers/LayerContextMenu";
import { MovePicker } from "./layers/MovePicker";

export function ScreenLayerSidebar(props: ScreenLayerSidebarProps) {
  const ctx1 = { ...props, ...useLayersState(props) };
  useLayersEffects(ctx1);
  const ctx2 = { ...ctx1, ...useLayersDerived(ctx1) };
  const ctx3 = { ...ctx2, ...useScreenCommands(ctx2) };
  const ctx4 = { ...ctx3, ...useWidgetCommands(ctx3) };
  const ctx5 = { ...ctx4, ...useLayerCollapse(ctx4) };
  const ctx6 = { ...ctx5, ...useLayerBulkActions(ctx5) };
  const ctx7 = { ...ctx6, ...useLayerRename(ctx6) };
  const ctx8 = { ...ctx7, ...useLayerNavigation(ctx7) };
  const ctx9 = { ...ctx8, ...useLayerDragDrop(ctx8) };
  const ctx10 = { ...ctx9, ...useLayerRows(ctx9) };
  const ctx11 = { ...ctx10, ...useLayerMoveActions(ctx10) };
  const { activeScreen, setAllVisibility, setAllLockState, layerMode, updateLayerPreferences, categorySearch, setCategorySearch, pendingScreenDelete, project, setPendingScreenDelete, removeScreen, symbolNameDialog, symbolNameError, setSymbolNameDialog, setSymbolNameError, saveSymbolFromLayer, deviceTargetScreenId, screenPickerOpen, setScreenPickerOpen, setDeviceTargetScreenId, addScreen, changeScreenDevice } = ctx11;

  return (
    <>

        <ScreensSection ctx={ctx11} />

      <section className="sidebar-section layers-section" aria-label="Layers">
        <div className="layer-tree-toolbar">
          <div className="layer-tree-title">
            <span>LAYERS</span>
            <span className="layer-count">
              {itemCountLabel(activeScreen?.widgets.length ?? 0)}
            </span>
          </div>
          <div className="layer-tree-controls">
            <button
              className="layer-tree-action"
              disabled={!activeScreen?.widgets.length}
              aria-label={activeScreen?.widgets.some((widget) => !widget.visible) ? "Show all layers" : "Hide all layers"}
              title={activeScreen?.widgets.some((widget) => !widget.visible) ? "Show all layers" : "Hide all layers"}
              onClick={setAllVisibility}
            >
              {activeScreen?.widgets.some((widget) => !widget.visible) ? <Eye size={13} /> : <EyeOff size={13} />}
            </button>
            <button
              className="layer-tree-action"
              disabled={!activeScreen?.widgets.length}
              aria-label={activeScreen?.widgets.every((widget) => widget.locked) ? "Unlock all layers" : "Lock all layers"}
              title={activeScreen?.widgets.every((widget) => widget.locked) ? "Unlock all layers" : "Lock all layers"}
              onClick={setAllLockState}
            >
              {activeScreen?.widgets.every((widget) => widget.locked) ? <Unlock size={13} /> : <Lock size={13} />}
            </button>
            <select
              className="layer-view-mode"
              aria-label="Layer view mode"
              value={layerMode}
              onChange={(event) => updateLayerPreferences((current) => ({
                ...current,
                mode: event.target.value as LayerViewMode,
              }))}
            >
              {LAYER_VIEW_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {mode === "category" ? "By Category" : mode === "z-order" ? "Hierarchy" : "By Type"}
                </option>
              ))}
            </select>
          </div>
        </div>
        <label className="layer-search">
          <Search size={13} aria-hidden="true" />
          <input
            aria-label="Search layers"
            type="search"
            placeholder="Search layers"
            value={categorySearch}
            onChange={(event) => setCategorySearch(event.target.value)}
          />
          {categorySearch && (
            <button
              className="layer-search-clear"
              aria-label="Clear layer search"
              onClick={() => setCategorySearch("")}
            >
              <X size={12} />
            </button>
          )}
        </label>

        <LayerTreeBody ctx={ctx11} />
      </section>


        <CategoryMenu ctx={ctx11} />


        <LayerContextMenu ctx={ctx11} />


        <MovePicker ctx={ctx11} />

      {pendingScreenDelete && (
        <DeleteScreenDialog
          screenName={project.screens.find((screen) => screen.id === pendingScreenDelete.screenId)?.name ?? "this screen"}
          linkCount={pendingScreenDelete.linkCount}
          otherScreens={project.screens.filter((screen) => screen.id !== pendingScreenDelete.screenId)}
          onCancel={() => setPendingScreenDelete(null)}
          onConfirm={(redirectTo) => {
            removeScreen(pendingScreenDelete.screenId, redirectTo);
            setPendingScreenDelete(null);
          }}
        />
      )}

      {symbolNameDialog && (
        <SymbolNameDialog
          defaultName={symbolNameDialog.defaultName}
          error={symbolNameError}
          onCancel={() => {
            setSymbolNameDialog(null);
            setSymbolNameError("");
          }}
          onSubmit={(name) => saveSymbolFromLayer(name, symbolNameDialog.widgetId)}
        />
      )}

      <DevicePicker
        mode={deviceTargetScreenId ? "change" : "create"}
        open={screenPickerOpen}
        currentDevice={
          deviceTargetScreenId
            ? project.screens.find((screen) => screen.id === deviceTargetScreenId)?.device
            : undefined
        }
        onClose={() => {
          setScreenPickerOpen(false);
          setDeviceTargetScreenId(null);
        }}
        onCreate={addScreen}
        onChange={changeScreenDevice}
      />
    </>
  );
}
