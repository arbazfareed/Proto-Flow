/** The Layers panel's store values, state and refs. */
import { DEFAULT_DEVICE_PRESET } from "../../devices/catalog";
import { getWidgetViewportOverflow } from "../../devices/frame";
import { collectWidgetsDeep } from "../../project/dynamicPanels";
import { resolveActiveBreakpoint, resolveWidgetsForBreakpoint } from "../../project/responsive";
import { useStore } from "../../store";
import { useSettledHoveredWidget } from "../useSettledHoveredWidget";
import { readCollapsedGroups, readLayerTreePreferences, readShowAllScreens } from "./layerPreferences";
import { type DropIndicator, type LayerDropIndicator, type MenuState } from "./layerTypes";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ScreenLayerSidebarProps } from "./layerTypes";

export type LayersStateContext = ScreenLayerSidebarProps & ReturnType<typeof useLayersState>;

export function useLayersState(ctx: ScreenLayerSidebarProps) {
  const { tutorialProjectId } = ctx;
    const project = useStore((state) => state.project);
    const activeScreenId = useStore((state) => state.getActiveScreenId());
    const activeBreakpointId = useStore((state) => state.activeBreakpointId);
    const selectedIds = useStore((state) => state.selectedIds);
    const hoveredWidgetId = useSettledHoveredWidget();
    const activeScreen = project.screens.find((screen) => screen.id === activeScreenId);
    const activeBreakpoint = useMemo(
      () => activeScreen ? resolveActiveBreakpoint(activeScreen, activeBreakpointId) : undefined,
      [activeScreen, activeBreakpointId],
    );
    const hierarchyWidgets = useMemo(() => {
      if (!activeScreen || !activeBreakpoint) return [];
      return resolveWidgetsForBreakpoint(
        collectWidgetsDeep(activeScreen.widgets),
        activeBreakpoint,
        activeScreen.device?.width ?? DEFAULT_DEVICE_PRESET.viewport.width,
        activeScreen.device?.height ?? DEFAULT_DEVICE_PRESET.viewport.height,
        activeScreen.compactLayout,
      );
    }, [activeScreen, activeBreakpoint]);
    const overflowByWidgetId = useMemo(() => {
      const overflows = new Map<string, number>();
      if (!activeBreakpoint) return overflows;
      for (const widget of hierarchyWidgets) {
        if (!widget.visible) continue;
        const overflow = getWidgetViewportOverflow(widget, activeBreakpoint);
        if (overflow > 0) overflows.set(widget.id, overflow);
      }
      return overflows;
    }, [activeBreakpoint, hierarchyWidgets]);
    const [menu, setMenu] = useState<MenuState>(null);
    const [pendingScreenDelete, setPendingScreenDelete] = useState<{ screenId: string; linkCount: number } | null>(null);
    const [symbolNameDialog, setSymbolNameDialog] = useState<{
      widgetId: string;
      defaultName: string;
    } | null>(null);
    const [symbolNameError, setSymbolNameError] = useState("");
    const [renamingScreenId, setRenamingScreenId] = useState<string | null>(null);
    const [renamingWidgetId, setRenamingWidgetId] = useState<string | null>(null);
    const [renameDraft, setRenameDraft] = useState("");
    const [screenPickerOpen, setScreenPickerOpen] = useState(false);
    const [deviceTargetScreenId, setDeviceTargetScreenId] = useState<string | null>(null);
    const [draggedScreenId, setDraggedScreenId] = useState<string | null>(null);
    const [showAllScreens, setShowAllScreens] = useState(readShowAllScreens);
    const previousScreenListMode = useRef<boolean | null>(null);
    const [draggedLayerIds, setDraggedLayerIds] = useState<string[]>([]);
    const [dropIndicator, setDropIndicator] = useState<LayerDropIndicator>(null);
    const [draggingOutsideTree, setDraggingOutsideTree] = useState(false);
    const [collapsedByScreen, setCollapsedByScreen] = useState(() =>
      readCollapsedGroups(project.id),
    );
    const collapsedByScreenRef = useRef(collapsedByScreen);
    collapsedByScreenRef.current = collapsedByScreen;
    const [layerPreferences, setLayerPreferences] = useState(() =>
      readLayerTreePreferences(project.id),
    );
    const [categorySearch, setCategorySearch] = useState("");
    const [categoryMenu, setCategoryMenu] = useState<{ id: string; x: number; y: number } | null>(null);
    const [draggedCategoryId, setDraggedCategoryId] = useState<string | null>(null);
    const [categoryDropIndicator, setCategoryDropIndicator] = useState<DropIndicator>(null);
    useEffect(() => {
      if (tutorialProjectId) {
        if (previousScreenListMode.current === null) {
          previousScreenListMode.current = showAllScreens;
        }
        setShowAllScreens(true);
      } else if (previousScreenListMode.current !== null) {
        setShowAllScreens(previousScreenListMode.current);
        previousScreenListMode.current = null;
      }
    }, [showAllScreens, tutorialProjectId]);
    const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
    const [renameGroupDraft, setRenameGroupDraft] = useState("");
    const [movePickerOpen, setMovePickerOpen] = useState(false);
    const [layerScrollTop, setLayerScrollTop] = useState(0);
    const [layerViewportHeight, setLayerViewportHeight] = useState(300);
    const [screenScrollTop, setScreenScrollTop] = useState(0);
    const [screenViewportHeight, setScreenViewportHeight] = useState(240);
    const [recentWidgetIds, setRecentWidgetIds] = useState<Set<string>>(() => new Set());
    const cancelScreenRenameRef = useRef(false);
    const cancelWidgetRenameRef = useRef(false);
    const layerTreeRef = useRef<HTMLDivElement>(null);
    const screenListRef = useRef<HTMLDivElement>(null);
    const previousWidgetIdsRef = useRef<{ screenId: string; ids: Set<string> } | null>(null);
    const previousFocusWidgetRef = useRef<{ screenId: string; widgetId: string | null } | null>(null);
    const recentWidgetTimersRef = useRef(new Map<string, number>());
    const autoExpandTimerRef = useRef<number | null>(null);
    const autoExpandTargetRef = useRef<string | null>(null);
    const collapseAnimationsRef = useRef(
      new Map<string, { timer: number; animations: Animation[] }>(),
    );
  return { project, activeScreenId, activeBreakpointId, selectedIds, hoveredWidgetId, activeScreen, activeBreakpoint, hierarchyWidgets, overflowByWidgetId, menu, setMenu, pendingScreenDelete, setPendingScreenDelete, symbolNameDialog, setSymbolNameDialog, symbolNameError, setSymbolNameError, renamingScreenId, setRenamingScreenId, renamingWidgetId, setRenamingWidgetId, renameDraft, setRenameDraft, screenPickerOpen, setScreenPickerOpen, deviceTargetScreenId, setDeviceTargetScreenId, draggedScreenId, setDraggedScreenId, showAllScreens, setShowAllScreens, draggedLayerIds, setDraggedLayerIds, dropIndicator, setDropIndicator, draggingOutsideTree, setDraggingOutsideTree, collapsedByScreen, setCollapsedByScreen, collapsedByScreenRef, layerPreferences, setLayerPreferences, categorySearch, setCategorySearch, categoryMenu, setCategoryMenu, draggedCategoryId, setDraggedCategoryId, categoryDropIndicator, setCategoryDropIndicator, renamingGroupId, setRenamingGroupId, renameGroupDraft, setRenameGroupDraft, movePickerOpen, setMovePickerOpen, layerScrollTop, setLayerScrollTop, layerViewportHeight, setLayerViewportHeight, screenScrollTop, setScreenScrollTop, screenViewportHeight, setScreenViewportHeight, recentWidgetIds, setRecentWidgetIds, cancelScreenRenameRef, cancelWidgetRenameRef, layerTreeRef, screenListRef, previousWidgetIdsRef, previousFocusWidgetRef, recentWidgetTimersRef, autoExpandTimerRef, autoExpandTargetRef, collapseAnimationsRef };
}
