import { useStore } from "../../store";
import { useWalletStore } from "../../wallet/store";
import { WalletHistoryDialog } from "../WalletHistoryDialog";
import { isTauri } from "@tauri-apps/api/core";
import { ArrowDownToLine, ChevronDown, CircleAlert, CloudUpload, Code2, Coins, FilePlus2, FolderOpen, MessageSquareText, Minus, MonitorPlay, Pencil, Redo2, RefreshCw, Search, Settings, Square, Undo2, UsersRound, WifiOff, X, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatRefillCountdown, formatWalletSyncAge } from "./shellHelpers";

export interface TopBarProps {
  onRenameProject: (name: string) => void;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenPalette: () => void;
  onOpenPreview: () => void;
  onImportCode: () => void;
  onPublishCloudPreview: () => void;
  onOpenCollaboration: () => void;
  onExportReactCode: () => void;
  onExportHtml: () => void;
  onOpenWallet: () => void;
  onOpenPrivacySettings: () => void;
  onOpenBetaFeedback: () => void;
  onNotify: (message: string, isError?: boolean) => void;
  onStartDragging: () => void;
  onWindowAction: (action: "minimize" | "maximize" | "close") => void;
}

export function TopBar({
  onRenameProject,
  onNew,
  onOpen,
  onSave,
  onSaveAs,
  onUndo,
  onRedo,
  onOpenPalette,
  onOpenPreview,
  onImportCode,
  onPublishCloudPreview,
  onOpenCollaboration,
  onExportReactCode,
  onExportHtml,
  onOpenWallet,
  onOpenPrivacySettings,
  onOpenBetaFeedback,
  onNotify,
  onStartDragging,
  onWindowAction,
}: TopBarProps) {
  const projectName = useStore((state) => state.project.name);
  const isDirty = useStore((state) => state.isDirty);
  const [isRenamingProject, setIsRenamingProject] = useState(false);
  const [projectNameDraft, setProjectNameDraft] = useState(projectName);
  const projectNameInputRef = useRef<HTMLInputElement>(null);
  const canUndo = useStore((state) => state.past.length > 0);
  const canRedo = useStore((state) => state.future.length > 0);
  const walletBalance = useWalletStore((state) => state.balance);
  const walletStatus = useWalletStore((state) => state.status);
  const networkStatus = useWalletStore((state) => state.networkStatus);
  const lifetimeGranted = useWalletStore((state) => state.lifetimeGranted);
  const lifetimeSpent = useWalletStore((state) => state.lifetimeSpent);
  const recentLedger = useWalletStore((state) => state.recentLedger);
  const lastSyncedAt = useWalletStore((state) => state.lastSyncedAt);
  const claimable = useWalletStore((state) => state.claimable);
  const nextClaimAt = useWalletStore((state) => state.nextClaimAt);
  const walletError = useWalletStore((state) => state.error);
  const walletEmail = useWalletStore((state) => state.email);
  const walletJwt = useWalletStore((state) => state.jwt);
  const syncWallet = useWalletStore((state) => state.sync);
  const claimDaily = useWalletStore((state) => state.claimDaily);
  // Until a balance has been loaded (first launch, offline, cloud unreachable) the balance is
  // unknown, not 0, so no number is shown (B15).
  const balanceKnown = lastSyncedAt !== null;
  const [walletMenuOpen, setWalletMenuOpen] = useState(false);
  const [walletHistoryOpen, setWalletHistoryOpen] = useState(false);
  const [claimingDaily, setClaimingDaily] = useState(false);
  const [walletClock, setWalletClock] = useState(Date.now());
  const walletMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!walletMenuOpen) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (event.target instanceof Node && !walletMenuRef.current?.contains(event.target)) {
        setWalletMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setWalletMenuOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [walletMenuOpen]);

  useEffect(() => {
    if (!walletMenuOpen) return;
    setWalletClock(Date.now());
    const interval = window.setInterval(() => setWalletClock(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, [walletMenuOpen]);

  const beginProjectRename = () => {
    // Treat the default title as a hint so the first typed character replaces it.
    // Existing names are selected after focus so users can replace them in one step.
    setProjectNameDraft(projectName === "Untitled project" ? "" : projectName);
    setIsRenamingProject(true);
  };
  const finishProjectRename = () => {
    const nextName = projectNameDraft.trim().slice(0, 120);
    if (nextName && nextName !== projectName) onRenameProject(nextName);
    setIsRenamingProject(false);
  };
  const claimDailyCredits = async () => {
    setClaimingDaily(true);
    const previousBalance = useWalletStore.getState().balance;
    try {
      const claimed = await claimDaily();
      if (claimed) {
        const granted = useWalletStore.getState().balance - previousBalance;
        onNotify(`Daily refill: +${granted} credits`);
      }
    } finally {
      setClaimingDaily(false);
    }
  };

  return (
    <header
      className="topbar"
      data-onboarding-target="topbar"
      data-tauri-drag-region
      onMouseDown={(event) => {
        if (
          event.button === 0 &&
          !(event.target instanceof HTMLElement &&
            event.target.closest("button, input, a, [role='button'], [role='dialog']"))
        ) {
          onStartDragging();
        }
      }}
    >
      <div className="brand-lockup" data-tauri-drag-region>
        <div className="brand-mark" aria-hidden="true"><span>PF</span></div>
        <span className="brand-name">proto<span>flow</span></span>
        <div className="topbar-divider" />
        <div className="document-heading">
          {isRenamingProject ? (
            <input
              ref={projectNameInputRef}
              className="document-name-input"
              aria-label="Project name"
              value={projectNameDraft}
              placeholder={projectName === "Untitled project" ? "Untitled project" : "Project name"}
              maxLength={120}
              autoFocus
              onFocus={(event) => {
                if (projectNameDraft) event.currentTarget.select();
              }}
              onChange={(event) => setProjectNameDraft(event.currentTarget.value)}
              onBlur={finishProjectRename}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  finishProjectRename();
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  setProjectNameDraft(projectName);
                  setIsRenamingProject(false);
                }
              }}
            />
          ) : (
            <button
              type="button"
              className="document-name document-name-button"
              title="Rename project"
              aria-label={`Rename project: ${projectName}`}
              onClick={beginProjectRename}
            >
              <span>{projectName}</span><Pencil size={11} aria-hidden="true" />
            </button>
          )}
          <span className={`save-state ${isDirty ? "is-dirty" : ""}`}>
            <span className="state-dot" />
            <span className="save-state-label">
              {isDirty ? "Unsaved changes" : "All changes saved"}
            </span>
          </span>
        </div>
      </div>
      <div className="topbar-actions">
        <button
          className="icon-button topbar-icon topbar-settings-trigger"
          title="Settings"
          aria-label="Open settings"
          onClick={onOpenPrivacySettings}
        >
          <Settings size={17} strokeWidth={2.1} />
        </button>
        <button className="icon-button topbar-icon" title="New project (Ctrl+N)" aria-label="New project" onClick={onNew}>
          <FilePlus2 size={16} />
        </button>
        <button className="icon-button topbar-icon" title="Open project (Ctrl+O)" aria-label="Open project" onClick={onOpen}>
          <FolderOpen size={16} />
        </button>
        <button className="icon-button topbar-icon" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!canUndo} onClick={onUndo}>
          <Undo2 size={16} />
        </button>
        <button className="icon-button topbar-icon" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!canRedo} onClick={onRedo}>
          <Redo2 size={16} />
        </button>
        <div className="topbar-divider compact-divider" />
        <button
          className="button button-quiet command-trigger"
          aria-label="Quick actions"
          aria-keyshortcuts="Control+K Meta+K"
          title="Search commands (Ctrl/Cmd+K)"
          onClick={onOpenPalette}
        >
          <Search size={14} aria-hidden="true" />
          <span>Quick actions</span><kbd>Ctrl K</kbd>
        </button>
        <button
          className="button button-secondary"
          title="Download a local .pflow project copy — no cloud required"
          aria-label="Download .pflow project"
          onClick={onSaveAs}
        >
          <ArrowDownToLine size={14} /> Download .pflow
        </button>
        <button className="button button-primary" title="Save project" aria-label="Save project" onClick={onSave}>
          Save <kbd>Ctrl S</kbd>
        </button>
        <button className="button button-secondary" aria-label="Open preview" title="Open live preview" onClick={onOpenPreview}>
          <MonitorPlay size={14} /> Preview
        </button>
        <button className="button button-secondary import-code-trigger" aria-label="Import Code" title="Import HTML, CSS, and JavaScript into the canvas" onClick={onImportCode}>
          <Code2 size={14} /> Import Code
        </button>
        {/* Always visible at normal window sizes (B58): sharing is a primary action. */}
        <button className="button button-share" aria-label="Share" title="Share a link to this prototype" onClick={onPublishCloudPreview}>
          <CloudUpload size={14} /> Share
        </button>
        <button className="button button-secondary" aria-label="Collaborate" title="Start or join a real-time collaboration session" onClick={onOpenCollaboration}>
          <UsersRound size={14} /> Collaborate
        </button>
        <button className="button button-secondary" aria-label="Export code with React" title="Export a React and Tailwind project (the project ZIP uses 3 cloud credits; single-file JSX is free)" onClick={onExportReactCode}>
          <Code2 size={14} /> Export code
        </button>
        <button className="button button-secondary" aria-label="Export HTML bundle" title="Export a free offline HTML bundle" onClick={onExportHtml}>
          <ArrowDownToLine size={14} /> Export HTML
        </button>
        <div className="wallet-menu-anchor" ref={walletMenuRef}>
          <button
            className={`wallet-balance-pill wallet-balance-${!balanceKnown ? "unknown" : walletBalance < 5 ? "low" : walletBalance < 20 ? "medium" : "healthy"}`}
            onClick={() => setWalletMenuOpen((open) => !open)}
            aria-label={balanceKnown ? `${walletBalance} credits; open wallet details` : "Credits not loaded yet; open wallet details"}
            aria-expanded={walletMenuOpen}
            aria-controls="wallet-balance-menu"
          >
            <Zap size={13} />
            <span>{balanceKnown ? `${walletBalance} Credits` : "Credits"}</span>
            <ChevronDown size={12} />
          </button>
          {walletMenuOpen && (
            <section
              className="wallet-balance-menu"
              id="wallet-balance-menu"
              role="dialog"
              aria-label="Wallet balance and usage"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <header className="wallet-menu-heading">
                <div>
                  <span className="eyebrow">FREE WALLET</span>
                  <strong><Coins size={15} /> {balanceKnown ? `${walletBalance} credits` : "Credits not loaded yet"}</strong>
                </div>
                <button
                  className="icon-button small-icon"
                  title="Refresh balance"
                  aria-label="Refresh wallet balance"
                  onClick={() => void syncWallet()}
                  disabled={walletStatus === "loading"}
                >
                  <RefreshCw size={14} />
                </button>
              </header>
              {balanceKnown && (
                <div className="wallet-menu-totals">
                  <span>Lifetime granted <strong>{lifetimeGranted}</strong></span>
                  <span>Lifetime spent <strong>{lifetimeSpent}</strong></span>
                </div>
              )}
              {(walletStatus === "offline" || networkStatus === "offline") && (
                <p className="wallet-menu-status"><WifiOff size={13} /> Offline — last synced {lastSyncedAt ? formatWalletSyncAge(lastSyncedAt) : "unknown"}</p>
              )}
              {walletStatus === "online" && networkStatus !== "offline" && lastSyncedAt && (
                <p className="wallet-menu-status">Last synced {formatWalletSyncAge(lastSyncedAt)}</p>
              )}
              {walletStatus === "loading" && <p className="wallet-menu-status">Syncing wallet…</p>}
              {walletError && <p className="wallet-menu-error" role="status"><CircleAlert size={13} /> {walletError}</p>}
              <div className="wallet-menu-history">
                <div className="wallet-menu-section-title">Recent activity</div>
                {recentLedger.length === 0 ? (
                  <p className="wallet-menu-empty">No wallet activity yet.</p>
                ) : recentLedger.slice(0, 20).map((entry) => (
                  <div className="wallet-ledger-entry" key={entry.id}>
                    <span>{entry.reason.replaceAll("_", " ")}</span>
                    <strong className={entry.delta > 0 ? "is-credit" : "is-debit"}>
                      {entry.delta > 0 ? "+" : ""}{entry.delta}
                    </strong>
                    <time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleDateString()}</time>
                  </div>
                ))}
              </div>
              <button
                className="wallet-menu-link"
                onClick={() => {
                  setWalletMenuOpen(false);
                  setWalletHistoryOpen(true);
                }}
                disabled={!walletJwt || walletStatus !== "online" || networkStatus !== "online"}
                title={!walletJwt ? "Connect to view full usage history" : undefined}
              >
                View full history
              </button>
              {claimable && walletStatus === "online" && networkStatus === "online" ? (
                <button
                  className="button button-primary wallet-claim-button"
                  onClick={() => void claimDailyCredits()}
                  disabled={claimingDaily}
                >
                  {claimingDaily ? "Claiming…" : "Claim Daily +20"}
                </button>
              ) : (
                <p className="wallet-menu-refill-countdown">
                  {walletBalance >= 100
                    ? "Wallet full · 100-credit cap"
                    : walletStatus === "offline" || networkStatus === "offline"
                      ? "Reconnect to claim your daily refill"
                      : formatRefillCountdown(nextClaimAt, walletClock)}
                  {nextClaimAt && walletBalance < 100 && (
                    <time dateTime={nextClaimAt} title={new Date(nextClaimAt).toLocaleString()}>
                      {` · ${new Date(nextClaimAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`}
                    </time>
                  )}
                </p>
              )}
              {(!claimable || networkStatus !== "online") &&
                walletStatus === "online" &&
                walletBalance < 100 && (
                <button className="button button-primary wallet-claim-button" disabled>
                  Claim Daily +20
                </button>
                )}
              <button
                className="wallet-menu-link"
                onClick={() => {
                  setWalletMenuOpen(false);
                  onOpenWallet();
                }}
              >
                {walletEmail ? `Signed in as ${walletEmail}` : "Sign in to sync across devices"}
              </button>
              <button
                className="wallet-menu-link"
                onClick={() => {
                  setWalletMenuOpen(false);
                  onOpenWallet();
                }}
              >
                Wallet settings
              </button>
            </section>
          )}
        </div>
        <button
          className="icon-button topbar-icon"
          title="Share beta feedback"
          aria-label="Share beta feedback"
          onClick={onOpenBetaFeedback}
        >
          <MessageSquareText size={15} />
        </button>
        {walletHistoryOpen && walletJwt && (
          <WalletHistoryDialog token={walletJwt} onClose={() => setWalletHistoryOpen(false)} />
        )}
        {isTauri() && (
          <div className="window-controls" aria-label="Window controls">
            <button className="window-control" aria-label="Minimize window" onClick={() => onWindowAction("minimize")}><Minus size={14} /></button>
            <button className="window-control" aria-label="Maximize window" onClick={() => onWindowAction("maximize")}><Square size={11} /></button>
            <button className="window-control window-close" aria-label="Close window" onClick={() => onWindowAction("close")}><X size={14} /></button>
          </div>
        )}
      </div>
    </header>
  );
}
