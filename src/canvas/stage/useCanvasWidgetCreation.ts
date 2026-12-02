/** Adding widgets to the canvas, including pictures from files and web addresses. */
import { DEFAULT_DEVICE_PRESET, toScreenDevice } from "../../devices/catalog";
import { getSafeAreaBounds } from "../../devices/frame";
import { addWidgetsToPanelState, getPanelStates } from "../../project/dynamicPanels";
import { containerAdoptsWidget, getSelectedContainingParentId, isWidgetContainedBy, isWidgetContainer, syncWidgetGroupIdsToContainment } from "../../project/layers";
import { mergeActiveRepeaterWidgets } from "../../project/repeaters";
import { useStore } from "../../store";
import { getImageDataByteSize, getInlineImageBytes, IMAGE_ASSET_THRESHOLD, type ImportedImage, MAX_INLINE_IMAGE_BYTES, readImageFile, readImageUrl } from "../images";
import { readableTextColour } from "../readableText";
import { createShapeWidget, getShapeDefinition, measureTextBounds, type ShapeTool } from "../shapes";
import { type CanvasPoint, snapWidgetPosition } from "../snapping";
import { TEXT_FIRST_WIDGET_TYPES } from "./canvasTypes";
import { getCanvasWidgets, updateWidgetProps } from "./canvasWidgets";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { type FormEvent, useCallback } from "react";
import type { CanvasViewportContext } from "./useCanvasViewport";

export type CanvasCreationContext = CanvasViewportContext & ReturnType<typeof useCanvasWidgetCreation>;

export function useCanvasWidgetCreation(ctx: CanvasViewportContext) {
  const { onNotify, altHeldRef, guideTimerRef, setGuides, imageUrlLoading, setImageUrlLoading, imageUrlDraft, selectedIds, screenWidgets, activeDevice, setImageUrlDialogOpen, setImageUrlDraft, imageTargetRef, imageInputRef } = ctx;
    const createWidgetAt = useCallback(
      (
        type: ShapeTool,
        position: CanvasPoint,
        bounds?: { width: number; height: number; points?: number[] },
        altKey = altHeldRef.current,
        dropParentId?: string | null,
      ): string | null => {
        const current = useStore.getState();
        const screen = current.project.screens.find(
          (item) => item.id === current.getActiveScreenId(),
        );
        const device = screen?.device ?? toScreenDevice(DEFAULT_DEVICE_PRESET);
        if (!screen) return null;

        const definition = getShapeDefinition(type);
        if (!definition) return null;
        let width = bounds?.width ?? definition.width;
        let height = bounds?.height ?? definition.height;
        let props = { ...definition.props };
        if (bounds?.points) props.points = bounds.points;

        if (type === "text") {
          const text = typeof props.text === "string" ? props.text : "Text";
          const fontSize = typeof props.fontSize === "number" ? props.fontSize : 24;
          const fontFamily =
            typeof props.fontFamily === "string" ? props.fontFamily : "Arial";
          const fontWeight =
            typeof props.fontWeight === "string" ? props.fontWeight : "normal";
          const lineHeight =
            typeof props.lineHeight === "number" ? props.lineHeight : 1.2;
          if (!bounds) {
            const measured = measureTextBounds(
              text,
              fontFamily,
              fontSize,
              fontWeight,
              lineHeight,
            );
            width = measured.width;
            height = measured.height;
          } else {
            props.autoSize = false;
          }
        }

        const widget = createShapeWidget(type, position.x, position.y, width, height, props);
        if (widget.type === "dynamic-panel") {
          const initialState = { id: crypto.randomUUID(), name: "State 1", widgets: [] };
          widget.props = { ...widget.props, states: [initialState], activeStateId: initialState.id };
        }
        if (widget.type === "repeater") {
          widget.props = {
            ...widget.props,
            rowTemplate: { widgets: [] },
            dataset: [{ title: "Item 1" }, { title: "Item 2" }, { title: "Item 3" }],
            layout: "vertical",
            gap: 8,
            itemBinding: {},
          };
        }
        const visibleWidgets = getCanvasWidgets(screen, current.activeRepeaterEdit);
        const siblings = visibleWidgets.map((item) => ({
          id: item.id,
          x: item.x,
          y: item.y,
          width: item.width,
          height: item.height,
        }));
        const snap = snapWidgetPosition(
          {
            id: widget.id,
            x: widget.x,
            y: widget.y,
            width: widget.width,
            height: widget.height,
          },
          siblings,
          current.gridSize,
          current.snapEnabled,
          altKey,
          getSafeAreaBounds(device),
        );
        widget.x = snap.position.x;
        widget.y = snap.position.y;
        const dropParent = dropParentId
          ? visibleWidgets.find((item) => item.id === dropParentId)
          : undefined;
        if (
          dropParent &&
          isWidgetContainer(dropParent) &&
          containerAdoptsWidget(dropParent, widget)
        ) {
          widget.groupId = dropParent.id;
        } else {
          const selectedParentId = getSelectedContainingParentId(
            visibleWidgets,
            current.selectedIds,
            widget,
          );
          if (selectedParentId) widget.groupId = selectedParentId;
        }
        widget.zIndex = visibleWidgets.reduce(
          (highest, item) => Math.max(highest, item.zIndex),
          -1,
        ) + 1;
        if (TEXT_FIRST_WIDGET_TYPES.has(widget.type) && widget.type !== "link") {
          // New text reads on whatever it is drawn over: dark on the white screen or a pale
          // container, white on a dark rectangle.
          widget.style = {
            ...widget.style,
            fill: readableTextColour(visibleWidgets, widget),
            fillOpacity: 1,
          };
        }
        const activePanelEdit = current.activePanelEdit;
        const activeRepeaterEdit = current.activeRepeaterEdit;
        const editStateId = activePanelEdit?.stateId;
        const scopedPanel = activePanelEdit
          ? visibleWidgets.find((item) => item.id === activePanelEdit.panelId)
          : undefined;
        const scopedRepeater = (activeRepeaterEdit
          ? visibleWidgets.find((item) => item.id === activeRepeaterEdit)
          : undefined) ?? visibleWidgets
          .filter((item) => item.type === "repeater" && isWidgetContainedBy(widget, item))
          .sort((first, second) => first.width * first.height - second.width * second.height)[0];
        const nextWidgets = scopedRepeater?.type === "repeater"
          ? mergeActiveRepeaterWidgets(
              screen.widgets,
              [...visibleWidgets, { ...widget, groupId: scopedRepeater.id }],
              scopedRepeater.id,
            )
          : scopedPanel?.type === "dynamic-panel" &&
          editStateId &&
          getPanelStates(scopedPanel).some((state) => state.id === editStateId)
          ? addWidgetsToPanelState(
              screen.widgets,
              scopedPanel.id,
              editStateId,
              [{ ...widget, groupId: scopedPanel.id }],
            )
          : syncWidgetGroupIdsToContainment([...screen.widgets, widget]);

        current.setProject({
          ...current.project,
          updatedAt: new Date().toISOString(),
          screens: current.project.screens.map((item) =>
            item.id === screen.id
              ? { ...item, widgets: nextWidgets }
              : item,
          ),
        });
        useStore.getState().select([widget.id]);

        if (guideTimerRef.current !== null) {
          window.clearTimeout(guideTimerRef.current);
        }
        setGuides(snap.guides);
        guideTimerRef.current = window.setTimeout(() => {
          guideTimerRef.current = null;
          setGuides([]);
        }, 900);
        return widget.id;
      },
      [],
    );
    const applyImportedImage = useCallback(
      async (
        image: ImportedImage,
        position: CanvasPoint,
        targetWidgetId: string | null = null,
        notifySuccess = true,
      ): Promise<boolean> => {
        if (targetWidgetId) {
          const target = useStore
            .getState()
            .project.screens.some((screen) =>
              screen.widgets.some(
                (widget) => widget.id === targetWidgetId && widget.type === "image",
              ),
            );
          if (!target) {
            onNotify("Select an image widget before replacing its image.", true);
            return false;
          }
        }
        const current = useStore.getState();
        let assetPath: string | undefined;
        const existingInlineImages = current.project.screens.flatMap((screen) =>
          screen.widgets
            .filter((widget) => widget.type === "image" && widget.id !== targetWidgetId)
            .map((widget) => widget.props.src)
            .filter((source): source is string => typeof source === "string"),
        );
        const inlineBytes = getInlineImageBytes(existingInlineImages);
        const imageBytes = getImageDataByteSize(image.src);
        const needsExternalAsset =
          imageBytes >= IMAGE_ASSET_THRESHOLD ||
          inlineBytes + imageBytes > MAX_INLINE_IMAGE_BYTES;
        if (needsExternalAsset && current.filePath && isTauri()) {
          try {
            assetPath = await invoke<string>("save_image_asset", {
              projectPath: current.filePath,
              mime: image.mime,
              base64: image.src.slice(image.src.indexOf(",") + 1),
            });
          } catch (error) {
            onNotify(
              error instanceof Error ? error.message : "Could not save the image asset.",
              true,
            );
            return false;
          }
        }

        const imageWidgetId =
          targetWidgetId ?? createWidgetAt("image", position);
        if (!imageWidgetId) return false;
        updateWidgetProps(imageWidgetId, {
          src: assetPath ? undefined : image.src,
          mime: image.mime,
          fileName: image.name,
          assetPath,
        });
        useStore.getState().select([imageWidgetId]);
        if (notifySuccess) {
          onNotify(
            assetPath ? "Image added to the project assets." : "Image added.",
          );
        }
        return true;
      },
      [createWidgetAt, onNotify],
    );
    const importImageFromUrl = useCallback(
      async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (imageUrlLoading) return;
        setImageUrlLoading(true);
        try {
          const image = await readImageUrl(imageUrlDraft);
          const target = selectedIds.length === 1
            ? screenWidgets.find(
                (widget) => widget.id === selectedIds[0] && widget.type === "image",
              )
            : undefined;
          const position = target
            ? { x: target.x, y: target.y }
            : {
                x: Math.max(0, activeDevice.width / 2 - 100),
                y: Math.max(0, activeDevice.height / 2 - 100),
              };
          const imported = await applyImportedImage(image, position, target?.id ?? null);
          if (imported) {
            setImageUrlDialogOpen(false);
            setImageUrlDraft("");
          }
        } catch (error) {
          onNotify(
            error instanceof Error ? error.message : "Could not import the image URL.",
            true,
          );
        } finally {
          setImageUrlLoading(false);
        }
      },
      [
        activeDevice.height,
        activeDevice.width,
        applyImportedImage,
        imageUrlDraft,
        imageUrlLoading,
        onNotify,
        screenWidgets,
        selectedIds,
      ],
    );
    const handleImageFiles = useCallback(
      async (
        files: File[],
        position: CanvasPoint,
        targetWidgetId: string | null = null,
      ) => {
        for (const [index, file] of files.entries()) {
          try {
            const image = await readImageFile(file);
            await applyImportedImage(
              image,
              {
                x: Math.max(0, Math.min(activeDevice.width - 200, position.x + index * 24)),
                y: Math.max(0, Math.min(activeDevice.height - 200, position.y + index * 24)),
              },
              index === 0 ? targetWidgetId : null,
            );
          } catch (error) {
            onNotify(
              `${file.name}: ${error instanceof Error ? error.message : "Could not load the selected image."}`,
              true,
            );
          }
        }
      },
      [activeDevice.height, activeDevice.width, applyImportedImage, onNotify],
    );
    const openImagePicker = useCallback((widgetId: string) => {
      imageTargetRef.current = widgetId;
      if (imageInputRef.current) {
        imageInputRef.current.value = "";
        imageInputRef.current.click();
      }
    }, []);
  return { createWidgetAt, applyImportedImage, importImageFromUrl, handleImageFiles, openImagePicker };
}
