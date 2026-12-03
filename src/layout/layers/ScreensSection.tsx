/** The list of screens, with its toolbar and the input-mode choice. */
import { DEFAULT_DEVICE_PRESET, findDevicePreset, toScreenDevice } from "../../devices/catalog";
import { type ScreenInputMode } from "../../project/inputModes";
import { setActiveLayerDragPayload } from "../../project/layerDrag";
import { useStore } from "../../store";
import { ScreenThumbnail } from "../ScreenThumbnail";
import { ScreenIcon } from "../widgetIcons";
import { beginScreenDrag } from "./layerDrag";
import { writeShowAllScreens } from "./layerPreferences";
import { screenIconCategory } from "./layerTreeHelpers";
import { SCREEN_ROW_HEIGHT } from "./layerTypes";
import { editProject } from "./screenActions";
import { Check, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { LayerMoveActionsContext } from "./useLayerMoveActions";

export function ScreensSection({ ctx }: { ctx: LayerMoveActionsContext }) {
  const { activeScreenIndex, project, showAllScreens, setShowAllScreens, setScreenPickerOpen, activeScreen, screenListRef, setScreenScrollTop, screenVirtualizedRange, screensToRender, activeScreenId, draggedScreenId, renamingScreenId, startScreenRename, deleteScreen, setMenu, setDraggedScreenId, screenDragOver, screenDrop, renameDraft, setRenameDraft, finishScreenRename, cancelScreenRenameRef, setRenamingScreenId, activeBreakpointId } = ctx;
  return (
    <>
      <section className="sidebar-section pages-section" aria-label="Screens">
        <div className="section-label">
          <span>SCREENS</span>
          <div className="screen-navigation">
            <span className="screen-position" aria-label={`Screen ${activeScreenIndex + 1} of ${project.screens.length}`}>
              {activeScreenIndex + 1} / {project.screens.length}
            </span>
            <button
              className="screen-show-all"
              type="button"
              aria-label={showAllScreens ? "Show current screen only" : "Show all screens"}
              aria-pressed={showAllScreens}
              title={showAllScreens ? "Show current screen only" : "Show all screens"}
              onClick={() => setShowAllScreens((expanded) => {
                const next = !expanded;
                writeShowAllScreens(next);
                return next;
              })}
            >
              {showAllScreens ? "Current" : "All"}
            </button>
            <button
              className="icon-button small-icon"
              aria-label="Previous screen"
              title="Previous screen"
              disabled={activeScreenIndex <= 0}
              onClick={() => useStore.getState().setActiveScreen(project.screens[activeScreenIndex - 1].id)}
            >
              <ChevronLeft size={15} />
            </button>
            <button
              className="icon-button small-icon"
              aria-label="Next screen"
              title="Next screen"
              disabled={activeScreenIndex < 0 || activeScreenIndex >= project.screens.length - 1}
              onClick={() => useStore.getState().setActiveScreen(project.screens[activeScreenIndex + 1].id)}
            >
              <ChevronRight size={15} />
            </button>
            <button
              className="icon-button small-icon"
              aria-label="Add screen"
              title="Add screen"
              onClick={() => setScreenPickerOpen(true)}
            >
              <Plus size={15} />
            </button>
          </div>
        </div>
        {activeScreen && (
          <label className="screen-input-mode">
            <span>Input mode</span>
            <select
              aria-label="Screen input mode"
              value={activeScreen.inputMode}
              onChange={(event) => {
                const inputMode = event.currentTarget.value as ScreenInputMode;
                editProject((current) => ({
                  ...current,
                  screens: current.screens.map((screen) =>
                    screen.id === activeScreen.id ? { ...screen, inputMode } : screen,
                  ),
                }));
              }}
            >
              <option value="touch">Touch</option>
              <option value="mouse">Mouse</option>
              <option value="both">Both</option>
            </select>
          </label>
        )}
        <div
          className="screen-list"
          role="listbox"
          aria-label="Screens"
          data-onboarding-target="screens"
          ref={screenListRef}
          onScroll={(event) => setScreenScrollTop(event.currentTarget.scrollTop)}
        >
          {showAllScreens && screenVirtualizedRange.topSpacerHeight > 0 && (
            <div style={{ height: screenVirtualizedRange.topSpacerHeight }} aria-hidden="true" />
          )}
          {screensToRender.map((screen) => {
            const screenIndex = project.screens.findIndex((item) => item.id === screen.id);
            const device = screen.device ?? toScreenDevice(DEFAULT_DEVICE_PRESET);
            const deviceName = screen.device?.presetId === "custom"
              ? "Custom size"
              : findDevicePreset(device.presetId)?.name ?? "Desktop";
            const dimensions = `${device.width} × ${device.height}`;
            const normalizedDeviceName = deviceName.toLowerCase().replace(/[×\s]/g, "");
            const deviceDetails = normalizedDeviceName.includes(dimensions.toLowerCase().replace(/[×\s]/g, ""))
              ? deviceName
              : `${deviceName} · ${dimensions}`;
            const screenTooltip = `${screen.name} · ${deviceDetails}`;
            return (
              <div
                className={`page-item${screen.id === activeScreenId ? " selected" : ""}${screen.id === draggedScreenId ? " is-dragging" : ""}`}
                key={screen.id}
                role="option"
                tabIndex={0}
                data-screen-index={screenIndex}
                aria-selected={screen.id === activeScreenId}
                aria-current={screen.id === activeScreenId ? "page" : undefined}
                title={screenTooltip}
                draggable={renamingScreenId !== screen.id}
                onClick={() => useStore.getState().setActiveScreen(screen.id)}
                onDoubleClick={() => startScreenRename(screen)}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget || renamingScreenId === screen.id) return;
                  if (
                    event.key === "ArrowDown" ||
                    event.key === "ArrowUp" ||
                    event.key === "Home" ||
                    event.key === "End"
                  ) {
                    event.preventDefault();
                    const nextIndex = event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? project.screens.length - 1
                        : Math.max(0, Math.min(
                            project.screens.length - 1,
                            screenIndex + (event.key === "ArrowDown" ? 1 : -1),
                          ));
                    if (nextIndex !== screenIndex) {
                      useStore.getState().setActiveScreen(project.screens[nextIndex].id);
                      if (showAllScreens) {
                        const nextOption = screenListRef.current
                          ?.querySelector<HTMLElement>(`[data-screen-index="${nextIndex}"]`);
                        if (nextOption) {
                          nextOption.focus();
                        } else {
                          if (screenListRef.current) {
                            screenListRef.current.scrollTop = nextIndex * SCREEN_ROW_HEIGHT;
                          }
                          window.requestAnimationFrame(() =>
                            window.requestAnimationFrame(() =>
                              screenListRef.current
                                ?.querySelector<HTMLElement>(`[data-screen-index="${nextIndex}"]`)
                                ?.focus(),
                            ),
                          );
                        }
                      } else {
                        window.requestAnimationFrame(() =>
                          screenListRef.current
                            ?.querySelector<HTMLElement>(`[data-screen-index="${nextIndex}"]`)
                            ?.focus(),
                        );
                      }
                    }
                  } else if (event.key === "Enter") {
                    event.preventDefault();
                    useStore.getState().setActiveScreen(screen.id);
                  } else if (event.key === "Delete") {
                    event.preventDefault();
                    deleteScreen(screen.id);
                  }
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setMenu({ kind: "screen", id: screen.id, x: event.clientX, y: event.clientY });
                }}
                onDragStart={(event) => {
                  setDraggedScreenId(screen.id);
                  beginScreenDrag(event, screen);
                  event.dataTransfer.effectAllowed = "copyMove";
                  event.dataTransfer.dropEffect = "move";
                }}
                onDragOver={(event) => screenDragOver(event, screen.id)}
                onDrop={(event) => screenDrop(event, screen.id)}
                onDragEnd={(event) => {
                  setActiveLayerDragPayload(null);
                  setDraggedScreenId(null);
                  delete event.currentTarget.dataset.dropEdge;
                }}
              >
                <div className="page-item-heading">
                  <ScreenIcon category={screenIconCategory(screen.device)} size={16} />
                  {renamingScreenId === screen.id ? (
                    <input
                      className="screen-rename-input"
                      aria-label="Screen name"
                      autoFocus
                      value={renameDraft}
                      onChange={(event) => setRenameDraft(event.target.value)}
                      onBlur={() => finishScreenRename(screen.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") finishScreenRename(screen.id);
                        if (event.key === "Escape") {
                          cancelScreenRenameRef.current = true;
                          setRenamingScreenId(null);
                          event.currentTarget.blur();
                        }
                        event.stopPropagation();
                      }}
                      onClick={(event) => event.stopPropagation()}
                    />
                  ) : (
                    <span className="page-item-name">{screen.name}</span>
                  )}
                  {screen.id === project.startScreenId && (
                    <span className="start-screen-badge" title="Start screen">Start</span>
                  )}
                  {screen.id === activeScreenId && (
                    <span className="screen-active-check" title="Active screen">
                      <Check size={12} aria-hidden="true" />
                    </span>
                  )}
                </div>
                <span className="page-item-device">
                  {deviceDetails}
                </span>
                <ScreenThumbnail
                  screen={screen}
                  breakpointId={screen.id === activeScreenId ? activeBreakpointId : null}
                />
              </div>
            );
          })}
          {showAllScreens && screenVirtualizedRange.bottomSpacerHeight > 0 && (
            <div style={{ height: screenVirtualizedRange.bottomSpacerHeight }} aria-hidden="true" />
          )}
        </div>
      </section>
    </>
  );
}
