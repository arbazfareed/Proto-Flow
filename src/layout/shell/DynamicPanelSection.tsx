import { HelpLink } from "../../help/HelpLink";
import { type DynamicPanelState, getActivePanelState, getPanelStates, updatePanelState, withPanelStates } from "../../project/dynamicPanels";
import { Project, Widget } from "../../project/schema";
import { createWidgetCopies } from "../../project/widgetClipboard";
import { useStore } from "../../store";

export function copyPanelWidgets(widgets: Widget[], parentIds = new Map<string, string>()): Widget[] {
  const copies = createWidgetCopies(widgets, [], { x: 0, y: 0 });
  return copies.map((copy, index) => {
    const source = widgets[index];
    return {
      ...copy,
      zIndex: source.zIndex,
      groupId: source.groupId
        ? parentIds.get(source.groupId) ?? copy.groupId
        : undefined,
    };
  });
}

export function DynamicPanelSection({ screen, widget }: { screen: Project["screens"][number]; widget: Widget }) {
  const editingScope = useStore((state) => state.activePanelEdit);
  const states = getPanelStates(widget);
  const activeState = getActivePanelState(widget);
  const isEditing = editingScope?.panelId === widget.id && editingScope.stateId === activeState?.id;

  const update = (transform: (panel: Widget, current: DynamicPanelState[]) => Widget) => {
    const current = useStore.getState();
    current.setProject({
      ...current.project,
      updatedAt: new Date().toISOString(),
      screens: current.project.screens.map((item) =>
        item.id === screen.id
          ? {
              ...item,
              widgets: updatePanelState(item.widgets, widget.id, transform),
            }
          : item,
      ),
    });
  };

  const selectState = (stateId: string) => {
    update((panel, current) => withPanelStates(panel, current, stateId));
    useStore.getState().setActivePanelEdit({ panelId: widget.id, stateId });
  };

  const addState = () => {
    const state: DynamicPanelState = {
      id: crypto.randomUUID(),
      name: `State ${states.length + 1}`,
      widgets: [],
    };
    update((panel, current) => withPanelStates(panel, [...current, state], state.id));
    useStore.getState().setActivePanelEdit({ panelId: widget.id, stateId: state.id });
  };

  const renameState = (stateId: string, name: string) => {
    const normalized = name.trim().slice(0, 120);
    if (!normalized) return;
    update((panel, current) => withPanelStates(
      panel,
      current.map((state) => state.id === stateId ? { ...state, name: normalized } : state),
    ));
  };

  const duplicateState = () => {
    if (!activeState) return;
    const duplicate: DynamicPanelState = {
      id: crypto.randomUUID(),
      name: `${activeState.name} copy`,
      widgets: copyPanelWidgets(activeState.widgets, new Map([[widget.id, widget.id]])),
    };
    update((panel, current) => withPanelStates(panel, [...current, duplicate], duplicate.id));
    useStore.getState().setActivePanelEdit({ panelId: widget.id, stateId: duplicate.id });
  };

  const deleteState = (stateId: string) => {
    if (states.length <= 1) return;
    const remaining = states.filter((state) => state.id !== stateId);
    update((panel) => withPanelStates(panel, remaining));
    const nextActive = remaining.find((state) => state.id === widget.props.activeStateId) ?? remaining[0];
    useStore.getState().setActivePanelEdit({ panelId: widget.id, stateId: nextActive.id });
  };

  const moveState = (stateId: string, offset: number) => {
    const index = states.findIndex((state) => state.id === stateId);
    const targetIndex = index + offset;
    if (index < 0 || targetIndex < 0 || targetIndex >= states.length) return;
    const reordered = [...states];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);
    update((panel) => withPanelStates(panel, reordered, panel.props.activeStateId));
  };

  return (
    <section className="inspector-section dynamic-panel-section" aria-label="Dynamic panel states">
      <div className="section-label"><span>STATES</span><HelpLink article="dynamic-panels" label="dynamic panels" /></div>
      {states.map((state, index) => (
        <div className={`dynamic-panel-state${state.id === activeState?.id ? " is-active" : ""}`} key={state.id}>
          <button
            className="button button-quiet"
            // B48: no aria-label here. It read "Show Your details" while the visible text is
            // "Your details 3", which fails WCAG 2.5.3 (label in name). The name is now the visible text.
            title={`Show ${state.name}`}
            aria-pressed={state.id === activeState?.id}
            onClick={() => selectState(state.id)}
          >
            {state.name} <span>{state.widgets.length}</span>
          </button>
          <input
            className="text-field"
            aria-label={`Rename ${state.name}`}
            defaultValue={state.name}
            onBlur={(event) => renameState(state.id, event.currentTarget.value)}
          />
          <button className="icon-button small-icon" aria-label={`Move ${state.name} up`} disabled={index === 0} onClick={() => moveState(state.id, -1)}>↑</button>
          <button className="icon-button small-icon" aria-label={`Move ${state.name} down`} disabled={index === states.length - 1} onClick={() => moveState(state.id, 1)}>↓</button>
          <button className="icon-button small-icon" aria-label={`Duplicate ${state.name}`} onClick={duplicateState}>＋</button>
          <button className="icon-button small-icon" aria-label={`Delete ${state.name}`} disabled={states.length <= 1} onClick={() => deleteState(state.id)}>×</button>
        </div>
      ))}
      <div className="dynamic-panel-state-actions">
        <button className="button button-quiet" onClick={addState}>Add state</button>
        <button
          className="button button-quiet"
          aria-pressed={isEditing}
          onClick={() => activeState && useStore.getState().setActivePanelEdit(
            isEditing ? null : { panelId: widget.id, stateId: activeState.id },
          )}
          disabled={!activeState}
        >
          {isEditing ? "Stop editing state" : "Edit active state"}
        </button>
      </div>
      <p className="field-hint">Select a state, then add or arrange its widgets on the canvas.</p>
    </section>
  );
}
