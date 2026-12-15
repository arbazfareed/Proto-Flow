import { DEVICE_PRESETS, toScreenDevice } from "../devices/catalog";
import type { DevicePreset } from "../devices/types";
import { createDefaultBreakpoints } from "../project/responsive";
import { parseProject } from "../project/schema";
import type { Project, Screen, Widget } from "../project/schema";

/**
 * Building blocks for the starter templates: one palette, a few well-spaced primitives, some generated
 * illustrations (inline SVG, so no files and no network), and the helper that turns named screens and
 * "clicking this opens that screen" links into a clickable project.
 */

export const C = {
  ink: "#17151f",
  text: "#2d2a3b",
  muted: "#5f5b72",
  faint: "#8d89a0",
  line: "#e6e3f0",
  soft: "#f6f4fc",
  white: "#ffffff",
  brand: "#6a4bd8",
  brandDark: "#4f36b3",
  brandSoft: "#ece7ff",
  good: "#1f9d6b",
  goodSoft: "#e3f6ee",
  warn: "#b86e00",
  warnSoft: "#fdf0d8",
  bad: "#c93b52",
  badSoft: "#fde8ec",
  night: "#17142b",
  night2: "#241f42",
} as const;

/** The dark theme used by the Dashboard, to go with the built-in dark cards, charts and tables. */
export const DARK = {
  page: "#100e1f",
  side: "#17142b",
  card: "#1e1a38",
  line: "#2e2950",
  text: "#f2f0fa",
  muted: "#a9a3c9",
  faint: "#7c76a0",
  accent: "#a58bff",
} as const;

type Style = Widget["style"];

export function make(
  type: string,
  name: string,
  x: number,
  y: number,
  width: number,
  height: number,
  props: Record<string, unknown> = {},
  style: Style = {},
): Widget {
  return {
    id: crypto.randomUUID(),
    type,
    name,
    x,
    y,
    width,
    height,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    zIndex: 0,
    style,
    props: { label: name, ...props },
  };
}

const ink = (fill: string): Style => ({ fill, fillOpacity: 1, stroke: null, strokeWidth: 0 });

/** A bold heading. `height` should fit the lines it will wrap to. */
export function title(text: string, x: number, y: number, width: number, height: number, size = 40, color: string = C.ink, align = "left") {
  return make("heading", text, x, y, width, height, { text, fontFamily: "Inter Variable", fontSize: size, fontWeight: "bold", align, lineHeight: 1.15 }, ink(color));
}

/** Body text. */
export function copy(text: string, x: number, y: number, width: number, height: number, size = 16, color: string = C.muted, align = "left") {
  return make("text", text, x, y, width, height, { text, fontFamily: "Inter Variable", fontSize: size, fontWeight: "normal", align, lineHeight: 1.45 }, ink(color));
}

/** A small bold line of text, for names, prices and row labels. */
export function strong(text: string, x: number, y: number, width: number, size = 15, color: string = C.ink, align = "left") {
  return make("text", text, x, y, width, Math.ceil(size * 1.4), { text, fontFamily: "Inter Variable", fontSize: size, fontWeight: "bold", align, lineHeight: 1.2 }, ink(color));
}

/** A rounded rectangle used as a card, band or background. */
export function panel(
  name: string,
  x: number,
  y: number,
  width: number,
  height: number,
  options: { fill?: string; stroke?: string | null; radius?: number; strokeWidth?: number } = {},
) {
  const { fill = C.white, stroke = C.line, radius = 16, strokeWidth = 1 } = options;
  return make("rectangle", name, x, y, width, height, {}, { fill, fillOpacity: 1, stroke, strokeWidth: stroke ? strokeWidth : 0, cornerRadius: radius });
}

export function primaryButton(label: string, x: number, y: number, width: number, height = 48) {
  return make("button", label, x, y, width, height, { label, fontSize: 15, fontWeight: "bold" }, { fill: C.brand, stroke: null, strokeWidth: 0, cornerRadius: 10 });
}

export function darkButton(label: string, x: number, y: number, width: number, height = 48) {
  return make("button", label, x, y, width, height, { label, fontSize: 15, fontWeight: "bold" }, { fill: C.ink, stroke: null, strokeWidth: 0, cornerRadius: 10 });
}

/** A light button with a purple outline, for the quieter of two actions. */
export function outlineButton(label: string, x: number, y: number, width: number, height = 48) {
  return make("button", label, x, y, width, height, { label, fontSize: 15, fontWeight: "bold", variant: "ghost", textColor: C.brand }, { fill: C.white, stroke: C.brand, strokeWidth: 1.5, cornerRadius: 10 });
}

/** A text field. Its label is drawn above it, so leave about 22 px of room above `y`. */
export function field(label: string, placeholder: string, x: number, y: number, width: number, type?: string, height = 48) {
  return make("input", label, x, y, width, height, { label, placeholder, ...(type ? { type } : {}), textColor: C.ink }, { fill: C.white, stroke: "#d4cfe6", strokeWidth: 1, cornerRadius: 10 });
}

export function badge(label: string, x: number, y: number, width: number, fill: string = C.brandSoft, height = 28) {
  return make("badge", label, x, y, width, height, { label }, { fill, stroke: null, strokeWidth: 0 });
}

export function avatar(initials: string, x: number, y: number, size = 44, fill: string = C.brand) {
  return make("avatar", initials, x, y, size, size, { initials }, { fill });
}

/** A Lucide icon by its library name (for example "Zap", "ShoppingBag", "TrendingUp"). */
export function icon(iconName: string, x: number, y: number, size = 28, color: string = C.brand) {
  return make("icon", iconName, x, y, size, size, { iconName }, { stroke: color, fill: color, strokeWidth: 2 });
}

/** An icon on a soft rounded square. */
export function iconTile(iconName: string, x: number, y: number, size = 52, tint: string = C.brandSoft, color: string = C.brand): Widget[] {
  const inner = Math.round(size * 0.5);
  return [panel(`${iconName} tile`, x, y, size, size, { fill: tint, stroke: null, radius: Math.round(size * 0.28) }), icon(iconName, x + (size - inner) / 2, y + (size - inner) / 2, inner, color)];
}

export function rule(x: number, y: number, width: number, color: string = C.line) {
  return make("rectangle", "Divider", x, y, width, 1, {}, { fill: color, fillOpacity: 1, stroke: null, strokeWidth: 0 });
}

/** A progress bar drawn from two rectangles (the built-in one has a dark track). */
export function bar(x: number, y: number, width: number, percent: number, color: string = C.brand, track: string = C.line, height = 8): Widget[] {
  return [
    panel("Progress track", x, y, width, height, { fill: track, stroke: null, radius: height / 2 }),
    panel("Progress", x, y, Math.max(height, Math.round((width * percent) / 100)), height, { fill: color, stroke: null, radius: height / 2 }),
  ];
}

export function picture(name: string, src: string, x: number, y: number, width: number, height: number, radius = 16) {
  return make("image", name, x, y, width, height, { src }, { cornerRadius: radius });
}

/** The geometry and visibility a widget can change at a breakpoint. */
export interface Layout {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  visible?: boolean;
}

/** Mobile and tablet layouts for a widget, so the breakpoint switcher shows the page reflowing. */
export function fluid(item: Widget, mobile: Layout, tablet: Layout = {}): Widget {
  return { ...item, overrides: { mobile, tablet } } as Widget;
}

// ---- Illustrations ------------------------------------------------------------------------------

const svg = (width: number, height: number, body: string) =>
  "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${width} ${height}'>${body}</svg>`);

const gradient = (id: string, from: string, to: string) =>
  `<defs><linearGradient id='${id}' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${from}'/><stop offset='1' stop-color='${to}'/></linearGradient></defs>`;

/** A product window over a soft gradient: the hero picture of the Landing page. */
export const ART_PRODUCT = svg(
  720,
  520,
  `${gradient("g", "#7d5df0", "#4f8df0")}<rect width='720' height='520' fill='url(#g)'/>` +
    "<circle cx='640' cy='70' r='120' fill='white' fill-opacity='.14'/><circle cx='70' cy='470' r='150' fill='white' fill-opacity='.1'/>" +
    "<rect x='60' y='70' width='600' height='390' rx='22' fill='white'/><rect x='60' y='70' width='600' height='46' rx='22' fill='#f3f1fa'/><rect x='60' y='96' width='600' height='20' fill='#f3f1fa'/>" +
    "<circle cx='92' cy='93' r='6' fill='#ff6b6b'/><circle cx='114' cy='93' r='6' fill='#ffc14d'/><circle cx='136' cy='93' r='6' fill='#3ddc97'/>" +
    "<rect x='84' y='140' width='120' height='296' rx='12' fill='#f6f4fc'/><rect x='98' y='158' width='70' height='10' rx='5' fill='#6a4bd8'/><rect x='98' y='186' width='92' height='8' rx='4' fill='#d9d4ee'/><rect x='98' y='208' width='80' height='8' rx='4' fill='#d9d4ee'/><rect x='98' y='230' width='88' height='8' rx='4' fill='#d9d4ee'/>" +
    "<rect x='226' y='140' width='132' height='86' rx='12' fill='#ece7ff'/><rect x='372' y='140' width='132' height='86' rx='12' fill='#e3f6ee'/><rect x='518' y='140' width='120' height='86' rx='12' fill='#fdf0d8'/>" +
    "<rect x='240' y='158' width='60' height='8' rx='4' fill='#6a4bd8'/><rect x='240' y='182' width='84' height='18' rx='6' fill='#4f36b3'/><rect x='386' y='158' width='60' height='8' rx='4' fill='#1f9d6b'/><rect x='386' y='182' width='70' height='18' rx='6' fill='#17795a'/><rect x='532' y='158' width='60' height='8' rx='4' fill='#b86e00'/><rect x='532' y='182' width='76' height='18' rx='6' fill='#8a5200'/>" +
    "<rect x='226' y='246' width='412' height='190' rx='12' fill='#fbfafe'/>" +
    "<rect x='250' y='370' width='34' height='48' rx='6' fill='#c9bdf5'/><rect x='300' y='340' width='34' height='78' rx='6' fill='#a791f0'/><rect x='350' y='356' width='34' height='62' rx='6' fill='#8a6df0'/><rect x='400' y='310' width='34' height='108' rx='6' fill='#6a4bd8'/><rect x='450' y='330' width='34' height='88' rx='6' fill='#8a6df0'/><rect x='500' y='280' width='34' height='138' rx='6' fill='#6a4bd8'/><rect x='550' y='300' width='34' height='118' rx='6' fill='#4f36b3'/>",
);

/** A soft abstract gradient, used behind cards and banners. */
export const artBlob = (from: string, to: string) =>
  svg(
    480,
    300,
    `${gradient("b", from, to)}<rect width='480' height='300' fill='url(#b)'/><circle cx='380' cy='70' r='110' fill='white' fill-opacity='.16'/><circle cx='90' cy='260' r='120' fill='white' fill-opacity='.1'/>`,
  );

// ---- Flows --------------------------------------------------------------------------------------

export function presetById(id: string): DevicePreset {
  const preset = DEVICE_PRESETS.find((item) => item.id === id);
  if (!preset) throw new Error(`The required starter device "${id}" is unavailable.`);
  return preset;
}

/** A screen of a starter flow. `key` is only used to link screens together while the project is built. */
export interface StarterScreenSpec {
  key: string;
  name: string;
  device: DevicePreset;
  widgets: Widget[];
  canvasFill?: string;
  /** The first widget gets mobile and tablet layouts, so the breakpoint switcher shows something. */
  responsive?: boolean;
}

/**
 * What a click does (B42): go to another screen, go back, or show another state of a panel.
 * The widget is one that is already on the screen it is listed under.
 */
export type StarterLink =
  | { from: string; widget: Widget; go: string }
  | { from: string; widget: Widget; back: true }
  | { from: string; widget: Widget; panel: Widget; state: string };

export function createStarterFlow(
  project: Project,
  projectName: string,
  specs: StarterScreenSpec[],
  links: StarterLink[] = [],
): Project {
  const ids = new Map(specs.map((spec) => [spec.key, crypto.randomUUID()]));
  const idOf = (key: string): string => {
    const id = ids.get(key);
    if (!id) throw new Error(`The starter flow has no screen "${key}".`);
    return id;
  };
  const screens: Screen[] = specs.map((spec) => {
    const touch = spec.device.category === "phone" || spec.device.category === "tablet";
    const widgets = spec.responsive
      ? spec.widgets.map((item, index) => index === 0
        ? {
            ...item,
            overrides: {
              mobile: { width: Math.min(item.width, 340), x: 24 },
              tablet: { width: Math.min(item.width, 640), x: 48 },
            },
          }
        : item)
      : spec.widgets;
    const canvas = make(
      "rectangle",
      "Canvas background",
      0,
      0,
      spec.device.viewport.width,
      spec.device.viewport.height,
      { safeAreaExempt: true },
      { fill: spec.canvasFill ?? C.soft, fillOpacity: 1, stroke: null, strokeWidth: 0 },
    );
    canvas.zIndex = -1;
    canvas.locked = true;
    return {
      ...project.screens[0],
      id: idOf(spec.key),
      name: spec.name,
      device: toScreenDevice(spec.device),
      inputMode: touch ? "both" : "mouse",
      breakpoints: createDefaultBreakpoints(spec.device.viewport.width, spec.device.viewport.height),
      widgets: [...widgets, canvas],
      interactionRules: [],
    };
  });
  for (const link of links) {
    const index = specs.findIndex((spec) => spec.key === link.from);
    if (index === -1) throw new Error(`The starter flow has no screen "${link.from}".`);
    const touch = screens[index].inputMode === "both";
    const transition = touch ? { transition: "slide-left" as const, duration: 250 } : { transition: "fade" as const, duration: 200 };
    const action = "go" in link
      ? { type: "navigate", target: idOf(link.go), ...transition }
      : "back" in link
        ? { type: "goBack", target: "previous" }
        : { type: "setPanelState", target: link.panel.id, stateId: link.state };
    screens[index].interactionRules.push({
      id: crypto.randomUUID(),
      widgetId: link.widget.id,
      // A click rule runs for a mouse, a pen and a touch. A tap rule would ignore a mouse in the preview.
      event: "onClick",
      conditionMode: "all",
      conditions: [],
      actions: [action],
    });
  }
  return parseProject({
    ...project,
    name: projectName,
    screens,
    startScreenId: screens[0].id,
  });
}

