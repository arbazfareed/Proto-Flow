/** Adding, changing, renaming and deleting screens. */
import { DEFAULT_DEVICE_PRESET, toScreenDevice } from "../../devices/catalog";
import { type ScreenDevice } from "../../devices/types";
import { inferScreenInputMode } from "../../project/inputModes";
import { createDefaultBreakpoints } from "../../project/responsive";
import { type Screen } from "../../project/schema";
import { findLinksToScreen, repointScreenLinks } from "../../project/screenLinks";
import { nextScreenName } from "../../project/screenNames";
import { useStore } from "../../store";
import { commitScreenRename, editProject } from "./screenActions";
import type { LayersDerivedContext } from "./useLayersDerived";

export type ScreenCommandsContext = LayersDerivedContext & ReturnType<typeof useScreenCommands>;

export function useScreenCommands(ctx: LayersDerivedContext) {
  const { project, setScreenPickerOpen, deviceTargetScreenId, setDeviceTargetScreenId, setPendingScreenDelete, setMenu, activeScreenId, setRenamingScreenId, setRenameDraft, cancelScreenRenameRef, renameDraft } = ctx;
    const addScreen = (device: ScreenDevice) => {
      const name = nextScreenName(project.screens);
      const screen: Screen = {
        id: crypto.randomUUID(),
        name,
        device,
        inputMode: inferScreenInputMode(device),
        breakpoints: createDefaultBreakpoints(device.width, device.height),
        widgets: [],
        interactionRules: [],
      };
      editProject((current) => ({ ...current, screens: [...current.screens, screen] }));
      useStore.getState().setActiveScreen(screen.id);
      setScreenPickerOpen(false);
    };
    const changeScreenDevice = (device: ScreenDevice, scaleWidgets: boolean) => {
      if (!deviceTargetScreenId) return;
      const target = project.screens.find((screen) => screen.id === deviceTargetScreenId);
      if (!target) return;
      const previous = target.device ?? toScreenDevice(DEFAULT_DEVICE_PRESET);
      const scaleX = device.width / previous.width;
      const scaleY = device.height / previous.height;
      editProject((current) => ({
        ...current,
        screens: current.screens.map((screen) =>
          screen.id !== deviceTargetScreenId
            ? screen
            : {
                ...screen,
                device,
                inputMode: inferScreenInputMode(device),
                widgets: scaleWidgets
                  ? screen.widgets.map((widget) => ({
                      ...widget,
                      x: Math.max(-100_000, Math.min(100_000, widget.x * scaleX)),
                      y: Math.max(-100_000, Math.min(100_000, widget.y * scaleY)),
                      width: Math.max(1, widget.width * scaleX),
                      height: Math.max(1, widget.height * scaleY),
                    }))
                  : screen.widgets,
              },
        ),
      }));
      setScreenPickerOpen(false);
      setDeviceTargetScreenId(null);
    };
    const deleteScreen = (screenId: string) => {
      if (project.screens.length <= 1) return;
      // Links from other screens would silently lead nowhere (B84): ask where they should go.
      const linkCount = findLinksToScreen(project, screenId).length;
      if (linkCount > 0) {
        setPendingScreenDelete({ screenId, linkCount });
        setMenu(null);
        return;
      }
      removeScreen(screenId, null);
    };
    const removeScreen = (screenId: string, redirectTo: string | null) => {
      if (project.screens.length <= 1) return;
      const remaining = project.screens.filter((screen) => screen.id !== screenId);
      const deletedStartScreen = project.startScreenId === screenId;
      editProject((current) => {
        const relinked = repointScreenLinks(current, screenId, redirectTo);
        return {
          ...relinked,
          screens: relinked.screens.filter((screen) => screen.id !== screenId),
          variables: current.variables.filter(
            (variable) => variable.scope !== "screen" || variable.screenId !== screenId,
          ),
          startScreenId: deletedStartScreen ? remaining[0].id : current.startScreenId,
        };
      });
      if (activeScreenId === screenId) {
        useStore.getState().setActiveScreen(remaining[0].id);
      }
      setMenu(null);
    };
    const startScreenRename = (screen: Screen) => {
      setRenamingScreenId(screen.id);
      setRenameDraft(screen.name);
    };
    const finishScreenRename = (screenId: string) => {
      if (cancelScreenRenameRef.current) {
        cancelScreenRenameRef.current = false;
        setRenamingScreenId(null);
        return;
      }
      commitScreenRename(screenId, renameDraft);
      setRenamingScreenId(null);
    };
  return { addScreen, changeScreenDevice, deleteScreen, removeScreen, startScreenRename, finishScreenRename };
}
