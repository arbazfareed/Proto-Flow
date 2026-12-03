import { APP_VERSION } from "../appVersion";
import { useStore } from "../store";
import { useWalletStore } from "../wallet/store";
import { Wifi, WifiOff } from "lucide-react";

export { TopBar } from "./shell/TopBar";
export { LeftSidebar } from "./shell/LeftSidebar";
export { CanvasArea } from "./shell/CanvasArea";
export { RightInspector } from "./shell/RightInspector";

export function StatusBar() {
  const zoom = useStore((state) => state.zoom);
  const selectedCount = useStore((state) => state.selectedIds.length);
  const networkStatus = useWalletStore((state) => state.networkStatus);
  const hasSyncedBefore = useWalletStore((state) => state.lastSyncedAt !== null);
  // B16: people who never used the cloud see nothing about it. The cloud status
  // appears only once the wallet has synced at least once.
  const showCloudStatus = networkStatus === "online" || hasSyncedBefore;

  return (
    <footer className="app-statusbar">
      <span><span className="status-indicator" /> Local project</span>
      <span>{Math.round(zoom * 100)}%</span>
      <span>{selectedCount} selected</span>
      <span className="status-spacer" />
      {showCloudStatus && (
        <span className={`network-status network-status-${networkStatus}`} role="status">
          {networkStatus === "online" ? <Wifi size={12} /> : <WifiOff size={12} />}
          {networkStatus === "online"
            ? "Cloud connected"
            : networkStatus === "offline"
              ? "Sync paused — reconnect to use cloud features"
              : "Checking cloud"}
        </span>
      )}
      <span>ProtoFlow {APP_VERSION}</span>
    </footer>
  );
}
