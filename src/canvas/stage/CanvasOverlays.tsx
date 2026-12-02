/** The grid, the alignment guides and the frame-rate readout drawn on the canvas. */
import { type GuideStore } from "../dragPerformance";
import { getVisibleGridSpacing } from "../navigation";
import { type CanvasGuide, type CanvasPoint } from "../snapping";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Group, Layer, Line, Rect, Text } from "react-konva";
import type { CanvasSize } from "./canvasTypes";

export function GridLayer({
  size,
  zoom,
  pan,
  gridSize,
  gridStyle,
  visible,
}: {
  size: CanvasSize;
  zoom: number;
  pan: { x: number; y: number };
  gridSize: number;
  gridStyle: "dots" | "lines";
  visible: boolean;
}) {
  if (!visible || size.width === 0 || size.height === 0) return null;

  const left = -pan.x / zoom;
  const top = -pan.y / zoom;
  const right = (size.width - pan.x) / zoom;
  const bottom = (size.height - pan.y) / zoom;
  const spacing = getVisibleGridSpacing(gridSize, zoom);
  const zoomBucket = Math.pow(2, Math.round(Math.log2(zoom) * 4) / 4);
  const [pattern, setPattern] = useState<{ image: HTMLImageElement; scale: number } | null>(null);
  useEffect(() => {
    const pixelRatio = window.devicePixelRatio || 1;
    const tile = document.createElement("canvas");
    tile.width = Math.max(1, Math.ceil(spacing * pixelRatio));
    tile.height = tile.width;
    const context = tile.getContext("2d");
    if (!context) {
      console.error("Could not create the canvas grid pattern.");
      setPattern(null);
      return;
    }
    context.scale(pixelRatio, pixelRatio);
    context.strokeStyle = "#34353b";
    context.fillStyle = "#34353b";
    if (gridStyle === "dots") {
      context.beginPath();
      context.arc(spacing / 2, spacing / 2, 0.65 / zoomBucket, 0, Math.PI * 2);
      context.fill();
    } else {
      context.lineWidth = 0.45 / zoomBucket;
      context.beginPath();
      context.moveTo(0, 0);
      context.lineTo(0, spacing);
      context.moveTo(0, 0);
      context.lineTo(spacing, 0);
      context.stroke();
    }
    const image = new Image();
    image.onload = () => setPattern({ image, scale: 1 / pixelRatio });
    image.onerror = () => {
      console.error("Could not load the canvas grid pattern.");
      setPattern(null);
    };
    image.src = tile.toDataURL();
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [gridStyle, spacing, zoomBucket]);

  return (
    <Layer listening={false} perfectDrawEnabled={false}>
      <Rect
        x={left}
        y={top}
        width={right - left}
        height={bottom - top}
        fillPatternImage={pattern?.image}
        fillPatternRepeat="repeat"
        fillPatternScaleX={pattern?.scale}
        fillPatternScaleY={pattern?.scale}
        fillPatternOffsetX={-(((left % spacing) + spacing) % spacing)}
        fillPatternOffsetY={-(((top % spacing) + spacing) % spacing)}
        perfectDrawEnabled={false}
      />
    </Layer>
  );
}

export function LiveGuideLayer({
  store,
  size,
  zoom,
  pan,
}: {
  store: GuideStore;
  size: CanvasSize;
  zoom: number;
  pan: CanvasPoint;
}) {
  const guides = useSyncExternalStore(store.subscribe, store.get);
  return <GuideLayer guides={guides} size={size} zoom={zoom} pan={pan} />;
}

export function GuideLayer({
  guides,
  size,
  zoom,
  pan,
}: {
  guides: CanvasGuide[];
  size: CanvasSize;
  zoom: number;
  pan: CanvasPoint;
}) {
  if (guides.length === 0) return null;
  const left = -pan.x / zoom;
  const top = -pan.y / zoom;
  const right = (size.width - pan.x) / zoom;
  const bottom = (size.height - pan.y) / zoom;

  return (
    <Layer listening={false} perfectDrawEnabled={false}>
      {guides.map((guide) => (
        <Group key={`${guide.axis}-${guide.coordinate}`} listening={false}>
          <Line
            points={
              guide.axis === "x"
                ? [guide.coordinate, top, guide.coordinate, bottom]
                : [left, guide.coordinate, right, guide.coordinate]
            }
            stroke="#f06ee8"
            strokeWidth={1 / zoom}
            perfectDrawEnabled={false}
          />
          <Text
            x={guide.axis === "x" ? guide.coordinate + 4 / zoom : left + 4 / zoom}
            y={guide.axis === "y" ? guide.coordinate + 4 / zoom : top + 4 / zoom}
            text={`${Math.round(guide.distance)} px`}
            fontSize={10 / zoom}
            padding={3 / zoom}
            fill="#ffffff"
            background="#a34a9c"
            perfectDrawEnabled={false}
          />
        </Group>
      ))}
    </Layer>
  );
}

export function CanvasPerformanceOverlay({
  nodeCount,
  culledNodeCount,
  activePanelCount,
  repeaterRowCount,
}: {
  nodeCount: number;
  culledNodeCount: number;
  activePanelCount: number;
  repeaterRowCount: number;
}) {
  const [frame, setFrame] = useState({ fps: 0, frameTime: 0 });

  useEffect(() => {
    let animationFrame = 0;
    let previousFrameTime = performance.now();
    let intervalStart = previousFrameTime;
    let intervalFrames = 0;
    const measure = (timestamp: number) => {
      intervalFrames += 1;
      const frameTime = timestamp - previousFrameTime;
      previousFrameTime = timestamp;
      if (timestamp - intervalStart >= 500) {
        setFrame({
          fps: (intervalFrames * 1000) / (timestamp - intervalStart),
          frameTime,
        });
        intervalFrames = 0;
        intervalStart = timestamp;
      }
      animationFrame = window.requestAnimationFrame(measure);
    };
    animationFrame = window.requestAnimationFrame(measure);
    return () => window.cancelAnimationFrame(animationFrame);
  }, []);

  return (
    <output className="canvas-performance-overlay" data-testid="canvas-performance-overlay">
      <span>{frame.fps.toFixed(0)} FPS</span>
      <span>{frame.frameTime.toFixed(1)} ms</span>
      <span>{nodeCount} nodes</span>
      <span>{culledNodeCount} culled</span>
      <span>{activePanelCount} panels</span>
      <span>{repeaterRowCount} repeater rows</span>
    </output>
  );
}
