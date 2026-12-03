import { HelpLink } from "../../help/HelpLink";
import { collectWidgetsDeep } from "../../project/dynamicPanels";
import { getRepeaterDataset, getRepeaterTemplate, parseRepeaterCsv, parseRepeaterDataset, repeaterDataBytes, repeaterDatasetToCsv, updateRepeater } from "../../project/repeaters";
import { Project, Widget } from "../../project/schema";
import { useStore } from "../../store";
import { useState } from "react";

export function RepeaterSection({ screen, widget }: { screen: Project["screens"][number]; widget: Widget }) {
  const [error, setError] = useState<string | null>(null);
  const [newField, setNewField] = useState("");
  const dataset = getRepeaterDataset(widget);
  const template = getRepeaterTemplate(widget);
  const editing = useStore((state) => state.activeRepeaterEdit === widget.id);
  const fields = [...new Set(dataset.flatMap((record) => Object.keys(record)))];

  const update = (props: Record<string, unknown>) => {
    const current = useStore.getState();
    current.setProject({
      ...current.project,
      updatedAt: new Date().toISOString(),
      screens: current.project.screens.map((item) =>
        item.id === screen.id
          ? {
              ...item,
              widgets: updateRepeater(item.widgets, widget.id, (repeater) => ({
                ...repeater,
                props: { ...repeater.props, ...props },
              })),
            }
          : item,
      ),
    });
    setError(null);
  };

  const applyDataset = (value: unknown) => {
    const next = parseRepeaterDataset(value);
    update({ dataset: next });
  };

  const downloadCsv = () => {
    const url = URL.createObjectURL(new Blob([repeaterDatasetToCsv(dataset)], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${widget.name ?? "repeater"}-data.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="inspector-section repeater-section" aria-label="Repeater data">
      <div className="section-label"><span>REPEATER</span><HelpLink article="repeaters" label="repeaters" /></div>
      <label className="field-label" htmlFor="repeater-layout">Row layout</label>
      <select
        id="repeater-layout"
        className="text-field"
        value={widget.props.layout === "horizontal" || widget.props.layout === "grid" ? widget.props.layout : "vertical"}
        onChange={(event) => update({ layout: event.currentTarget.value })}
      >
        <option value="vertical">Vertical</option>
        <option value="horizontal">Horizontal</option>
        <option value="grid">Grid</option>
      </select>
      <label className="field-label" htmlFor="repeater-gap">Row gap</label>
      <input
        id="repeater-gap"
        className="text-field"
        type="number"
        min={0}
        value={typeof widget.props.gap === "number" ? widget.props.gap : 8}
        onChange={(event) => update({ gap: Math.max(0, Number(event.currentTarget.value) || 0) })}
      />
      <div className="dynamic-panel-state-actions">
        <button
          className="button button-quiet"
          aria-pressed={editing}
          onClick={() => useStore.getState().setActiveRepeaterEdit(editing ? null : widget.id)}
        >
          {editing ? "Stop editing template" : "Edit row template"}
        </button>
      </div>
      <p className="field-hint">{template.length} template widgets. Bind a text widget with {"{{item.field}}"}.</p>
      <div className="section-label"><span>DATASET ({dataset.length}/1,000)</span></div>
      <div className="dynamic-panel-state-actions">
        <input
          className="text-field"
          aria-label="New dataset field"
          placeholder="Field name"
          value={newField}
          onChange={(event) => setNewField(event.currentTarget.value)}
        />
        <button
          className="button button-quiet"
          disabled={!newField.trim() || fields.includes(newField.trim())}
          onClick={() => {
            const field = newField.trim();
            update({
              dataset: dataset.length > 0
                ? dataset.map((record) => ({ ...record, [field]: "" }))
                : [{ [field]: "" }],
            });
            setNewField("");
          }}
        >Add field</button>
        <button
          className="button button-quiet"
          disabled={dataset.length >= 1_000}
          onClick={() => applyDataset([...dataset, Object.fromEntries(fields.map((field) => [field, ""]))])}
        >Add record</button>
        <button className="button button-quiet" onClick={downloadCsv}>Export CSV</button>
        <label className="button button-quiet">
          Import CSV/JSON
          <input
            type="file"
            accept=".csv,.json,text/csv,application/json"
            hidden
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (!file) return;
              void file.text().then((contents) => {
                try {
                  applyDataset(file.name.toLowerCase().endsWith(".json")
                    ? JSON.parse(contents) as unknown
                    : parseRepeaterCsv(contents));
                } catch (cause) {
                  setError(cause instanceof Error ? cause.message : "Could not import repeater data.");
                }
              }).catch((cause: unknown) => {
                setError(cause instanceof Error ? cause.message : "Could not read the selected file.");
              });
              event.currentTarget.value = "";
            }}
          />
        </label>
      </div>
      {fields.length > 0 && (
        <div className="repeater-data-table-wrap">
          <table className="repeater-data-table">
            <thead><tr>{fields.map((field) => <th key={field}>{field}</th>)}<th>Row</th></tr></thead>
            <tbody>
              {dataset.map((record, rowIndex) => (
                <tr key={rowIndex}>
                  {fields.map((field) => (
                    <td key={field}>
                      <input
                        className="text-field"
                        aria-label={`Row ${rowIndex + 1} ${field}`}
                        value={record[field] === null ? "" : String(record[field] ?? "")}
                        onChange={(event) => update({
                          dataset: dataset.map((row, index) => index === rowIndex
                            ? { ...row, [field]: event.currentTarget.value }
                            : row),
                        })}
                      />
                    </td>
                  ))}
                  <td><button className="icon-button small-icon" aria-label={`Delete row ${rowIndex + 1}`} onClick={() => update({ dataset: dataset.filter((_, index) => index !== rowIndex) })}>×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {repeaterDataBytes(dataset) > 100 * 1024 && (
        <p className="field-hint" role="status">Dataset exceeds 100 KB and may increase project file size.</p>
      )}
      {error && <p className="field-hint" role="alert">{error}</p>}
    </section>
  );
}

export function RepeaterBindingSection({ screen, widget }: { screen: Project["screens"][number]; widget: Widget }) {
  const repeater = widget.groupId
    ? collectWidgetsDeep(screen.widgets).find((candidate) =>
        candidate.id === widget.groupId && candidate.type === "repeater",
      )
    : undefined;
  if (!repeater) return null;
  const fields = [...new Set(getRepeaterDataset(repeater).flatMap((record) => Object.keys(record)))];
  const property = widget.type === "image"
    ? "src"
    : typeof widget.props.text === "string"
      ? "text"
      : "label";
  const current = widget.props[property];
  const bindingMatch = typeof current === "string"
    ? current.match(/^\{\{\s*item\.([\w$.-]+)\s*\}\}$/)
    : null;
  const visibleWhen = typeof widget.props.visibleWhen === "object" &&
    widget.props.visibleWhen !== null && !Array.isArray(widget.props.visibleWhen)
    ? widget.props.visibleWhen as Record<string, unknown>
    : undefined;

  const updateTemplateProps = (props: Record<string, unknown>) => {
    const currentStore = useStore.getState();
    currentStore.setProject({
      ...currentStore.project,
      updatedAt: new Date().toISOString(),
      screens: currentStore.project.screens.map((item) => item.id === screen.id
        ? {
            ...item,
            widgets: updateRepeater(item.widgets, repeater.id, (container) => ({
              ...container,
              props: {
                ...container.props,
                rowTemplate: {
                  widgets: getRepeaterTemplate(container).map((candidate) =>
                    candidate.id === widget.id
                      ? { ...candidate, props: { ...candidate.props, ...props } }
                      : candidate,
                  ),
                },
              },
            })),
          }
        : item),
    });
  };

  const bindField = (field: string) => {
    const currentStore = useStore.getState();
    currentStore.setProject({
      ...currentStore.project,
      updatedAt: new Date().toISOString(),
      screens: currentStore.project.screens.map((item) => item.id === screen.id
        ? {
            ...item,
            widgets: updateRepeater(item.widgets, repeater.id, (container) => {
              const binding = typeof container.props.itemBinding === "object" &&
                container.props.itemBinding !== null && !Array.isArray(container.props.itemBinding)
                ? container.props.itemBinding as Record<string, unknown>
                : {};
              const nextBindings = Object.fromEntries(Object.entries(binding)
                .filter(([, id]) => id !== widget.id));
              if (field) nextBindings[field] = widget.id;
              const template = getRepeaterTemplate(container).map((candidate) =>
                candidate.id === widget.id
                  ? { ...candidate, props: { ...candidate.props, [property]: field ? `{{item.${field}}}` : "" } }
                  : candidate,
              );
              return {
                ...container,
                props: {
                  ...container.props,
                  itemBinding: nextBindings,
                  rowTemplate: { widgets: template },
                },
              };
            }),
          }
        : item),
    });
  };

  return (
    <section className="inspector-section" aria-label="Repeater item binding">
      <div className="section-label"><span>REPEATER BINDING</span></div>
      <label className="field-label" htmlFor="repeater-binding">Dataset field</label>
      <select
        id="repeater-binding"
        className="text-field"
        value={bindingMatch?.[1] ?? ""}
        onChange={(event) => bindField(event.currentTarget.value)}
      >
        <option value="">No field binding</option>
        {fields.map((field) => <option key={field} value={field}>{field}</option>)}
      </select>
      <label className="field-label repeater-visibility-toggle">
        <input
          type="checkbox"
          checked={Boolean(visibleWhen)}
          onChange={(event) => updateTemplateProps({
            visibleWhen: event.currentTarget.checked
              ? { field: fields[0] ?? "", operator: "equals", value: "" }
              : undefined,
          })}
        />
        Conditional visibility per row
      </label>
      {visibleWhen && (
        <>
          <label className="field-label" htmlFor="repeater-visibility-field">Show when field</label>
          <select
            id="repeater-visibility-field"
            className="text-field"
            value={typeof visibleWhen.field === "string" ? visibleWhen.field : ""}
            onChange={(event) => updateTemplateProps({
              visibleWhen: { ...visibleWhen, field: event.currentTarget.value },
            })}
          >
            <option value="">Choose field</option>
            {fields.map((field) => <option key={field} value={field}>{field}</option>)}
          </select>
          <select
            aria-label="Visibility comparison"
            className="text-field"
            value={typeof visibleWhen.operator === "string" ? visibleWhen.operator : "equals"}
            onChange={(event) => updateTemplateProps({
              visibleWhen: { ...visibleWhen, operator: event.currentTarget.value },
            })}
          >
            <option value="equals">Equals</option>
            <option value="notEquals">Does not equal</option>
            <option value="contains">Contains</option>
            <option value="greaterThan">Greater than</option>
            <option value="lessThan">Less than</option>
          </select>
          <input
            className="text-field"
            aria-label="Visibility value"
            value={String(visibleWhen.value ?? "")}
            onChange={(event) => {
              const field = typeof visibleWhen.field === "string" ? visibleWhen.field : "";
              const sample = getRepeaterDataset(repeater)[0]?.[field];
              const raw = event.currentTarget.value;
              const value = typeof sample === "number"
                ? Number(raw)
                : typeof sample === "boolean"
                  ? raw === "true"
                  : raw;
              updateTemplateProps({ visibleWhen: { ...visibleWhen, value } });
            }}
          />
        </>
      )}
    </section>
  );
}
