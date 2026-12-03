import { APP_VERSION } from "../../appVersion";
import { type ShapeTool } from "../../canvas/shapeTools";
import { isTextStyleWidget } from "../../canvas/styleInspector";
import { DeviceCategory } from "../../devices/types";
import { HelpLink } from "../../help/HelpLink";
import { ImportedColorToken, ImportedDesignTokens, ImportedTextStyleToken } from "../../project/importedDesignTokens";
import { useStore } from "../../store";
import { ElementLibrary } from "../ElementLibrary";
import { SymbolLibrary } from "../SymbolLibrary";
import { VariablesPanel } from "../VariablesPanel";
import { Bell, Braces, CircleHelp, FileText, FolderOpen, Keyboard, Layers2, MoreHorizontal, Paintbrush, PanelLeftClose, Plus } from "lucide-react";
import { useState } from "react";

export interface LeftSidebarProps {
  onNew: () => void;
  onOpen: () => void;
  onToggle: () => void;
  onOpenPalette: () => void;
  onUpdates: () => void;
  onOpenHelp: () => void;
  onOpenParityDocumentation: () => void;
  onOpenTutorial: () => void;
  activeTool: ShapeTool | null;
  unlockedTools: readonly ShapeTool[];
  onSelectTool: (tool: ShapeTool) => void;
  onAddScreen: (category: DeviceCategory) => void;
  importedDesignTokens: ImportedDesignTokens;
  onApplyImportedColor: (token: ImportedColorToken, usage: "background" | "text" | "border") => void;
  onApplyImportedTextStyle: (token: ImportedTextStyleToken) => void;
}

export function LeftSidebar({
  onNew,
  onOpen,
  onToggle,
  onOpenPalette,
  onUpdates,
  onOpenHelp,
  onOpenParityDocumentation,
  onOpenTutorial,
  activeTool,
  unlockedTools,
  onSelectTool,
  onAddScreen,
  importedDesignTokens,
  onApplyImportedColor,
  onApplyImportedTextStyle,
}: LeftSidebarProps) {
  const project = useStore((state) => state.project);
  const isDirty = useStore((state) => state.isDirty);
  const leftPanelOpen = useStore((state) => state.leftPanelOpen);
  const [sidebarTab, setSidebarTab] = useState<"elements" | "variables">("elements");

  if (!leftPanelOpen) return null;

  return (
    <aside className="sidebar left-sidebar" data-onboarding-target="sidebar">
      <div className="sidebar-heading">
        <span>WORKSPACE</span>
        <HelpLink article="workspace-tour" label="workspace tour" />
        <button className="icon-button small-icon" aria-label="Close workspace panel" onClick={onToggle}>
          <PanelLeftClose size={15} />
        </button>
      </div>
      <div className="workspace-card">
        <div className="workspace-card-icon"><Layers2 size={16} /></div>
        <div className="workspace-card-copy"><strong>My workspace</strong><span>Local projects</span></div>
        <button className="icon-button small-icon" title="Workspace options are coming later" aria-label="Workspace options" disabled><MoreHorizontal size={16} /></button>
      </div>
      <div className="sidebar-section">
        <div className="section-label"><span>PROJECT</span><button className="icon-button small-icon" aria-label="New project" onClick={onNew}><Plus size={15} /></button></div>
        <div className="nav-item active" aria-current="page"><FileText size={16} /><span>{project.name}</span><span className="nav-unsaved">{isDirty ? "•" : ""}</span></div>
        <button className="nav-item" onClick={onOpen}><FolderOpen size={16} /><span>Open project…</span><kbd>Ctrl O</kbd></button>
      </div>
      <div className="sidebar-tabs" role="tablist" aria-label="Sidebar tools">
        <button
          className={`sidebar-tab${sidebarTab === "elements" ? " is-active" : ""}`}
          type="button"
          role="tab"
          aria-selected={sidebarTab === "elements"}
          onClick={() => setSidebarTab("elements")}
        >
          Elements
        </button>
        <button
          className={`sidebar-tab${sidebarTab === "variables" ? " is-active" : ""}`}
          type="button"
          role="tab"
          aria-selected={sidebarTab === "variables"}
          onClick={() => setSidebarTab("variables")}
        >
          <Braces size={13} /> Variables
        </button>
      </div>
      {sidebarTab === "elements" ? (
        <>
          <ElementLibrary
            activeTool={activeTool}
            unlockedTools={unlockedTools}
            mode="sidebar"
            onSelectTool={onSelectTool}
            onAddScreen={onAddScreen}
          />
          <ImportedTokensSection
            tokens={importedDesignTokens}
            onApplyColor={onApplyImportedColor}
            onApplyTextStyle={onApplyImportedTextStyle}
          />
          <SymbolLibrary />
        </>
      ) : <VariablesPanel />}
      <div className="sidebar-footer">
        <button className="nav-item" onClick={onOpenPalette}><Keyboard size={16} /><span>Keyboard shortcuts</span></button>
        <button className="nav-item" onClick={onOpenHelp}><CircleHelp size={16} /><span>Help &amp; docs</span><kbd>F1</kbd></button>
        <button className="nav-item" onClick={onUpdates}><Bell size={16} /><span>Check for updates</span></button>
        <button className="nav-item" onClick={onOpenTutorial}><CircleHelp size={16} /><span>Open tutorial project</span></button>
        <button className="nav-item" onClick={onOpenParityDocumentation}><FileText size={16} /><span>Parity & compatibility</span></button>
        <div className="sidebar-version"><span className="version-pulse" /> ProtoFlow {APP_VERSION} · Local workspace</div>
      </div>
    </aside>
  );
}

export function ImportedTokensSection({
  tokens,
  onApplyColor,
  onApplyTextStyle,
}: {
  tokens: ImportedDesignTokens;
  onApplyColor: (token: ImportedColorToken, usage: "background" | "text" | "border") => void;
  onApplyTextStyle: (token: ImportedTextStyleToken) => void;
}) {
  const hasSelection = useStore((state) => {
    const activeScreenId = state.getActiveScreenId();
    const selectedIds = new Set(state.selectedIds);
    return state.project.screens.some((screen) =>
      screen.id === activeScreenId &&
      screen.widgets.some((widget) => selectedIds.has(widget.id) && !widget.locked),
    );
  });
  const hasTextSelection = useStore((state) => {
    const activeScreenId = state.getActiveScreenId();
    const selectedIds = new Set(state.selectedIds);
    return state.project.screens.some((screen) =>
      screen.id === activeScreenId &&
      screen.widgets.some((widget) =>
        selectedIds.has(widget.id) && !widget.locked && isTextStyleWidget(widget),
      ),
    );
  });
  if (tokens.colors.length === 0 && tokens.textStyles.length === 0) return null;

  return (
    <section className="imported-tokens" aria-label="Imported Tokens">
      <div className="section-label"><span>IMPORTED TOKENS</span><Paintbrush size={13} /></div>
      {tokens.colors.length > 0 && (
        <div className="imported-token-group" aria-label="Imported colors">
          <span className="imported-token-heading">COLORS</span>
          {tokens.colors.map((token) => (
            <div className="imported-color-token" key={`${token.color}-${token.opacity}`}>
              <span
                className="imported-color-swatch"
                aria-hidden="true"
                style={{ backgroundColor: token.color, opacity: token.opacity }}
              />
              <span className="imported-color-value">{token.color}</span>
              <div className="imported-token-actions">
                {token.usages.map((usage) => (
                  <button
                    key={usage}
                    type="button"
                    disabled={!hasSelection}
                    aria-label={`Apply ${usage} ${token.color}`}
                    title={`Apply as ${usage}`}
                    onClick={() => onApplyColor(token, usage)}
                  >
                    {usage === "background" ? "Fill" : usage === "text" ? "Text" : "Border"}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {tokens.textStyles.length > 0 && (
        <div className="imported-token-group" aria-label="Imported text styles">
          <span className="imported-token-heading">TEXT STYLES</span>
          {tokens.textStyles.map((token) => (
            <button
              className="imported-text-token"
              key={`${token.fontFamily}-${token.fontSize}-${token.fontWeight}`}
              type="button"
              disabled={!hasTextSelection}
              aria-label={`Apply ${token.fontFamily} ${token.fontSize}px ${token.fontWeight}`}
              onClick={() => onApplyTextStyle(token)}
            >
              <span style={{
                fontFamily: token.fontFamily,
                fontSize: `${Math.min(16, Math.max(9, token.fontSize))}px`,
                fontWeight: token.fontWeight,
              }}>Aa</span>
              <span>{token.fontFamily}, {token.fontSize}px · {token.fontWeight}</span>
              <small>{token.count}</small>
            </button>
          ))}
        </div>
      )}
      {!hasSelection
        ? <p className="imported-token-hint">Select a canvas element to apply a token.</p>
        : !hasTextSelection
          ? <p className="imported-token-hint">Select a text element to apply a text style.</p>
          : null}
    </section>
  );
}
