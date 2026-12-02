/** The dialog for editing the text of a symbol instance. */
import { SymbolNameDialog } from "../../layout/SymbolNameDialog";
import type { CanvasPointerContext } from "./useCanvasPointerHandlers";

export function CanvasSymbolDialogs({ ctx }: { ctx: CanvasPointerContext }) {
  const { symbolTextOverrideDialog, setSymbolTextOverrideDialog, setSymbolTextOverride } = ctx;
  return (
    <>
      {symbolTextOverrideDialog && (
        <SymbolNameDialog
          defaultName={String(
            symbolTextOverrideDialog.masterWidget.props[symbolTextOverrideDialog.property] ?? "",
          )}
          eyebrow="SYMBOL INSTANCE"
          title="Override text"
          fieldLabel="Text content"
          submitLabel="Apply override"
          onCancel={() => setSymbolTextOverrideDialog(null)}
          onSubmit={(value) => {
            setSymbolTextOverride(
              symbolTextOverrideDialog.instance,
              symbolTextOverrideDialog.masterWidget,
              symbolTextOverrideDialog.property,
              value,
            );
            setSymbolTextOverrideDialog(null);
          }}
        />
      )}
    </>
  );
}
