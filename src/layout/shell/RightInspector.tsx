import { getShapeToolDefinition } from "../../canvas/shapeTools";
import { HelpLink } from "../../help/HelpLink";
import { collectWidgetsDeep, getActivePanelState } from "../../project/dynamicPanels";
import { useStore } from "../../store";
import { InteractionBuilder } from "../InteractionBuilder";
import { ResponsivePanel } from "../ResponsiveControls";
import { ScreenLayerSidebar } from "../ScreenLayerSidebar";
import { WidgetIcon } from "../widgetIcons";
import { WidgetNotesPanel } from "../WidgetNotes";
import { ArrowRight, Bell, Layers2, Lock, PanelRightClose, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DynamicPanelSection } from "./DynamicPanelSection";
import { GeometrySection } from "./GeometrySection";
import { RepeaterBindingSection, RepeaterSection } from "./RepeaterSections";
import { getEditorBreakpointId, getInspectorWidgets } from "./shellHelpers";
import { StyleSection } from "./StyleSection";
import { TextSizeControl } from "./TextSizeControl";
import { WidgetPropertiesSection } from "./WidgetPropertiesSection";

export interface RightInspectorProps {
  onToggle: () => void;
  onUpdates: () => void;
  onRename: (name: string) => void;
  tutorialProjectId: string | null;
}

export function RightInspector({ onToggle, onUpdates, onRename, tutorialProjectId }: RightInspectorProps) {
  const inspectorTab = useStore((state) => state.inspectorTab);
  const setInspectorTab = useStore((state) => state.setInspectorTab);
  const project = useStore((state) => state.project);
  const [projectNameDraft, setProjectNameDraft] = useState(project.name);
  const activeScreenId = useStore((state) => state.getActiveScreenId());
  const activeBreakpointId = useStore((state) => state.activeBreakpointId);
  const selectedIds = useStore((state) => state.selectedIds);
  const activeRepeaterEdit = useStore((state) => state.activeRepeaterEdit);
  const filePath = useStore((state) => state.filePath);
  const rightPanelOpen = useStore((state) => state.rightPanelOpen);
  const dockRef = useRef<HTMLElement>(null);
  const displayPath = filePath ? filePath.replaceAll("\\", "/").split("/").at(-1) : "Not saved yet";
  useEffect(() => {
    setProjectNameDraft(project.name);
  }, [project.name]);
  const finishProjectNameEdit = () => {
    const nextName = projectNameDraft.trim().slice(0, 120);
    setProjectNameDraft(nextName || project.name);
    if (nextName && nextName !== project.name) onRename(nextName);
  };
  const selectedScreen = project.screens.find((screen) => screen.id === activeScreenId);
  const selectedWidgets =
    selectedScreen ? collectWidgetsDeep(selectedScreen.widgets).filter(
      (widget) => selectedIds.includes(widget.id),
    ) : [];
  const selectedWidget = selectedWidgets.length === 1 ? selectedWidgets[0] : undefined;
  const designWidgets = selectedScreen
    ? getInspectorWidgets(
        selectedScreen,
        getEditorBreakpointId(selectedScreen, activeBreakpointId),
      ).filter((widget) => selectedIds.includes(widget.id))
    : [];
  const designWidget = designWidgets.length === 1 ? designWidgets[0] : undefined;
  useEffect(() => {
    if (selectedWidget?.type !== "dynamic-panel") return;
    const state = getActivePanelState(selectedWidget);
    if (state) {
      useStore.getState().setActivePanelEdit({
        panelId: selectedWidget.id,
        stateId: state.id,
      });
    }
  }, [selectedWidget?.id]);
  useEffect(() => {
    if (selectedWidget?.type === "repeater") {
      useStore.getState().setActivePanelEdit(null);
      useStore.getState().setActiveRepeaterEdit(selectedWidget.id);
    } else if (
      selectedWidget &&
      selectedWidget.groupId !== activeRepeaterEdit
    ) {
      useStore.getState().setActiveRepeaterEdit(null);
    }
  }, [selectedWidget?.groupId, selectedWidget?.id, selectedWidget?.type]);
  // B48: when something is selected, its settings come first. The dock keeps its old scroll
  // position otherwise, which can leave the settings scrolled out of view.
  const hasSelection = selectedWidgets.length > 0;
  const selectionKey = selectedWidgets.map((widget) => widget.id).join(",");
  useEffect(() => {
    if (hasSelection && dockRef.current) dockRef.current.scrollTop = 0;
  }, [hasSelection, selectionKey, rightPanelOpen]);
  const selectedDefinition = selectedWidget
    ? getShapeToolDefinition(selectedWidget.type)
    : undefined;
  const selectedLabelValue =
    selectedWidget?.props.label ?? selectedWidget?.props.text ?? selectedWidget?.props.fileName;
  const selectedLabel =
    typeof selectedLabelValue === "string" && selectedLabelValue.trim()
      ? selectedLabelValue.trim()
      : selectedDefinition?.label ?? selectedWidget?.type;

  if (!rightPanelOpen) return null;

  return (
    <aside id="right-inspector" ref={dockRef} className="sidebar inspector right-dock" data-onboarding-target="inspector">
      <div className="right-dock-header">
        <span className="right-dock-title">LAYERS &amp; INSPECTOR</span>
        <button className="icon-button small-icon" aria-label="Close right sidebar" onClick={onToggle}><PanelRightClose size={15} /></button>
      </div>
      <TextSizeControl widgets={designWidgets} />
      <section className="right-inspector-panel" aria-label="Inspector">
      <div className="inspector-top">
        <div><span className="inspector-overline">INSPECTOR</span><h2>{selectedWidget ? selectedLabel : selectedWidgets.length > 1 ? `${selectedWidgets.length} items selected` : "Select an element"}</h2></div>
        <HelpLink article="geometry-inspector" label="inspector" />
      </div>
      <div className="inspector-body">
        {selectedWidget ? (
          <div className="inspector-selection" aria-label="Selected element identity">
            <span className="inspector-placeholder-icon">
              <WidgetIcon type={selectedWidget.type} size={17} />
            </span>
            <span className="inspector-selection-copy">
              <strong>{selectedDefinition?.label ?? selectedWidget.type}</strong>
              <code>{selectedWidget.type}</code>
            </span>
            {selectedWidget.locked && <Lock size={14} aria-label="Locked" />}
          </div>
        ) : selectedWidgets.length > 1 ? (
          <div className="inspector-selection" aria-label={`${selectedWidgets.length} selected elements`}>
            <span className="inspector-placeholder-icon"><Layers2 size={17} /></span>
            <span>{selectedWidgets.length} elements selected</span>
          </div>
        ) : (
          <div className="inspector-placeholder"><span className="inspector-placeholder-icon"><Layers2 size={17} /></span><span>Select an element on the canvas or in Layers to inspect it.</span></div>
        )}
        <div className="inspector-tabs" role="tablist" aria-label="Inspector panels">
          <button
            id="inspector-design-tab"
            role="tab"
            aria-selected={inspectorTab === "design"}
            aria-controls="inspector-design-panel"
            className={inspectorTab === "design" ? "inspector-tab is-active" : "inspector-tab"}
            onClick={() => setInspectorTab("design")}
          >
            Design
          </button>
          <button
            id="inspector-responsive-tab"
            role="tab"
            aria-selected={inspectorTab === "responsive"}
            aria-controls="inspector-responsive-panel"
            className={inspectorTab === "responsive" ? "inspector-tab is-active" : "inspector-tab"}
            onClick={() => setInspectorTab("responsive")}
            disabled={selectedWidgets.length === 0}
          >
            Responsive
          </button>
          <button
            id="inspector-interactions-tab"
            role="tab"
            aria-selected={inspectorTab === "interactions"}
            aria-controls="inspector-interactions-panel"
            className={inspectorTab === "interactions" ? "inspector-tab is-active" : "inspector-tab"}
            onClick={() => setInspectorTab("interactions")}
            disabled={!selectedWidget}
          >
            Interactions
          </button>
          <button
            id="inspector-notes-tab"
            role="tab"
            aria-selected={inspectorTab === "notes"}
            aria-controls="inspector-notes-panel"
            className={inspectorTab === "notes" ? "inspector-tab is-active" : "inspector-tab"}
            onClick={() => setInspectorTab("notes")}
            disabled={!selectedWidget}
          >
            Notes
          </button>
        </div>
        {inspectorTab === "design" ? (
          <div id="inspector-design-panel" role="tabpanel" aria-labelledby="inspector-design-tab">
            <GeometrySection widgets={designWidgets} />
            <StyleSection widgets={designWidgets} />
            {designWidget && selectedScreen && (
              <WidgetPropertiesSection widget={designWidget} screenId={selectedScreen.id} />
            )}
            {selectedWidget?.type === "dynamic-panel" && selectedScreen && (
              <DynamicPanelSection screen={selectedScreen} widget={selectedWidget} />
            )}
            {selectedWidget?.type === "repeater" && selectedScreen && (
              <RepeaterSection screen={selectedScreen} widget={selectedWidget} />
            )}
            {selectedWidget && selectedScreen && (
              <RepeaterBindingSection screen={selectedScreen} widget={selectedWidget} />
            )}
          </div>
        ) : inspectorTab === "responsive" && selectedWidgets.length > 0 && selectedScreen ? (
          <div id="inspector-responsive-panel" role="tabpanel" aria-labelledby="inspector-responsive-tab">
            <ResponsivePanel screen={selectedScreen} widgets={selectedWidgets} />
          </div>
        ) : inspectorTab === "interactions" && selectedWidget && selectedScreen ? (
          <div id="inspector-interactions-panel" role="tabpanel" aria-labelledby="inspector-interactions-tab">
            <InteractionBuilder project={project} screen={selectedScreen} widget={selectedWidget} />
          </div>
        ) : inspectorTab === "notes" && selectedWidget ? (
          <div id="inspector-notes-panel" role="tabpanel" aria-labelledby="inspector-notes-tab">
            <WidgetNotesPanel widget={selectedWidget} />
          </div>
        ) : null}
        {/* B48: project details and updates only show when nothing is selected, so the widget's own settings stay in view. */}
        {!hasSelection && (
          <>
            <div className="inspector-rule" />
            <div className="section-label inspector-project-label"><span>PROJECT DETAILS</span></div>
            <label className="field-label" htmlFor="project-name">Project name</label>
            <input
              id="project-name"
              className="text-field"
              value={projectNameDraft}
              maxLength={120}
              aria-required="true"
              onChange={(event) => setProjectNameDraft(event.currentTarget.value)}
              onBlur={finishProjectNameEdit}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.currentTarget.blur();
                } else if (event.key === "Escape") {
                  setProjectNameDraft(project.name);
                }
              }}
            />
            <p className="field-hint">A name helps keep your ideas organized.</p>
            <div className="inspector-rule" />
            <div className="detail-row"><span>File</span><span className={`file-value ${filePath ? "" : "muted-value"}`} title={filePath ?? "Not saved yet"}>{displayPath}</span></div>
            <div className="detail-row"><span>Format</span><span className="format-chip">.pflow <span>v1</span></span></div>
            <div className="detail-row"><span>Screens</span><span>{project.screens.length}</span></div>
            <div className="detail-row"><span>Widgets</span><span>{project.screens.reduce((total, screen) => total + collectWidgetsDeep(screen.widgets).length, 0)}</span></div>
            <div className="inspector-rule" />
            <div className="section-label update-label"><span>UPDATES</span><Sparkles size={14} /></div>
            <div className="update-card">
              <div className="update-card-icon"><Bell size={15} /></div>
              <div><strong>Stay up to date</strong><p>ProtoFlow checks for signed releases when the app starts.</p></div>
            </div>
            <button className="button button-quiet update-check" onClick={onUpdates}>Check for updates <ArrowRight size={14} /></button>
            <div className="inspector-rule" />
            <div className="recovery-note"><span>Unsaved projects are autosaved on this device every 30 seconds.</span></div>
          </>
        )}
      </div>
      <div className="inspector-footer"><span>Project schema</span><span className="schema-version">{project.schemaVersion}</span></div>
      </section>
      <div className="layers-dock-body" aria-label="Screens and layers">
        <ScreenLayerSidebar tutorialProjectId={tutorialProjectId} />
      </div>
    </aside>
  );
}
