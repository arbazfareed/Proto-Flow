import { createShapeWidget } from "../canvas/shapes";
import type { ShapeTool } from "../canvas/shapeTools";
import type { Breakpoint, Widget, WidgetOverride } from "./schema";
import { BREAKPOINT_PRESETS } from "./responsive";
import { extractImportedCode, parseImportedHtmlDocument } from "./importedCode";
import type { MeasuredLayout } from "./htmlLayoutMeasure";
import { getAdvancedWebComponentRenderSourceKeys } from "./advancedWebComponentMapper";

const MAX_HTML_LENGTH = 200_000;
const MAX_CSS_LENGTH = 100_000;
const MAX_IMPORTED_WIDGETS = 200;
const MAX_AST_NODES = 2_000;
const SKIPPED_TAGS = new Set(["HEAD", "SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "SVG"]);
const SEMANTIC_TAGS = new Set([
  "H1", "H2", "H3", "H4", "H5", "H6", "P", "BUTTON", "A", "INPUT",
  "TEXTAREA", "SELECT", "LI", "SUMMARY", "BLOCKQUOTE", "PRE", "CODE", "IMG", "AUDIO", "VIDEO", "IFRAME",
]);
const LAYOUT_TAGS = new Set([
  "BODY", "MAIN", "DIV", "SECTION", "ARTICLE", "HEADER", "FOOTER", "NAV",
  "FORM", "UL", "OL", "FIGURE", "ASIDE", "DETAILS", "TABLE", "THEAD", "TBODY", "TFOOT", "TR",
]);
const INHERITED_STYLE_PROPERTIES = [
  "color",
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "text-align",
] as const;

type CssDeclarations = Record<string, string>;

export interface ImportedHtmlNode {
  id: string;
  sourceKey: string;
  tagName: string;
  elementName: string;
  computedStyles: CssDeclarations;
  parentId: string | null;
  suggestedIcon: string;
  textContent: string;
}

function cssLineHeightRatio(value: string | undefined, fontSize: number): number {
  if (!value) return 1.2;
  const parsed = Number(value);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return cssLength(value, fontSize, fontSize * 1.2) / fontSize;
}

export interface ImportedHtmlAst {
  nodes: ImportedHtmlNode[];
  links: Array<{ nodeId: string; href: string }>;
  mediaBreakpoints: ImportedMediaBreakpoint[];
  requiredIcons: string[];
  truncated: boolean;
}

export interface ImportedMediaBreakpoint {
  query: string;
  minWidth?: number;
  maxWidth?: number;
  breakpointIds: string[];
  supported: boolean;
}

export interface RepeatedHtmlSubtreeOccurrence {
  pageIndex: number;
  sourceKey: string;
  tagName: string;
  elementName: string;
}

export interface RepeatedHtmlSubtree {
  signature: string;
  nodeCount: number;
  occurrences: RepeatedHtmlSubtreeOccurrence[];
}

const TAILWIND_COLORS: Record<string, string> = {
  "gray-100": "#f3f4f6",
  "gray-200": "#e5e7eb",
  "gray-500": "#6b7280",
  "gray-700": "#374151",
  "gray-900": "#111827",
  "gray-50": "#f9fafb",
  "gray-300": "#d1d5db",
  "slate-100": "#f1f5f9",
  "slate-500": "#64748b",
  "slate-900": "#0f172a",
  "slate-50": "#f8fafc",
  "slate-300": "#cbd5e1",
  "blue-50": "#eff6ff",
  "blue-100": "#dbeafe",
  "blue-500": "#3b82f6",
  "blue-600": "#2563eb",
  "blue-700": "#1d4ed8",
  "blue-300": "#93c5fd",
  "green-100": "#dcfce7",
  "green-500": "#22c55e",
  "green-600": "#16a34a",
  "red-100": "#fee2e2",
  "red-500": "#ef4444",
  "red-600": "#dc2626",
  "yellow-100": "#fef9c3",
  "yellow-500": "#eab308",
  "purple-100": "#f3e8ff",
  "purple-500": "#a855f7",
  "purple-600": "#9333ea",
  "white": "#ffffff",
  "black": "#000000",
};

const BOOTSTRAP_COLORS: Record<string, string> = {
  primary: "#0d6efd",
  secondary: "#6c757d",
  success: "#198754",
  danger: "#dc3545",
  warning: "#ffc107",
  info: "#0dcaf0",
  light: "#f8f9fa",
  dark: "#212529",
  white: "#ffffff",
  black: "#000000",
  muted: "#6c757d",
  body: "#212529",
};

const TAILWIND_SPACING: Record<string, number> = {
  "0": 0,
  "1": 4,
  "2": 8,
  "3": 12,
  "4": 16,
  "5": 20,
  "6": 24,
  "8": 32,
  "10": 40,
  "12": 48,
};

const FONT_WEIGHTS: Record<string, string> = {
  normal: "400",
  medium: "500",
  semibold: "600",
  bold: "700",
  black: "900",
};

const TAILWIND_FONT_SIZES: Record<string, string> = {
  xs: "12px",
  sm: "14px",
  base: "16px",
  lg: "18px",
  xl: "20px",
  "2xl": "24px",
  "3xl": "30px",
};

const BOOTSTRAP_FONT_SIZES: Record<string, string> = {
  "1": "40px",
  "2": "32px",
  "3": "28px",
  "4": "24px",
  "5": "20px",
  "6": "16px",
};

const BORDER_RADII: Record<string, string> = {
  sm: "2px",
  md: "6px",
  lg: "8px",
  xl: "12px",
  "2xl": "16px",
  "1": "4px",
  "2": "8px",
  "3": "16px",
  pill: "9999px",
  circle: "50%",
};

const COMPUTED_STYLE_PROPERTIES = [
  "color",
  "background-color",
  "font-family",
  "font-size",
  "font-weight",
  "text-align",
  "display",
  "flex-direction",
  "gap",
  "width",
  "height",
  "min-width",
  "max-width",
  "min-height",
  "max-height",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "left",
  "top",
  "border-radius",
  "border-width",
  "border-style",
  "border-color",
  "line-height",
  "opacity",
  "text-decoration",
  "justify-content",
  "align-items",
  "grid-template-columns",
  "object-fit",
  "box-shadow",
  "padding",
  "padding-left",
  "padding-right",
  "padding-top",
  "padding-bottom",
];

const LENGTH_STYLE_PROPERTIES = new Set([
  "width",
  "height",
  "min-width",
  "max-width",
  "min-height",
  "max-height",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "left",
  "top",
  "font-size",
  "border-radius",
  "border-width",
  "padding",
  "padding-left",
  "padding-right",
  "padding-top",
  "padding-bottom",
  "line-height",
]);

const SEMANTIC_ICONS: Record<string, string> = {
  A: "Link",
  AUDIO: "Music",
  ARTICLE: "PanelTop",
  ASIDE: "PanelLeft",
  BLOCKQUOTE: "Quote",
  BUTTON: "RectangleHorizontal",
  CODE: "CodeXml",
  DETAILS: "ChevronDown",
  DIV: "Square",
  FOOTER: "PanelBottom",
  FORM: "FileText",
  H1: "Heading1",
  H2: "Heading2",
  H3: "Heading2",
  H4: "Heading2",
  H5: "Heading2",
  H6: "Heading2",
  HEADER: "PanelTop",
  IFRAME: "AppWindow",
  IMG: "Image",
  LABEL: "Type",
  MAIN: "Layout",
  NAV: "Menu",
  OL: "ListOrdered",
  P: "AlignLeft",
  PRE: "CodeXml",
  FIGURE: "Image",
  LI: "List",
  SECTION: "PanelTop",
  SELECT: "ChevronDownSquare",
  SPAN: "Type",
  TABLE: "Table",
  TEXTAREA: "AlignLeft",
  UL: "List",
  VIDEO: "Video",
};

function iconForElement(element: Element): string | undefined {
  if (element.tagName === "INPUT") {
    switch (element.getAttribute("type")?.toLowerCase()) {
      case "date":
      case "datetime-local":
        return "Calendar";
      case "email":
        return "Mail";
      case "search":
        return "Search";
      case "checkbox":
        return "CheckSquare";
      case "radio":
        return "CircleDot";
      case "password":
        return "Lock";
      default:
        return "TextCursorInput";
    }
  }
  if (element.classList.contains("card")) {
    return "SquareStack";
  }
  return SEMANTIC_ICONS[element.tagName];
}

function importedElementName(element: Element): string {
  return (
    element.id.trim() ||
    element.classList.item(0) ||
    (element.tagName.toUpperCase() === "A" ? normalizedText(element) : "") ||
    element.tagName.toLowerCase()
  ).slice(0, 120);
}

function utilityDeclarations(element: Element): CssDeclarations {
  const declarations: CssDeclarations = {};
  const spacingProperties: Record<string, string[]> = {
    p: ["padding"],
    px: ["padding-left", "padding-right"],
    py: ["padding-top", "padding-bottom"],
    pt: ["padding-top"],
    pb: ["padding-bottom"],
    pl: ["padding-left"],
    pr: ["padding-right"],
    mb: ["margin-bottom"],
  };

  for (const className of element.classList) {
    const textColor = className.match(/^text-(.+)$/)?.[1];
    if (textColor && TAILWIND_COLORS[textColor]) {
      declarations.color = TAILWIND_COLORS[textColor];
    } else if (textColor && BOOTSTRAP_COLORS[textColor]) {
      declarations.color = BOOTSTRAP_COLORS[textColor];
    } else if (textColor === "center" || textColor === "left" || textColor === "right" || textColor === "justify") {
      declarations["text-align"] = textColor;
    } else if (textColor === "start" || textColor === "end") {
      declarations["text-align"] = textColor === "start" ? "left" : "right";
    }

    const backgroundColor = className.match(/^bg-(.+)$/)?.[1];
    if (backgroundColor && TAILWIND_COLORS[backgroundColor]) {
      declarations["background-color"] = TAILWIND_COLORS[backgroundColor];
    } else if (backgroundColor && BOOTSTRAP_COLORS[backgroundColor]) {
      declarations["background-color"] = BOOTSTRAP_COLORS[backgroundColor];
    }
    const buttonColor = className.match(/^btn-(primary|secondary|success|danger|warning|info|light|dark)$/)?.[1];
    if (["BUTTON", "A", "INPUT"].includes(element.tagName) && buttonColor) {
      declarations["background-color"] = BOOTSTRAP_COLORS[buttonColor];
      declarations.color = buttonColor === "warning" || buttonColor === "light"
        ? "#212529"
        : "#ffffff";
    }

    const weight = className.match(/^(?:font-|fw-)(normal|medium|semibold|bold|black)$/)?.[1];
    if (weight) {
      declarations["font-weight"] = FONT_WEIGHTS[weight];
    }
    const tailwindSize = TAILWIND_FONT_SIZES[className.match(/^text-(xs|sm|base|lg|xl|2xl|3xl)$/)?.[1] ?? ""];
    if (tailwindSize) declarations["font-size"] = tailwindSize;
    const bootstrapSize = className.match(/^fs-([1-6])$/)?.[1];
    if (bootstrapSize) declarations["font-size"] = BOOTSTRAP_FONT_SIZES[bootstrapSize];

    const radius = className.match(/^rounded(?:-(sm|md|lg|xl|2xl|[1-3]))?$/)?.[1];
    if (className === "rounded") declarations["border-radius"] = "4px";
    else if (radius) declarations["border-radius"] = BORDER_RADII[radius];
    else if (className === "rounded-pill" || className === "rounded-full") declarations["border-radius"] = BORDER_RADII.pill;
    else if (className === "rounded-circle") declarations["border-radius"] = BORDER_RADII.circle;

    const spacing = className.match(/^(p|px|py|pt|pb|pl|pr|mb)-(\d+)$/);
    if (spacing && TAILWIND_SPACING[spacing[2]] !== undefined) {
      for (const property of spacingProperties[spacing[1]]) {
        declarations[property] = `${TAILWIND_SPACING[spacing[2]]}px`;
      }
    }

    if (className === "flex") declarations.display = "flex";
    if (className === "inline-flex") declarations.display = "inline-flex";
    if (className === "grid") declarations.display = "grid";
    if (className === "flex-row") declarations["flex-direction"] = "row";
    if (className === "flex-col") declarations["flex-direction"] = "column";
    if (className === "flex-1") declarations.flex = "1";
    const gap = className.match(/^gap-(\d+)$/)?.[1];
    if (gap && TAILWIND_SPACING[gap] !== undefined) {
      declarations.gap = `${TAILWIND_SPACING[gap]}px`;
    }
  }

  return declarations;
}

function isSafeStyleValue(property: string, value: string): boolean {
  if (
    property === "color" || property === "background-color" || property === "border-color" ||
    property === "fill" || property === "stroke"
  ) {
    if ((property === "fill" || property === "stroke") && value.toLowerCase() === "none") return true;
    return Boolean(colorToHex(value))
      || /^(?:transparent|currentcolor)$/i.test(value);
  }
  if (property === "font-family") return /^[\w\s,"'-]+$/.test(value);
  if (property === "font-weight") return /^(?:normal|bold|bolder|lighter|[1-9]00)$/i.test(value);
  if (property === "line-height") return /^(?:normal|(?:\d+(?:\.\d+)?)(?:px|rem|em|%)?)$/i.test(value);
  if (property === "text-align") return /^(?:left|right|center|justify|start|end)$/i.test(value);
  if (property === "justify-content") return /^(?:flex-start|flex-end|start|end|center|space-between|space-around|space-evenly)$/i.test(value);
  if (property === "flex-grow") return /^\d+(?:\.\d+)?$/.test(value);
  if (property === "flex") {
    return /^(?:none|auto|\d+(?:\.\d+)?(?:\s+\d+(?:\.\d+)?)?(?:\s+(?:auto|0|\d+(?:\.\d+)?(?:px|rem|em|%)))?)$/i.test(value);
  }
  if (property === "align-items") return /^(?:stretch|flex-start|flex-end|center|baseline)$/i.test(value);
  if (property === "object-fit") return /^(?:fill|contain|cover|none|scale-down)$/i.test(value);
  if (LENGTH_STYLE_PROPERTIES.has(property)) {
    return value === "0" || /^(?:auto|none|-?\d+(?:\.\d+)?(?:px|rem|em|%))$/i.test(value);
  }
  if (property === "display") return /^(?:block|inline|inline-block|flex|inline-flex|grid|inline-grid|none|table|list-item)$/i.test(value);
  if (property === "position") return /^(?:static|relative|absolute|sticky|fixed)$/i.test(value);
  if (property === "flex-direction") return /^(?:row|row-reverse|column|column-reverse)$/i.test(value);
  if (property === "gap") return value === "0" || /^-?\d+(?:\.\d+)?(?:px|rem|em)$/i.test(value);
  if (property === "border-style") return /^(?:none|solid|dashed|dotted|double)$/i.test(value);
  if (property === "opacity") return /^(?:0|1|0?\.\d+)$/.test(value);
  if (property === "text-decoration") return /^(?:none|underline|overline|line-through)$/i.test(value);
  if (property === "grid-template-columns") {
    return /^(?:repeat\(\s*\d+\s*,\s*\d+(?:\.\d+)?fr\s*\)|[\d\s.,()%frpxrem]+)$/i.test(value);
  }
  if (property === "box-shadow") return /^[\w\s#(),.%+-]+$/.test(value) && value.length < 160;
  return property === "stroke-width" && (/^\d+(?:\.\d+)?(?:px)?$/i.test(value));
}

function splitCssTokens(value: string): string[] {
  const tokens: string[] = [];
  let token = "";
  let depth = 0;
  for (const character of value.trim()) {
    if (character === "(") depth += 1;
    if (character === ")") depth = Math.max(0, depth - 1);
    if (/\s/.test(character) && depth === 0) {
      if (token) tokens.push(token);
      token = "";
    } else {
      token += character;
    }
  }
  if (token) tokens.push(token);
  return tokens;
}

function expandCssDeclarations(declarations: CssDeclarations): CssDeclarations {
  const expanded = { ...declarations };
  for (const property of ["padding", "margin"]) {
    const values = splitCssTokens(expanded[property] ?? "");
    if (values.length < 1 || values.length > 4) continue;
    const [top, right = top, bottom = top, left = right] = values;
    expanded[`${property}-top`] ??= top;
    expanded[`${property}-right`] ??= right;
    expanded[`${property}-bottom`] ??= bottom;
    expanded[`${property}-left`] ??= left;
  }

  const border = splitCssTokens(expanded.border ?? "");
  if (border.length) {
    const width = border.find((part) => /^(?:\d+(?:\.\d+)?)(?:px|rem|em)?$/i.test(part));
    const style = border.find((part) => /^(?:none|solid|dashed|dotted|double)$/i.test(part));
    const color = border.find((part) => colorToHex(part) !== undefined);
    if (width) expanded["border-width"] ??= width;
    if (style) expanded["border-style"] ??= style;
    if (color) expanded["border-color"] ??= color;
    if (style === "none") expanded["border-width"] = "0";
  }

  const background = expanded.background;
  if (background && !expanded["background-color"]) {
    const gradientColors = background.match(/(?:#[\da-f]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\))/ig) ?? [];
    const namedColor = splitCssTokens(background).find((part) => colorToHex(part) !== undefined);
    const color = gradientColors[0] ?? namedColor;
    if (color) expanded["background-color"] = color;
  }

  return expanded;
}

function parseCssDeclarations(source: string): CssDeclarations {
  const declarations: CssDeclarations = {};
  for (const declaration of source.split(";")) {
    const separator = declaration.indexOf(":");
    if (separator < 0) continue;
    const property = declaration.slice(0, separator).trim().toLowerCase();
    const value = declaration.slice(separator + 1).replace(/\s*!important\s*$/i, "").trim();
    if (property && value) declarations[property] = value;
  }
  return declarations;
}

interface ParsedMediaCondition {
  minWidth?: number;
  maxWidth?: number;
  supported: boolean;
}

function mediaLengthInPixels(value: string, unit: string): number {
  const length = Number(value);
  return unit.toLowerCase() === "px" ? length : length * 16;
}

function parseMediaQueryBranch(query: string): ParsedMediaCondition {
  let minWidth: number | undefined;
  let maxWidth: number | undefined;
  const conditions = query.trim().split(/\s+and\s+/i).map((part) => part.trim()).filter(Boolean);

  if (conditions.length === 0) return { supported: false };
  if (!conditions[0].startsWith("(")) {
    if (!/^(?:only\s+)?(?:screen|all)$/i.test(conditions.shift() ?? "")) {
      return { supported: false };
    }
  }

  const applyBound = (operator: string, value: string, unit: string, reversed = false) => {
    const width = mediaLengthInPixels(value, unit);
    const normalizedOperator = reversed
      ? ({ "<": ">", "<=": ">=", ">": "<", ">=": "<=" }[operator] ?? operator)
      : operator;
    if (normalizedOperator === ">" || normalizedOperator === ">=") {
      const lowerBound = normalizedOperator === ">" ? width + 0.01 : width;
      minWidth = Math.max(minWidth ?? 0, lowerBound);
    } else {
      const upperBound = normalizedOperator === "<" ? width - 0.01 : width;
      maxWidth = Math.min(maxWidth ?? Number.POSITIVE_INFINITY, upperBound);
    }
  };

  for (const condition of conditions) {
    let match = condition.match(
      /^\(\s*(min|max)-width\s*:\s*(\d+(?:\.\d+)?)\s*(px|em|rem)\s*\)$/i,
    );
    if (match) {
      applyBound(match[1].toLowerCase() === "min" ? ">=" : "<=", match[2], match[3]);
      continue;
    }
    match = condition.match(
      /^\(\s*width\s*:\s*(\d+(?:\.\d+)?)\s*(px|em|rem)\s*\)$/i,
    );
    if (match) {
      applyBound(">=", match[1], match[2]);
      applyBound("<=", match[1], match[2]);
      continue;
    }
    match = condition.match(
      /^\(\s*width\s*(<=|<|>=|>)\s*(\d+(?:\.\d+)?)\s*(px|em|rem)\s*\)$/i,
    );
    if (match) {
      applyBound(match[1], match[2], match[3]);
      continue;
    }
    match = condition.match(
      /^\(\s*(\d+(?:\.\d+)?)\s*(px|em|rem)\s*(<=|<|>=|>)\s*width\s*\)$/i,
    );
    if (match) {
      applyBound(match[3], match[1], match[2], true);
      continue;
    }
    return { supported: false };
  }

  return { minWidth, maxWidth, supported: true };
}

function splitMediaQueryList(query: string): string[] {
  const branches: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < query.length; index += 1) {
    if (query[index] === "(") depth += 1;
    else if (query[index] === ")") depth = Math.max(0, depth - 1);
    else if (query[index] === "," && depth === 0) {
      branches.push(query.slice(start, index).trim());
      start = index + 1;
    }
  }
  branches.push(query.slice(start).trim());
  return branches.filter(Boolean);
}

function mediaQueryMatches(query: string, viewportWidth: number): boolean {
  return splitMediaQueryList(query).some((branch) => {
    const condition = parseMediaQueryBranch(branch);
    return condition.supported &&
      viewportWidth >= (condition.minWidth ?? 0) &&
      viewportWidth <= (condition.maxWidth ?? Number.POSITIVE_INFINITY);
  });
}

export function parseImportedMediaBreakpoints(
  css: string,
  breakpoints: readonly Pick<Breakpoint, "id" | "width">[] = BREAKPOINT_PRESETS,
): ImportedMediaBreakpoint[] {
  const mediaBreakpoints: ImportedMediaBreakpoint[] = [];
  const parseBlock = (source: string) => {
    let cursor = 0;
    while (cursor < source.length) {
      const openIndex = source.indexOf("{", cursor);
      if (openIndex < 0) break;
      const closeIndex = findClosingBrace(source, openIndex);
      if (closeIndex < 0) break;
      const selector = source.slice(cursor, openIndex).replace(/\/\*[\s\S]*?\*\//g, "").trim();
      const contents = source.slice(openIndex + 1, closeIndex);
      if (/^@media\b/i.test(selector)) {
        for (const query of splitMediaQueryList(selector.slice(6))) {
          const parsed = parseMediaQueryBranch(query);
          mediaBreakpoints.push({
            query,
            minWidth: parsed.minWidth,
            maxWidth: parsed.maxWidth,
            breakpointIds: parsed.supported
              ? breakpoints
                  .filter(({ width }) =>
                    width >= (parsed.minWidth ?? 0) &&
                    width <= (parsed.maxWidth ?? Number.POSITIVE_INFINITY),
                  )
                  .map(({ id }) => id)
              : [],
            supported: parsed.supported,
          });
        }
        parseBlock(contents);
      }
      cursor = closeIndex + 1;
    }
  };
  parseBlock(css.replace(/\/\*[\s\S]*?\*\//g, ""));
  return mediaBreakpoints;
}

function findClosingBrace(source: string, openIndex: number): number {
  let depth = 1;
  for (let index = openIndex + 1; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    else if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function parseCssRules(
  css: string,
  viewportWidth = 1440,
): Array<{ selector: string; declarations: CssDeclarations }> {
  const rules: Array<{ selector: string; declarations: CssDeclarations }> = [];
  const parseBlock = (source: string) => {
    let cursor = 0;
    while (cursor < source.length) {
      const openIndex = source.indexOf("{", cursor);
      if (openIndex < 0) break;
      const closeIndex = findClosingBrace(source, openIndex);
      if (closeIndex < 0) break;
      const selector = source.slice(cursor, openIndex).replace(/\/\*[\s\S]*?\*\//g, "").trim();
      const contents = source.slice(openIndex + 1, closeIndex);
      if (/^@media\b/i.test(selector)) {
        if (mediaQueryMatches(selector.slice(6), viewportWidth)) parseBlock(contents);
      } else if (selector && !selector.startsWith("@")) {
        const declarations = parseCssDeclarations(contents);
        for (const item of selector.split(",")) {
          const normalized = item.trim();
          if (normalized) rules.push({ selector: normalized, declarations });
        }
      }
      cursor = closeIndex + 1;
    }
  };
  parseBlock(css.replace(/\/\*[\s\S]*?\*\//g, ""));
  return rules;
}

function declarationsFor(element: Element, rules: ReturnType<typeof parseCssRules>): CssDeclarations {
  const declarations: CssDeclarations = utilityDeclarations(element);
  for (const rule of rules) {
    try {
      if (element.matches(rule.selector)) Object.assign(declarations, rule.declarations);
    } catch {
      continue;
    }
  }
  Object.assign(declarations, parseCssDeclarations(element.getAttribute("style") ?? ""));
  const expanded = expandCssDeclarations(declarations);
  return Object.fromEntries(
    Object.entries(expanded).filter(([property, value]) => isSafeStyleValue(property, value)),
  );
}

function computedStylesFor(element: Element, rules: ReturnType<typeof parseCssRules>): CssDeclarations {
  const declarations = declarationsFor(element, rules);
  if (Object.keys(declarations).length === 0) return declarations;
  if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") return declarations;

  const probe = element.ownerDocument.createElement(element.tagName.toLowerCase());
  for (const [property, value] of Object.entries(declarations)) probe.style.setProperty(property, value);
  const computed = window.getComputedStyle(probe);
  return Object.fromEntries(
    COMPUTED_STYLE_PROPERTIES.flatMap((property) => {
    const value = computed.getPropertyValue(property) || declarations[property];
    return value ? [[property, value]] : [];
    }),
  );
}

function colorToHex(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const hex = value.match(/^#([\da-f]{3}|[\da-f]{6})$/i);
  if (hex) {
    return hex[1].length === 3
      ? `#${[...hex[1]].map((digit) => `${digit}${digit}`).join("")}`.toLowerCase()
      : `#${hex[1].toLowerCase()}`;
  }
  const rgb = value.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i);
  if (rgb) {
    const channels = rgb.slice(1).map(Number);
    if (channels.some((channel) => channel > 255)) return undefined;
    return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
  }
  if (
    !/^(?:transparent|currentcolor)$/i.test(value) &&
    typeof window !== "undefined" &&
    typeof window.getComputedStyle === "function" &&
    typeof document !== "undefined"
  ) {
    const probe = document.createElement("span");
    probe.style.color = value;
    const resolved = probe.style.color ? window.getComputedStyle(probe).color : "";
    if (resolved && resolved.toLowerCase() !== value.toLowerCase()) {
      return colorToHex(resolved);
    }
  }
  return undefined;
}

function normalizedText(element: Element): string {
  const tag = element.tagName.toUpperCase();
  const source = tag === "IMG"
    ? element.getAttribute("alt") ?? ""
    : tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT"
      ? element.getAttribute("aria-label") ?? element.getAttribute("placeholder") ?? element.getAttribute("value") ?? ""
      : element.textContent ?? "";
  return source.replace(/\s+/g, " ").trim().slice(0, 2_000);
}

function mapTagToTool(element: Element): ShapeTool {
  const tagName = element.tagName.toUpperCase();
  if (/^H[1-6]$/.test(tagName)) return "heading";
  if (tagName === "BUTTON") return "button";
  if (tagName === "INPUT") {
    return ["submit", "button", "reset", "image"].includes(
      element.getAttribute("type")?.toLowerCase() ?? "",
    ) ? "button" : "input";
  }
  if (tagName === "TEXTAREA") return "textarea";
  if (tagName === "SELECT") return "select";
  if (tagName === "FORM") return "form";
  if (tagName === "A") return "link";
  if (tagName === "IMG") return "image";
  if (tagName === "PATH") return "path";
  if (tagName === "VIDEO") return "video";
  if (tagName === "AUDIO") return "audio";
  if (tagName === "IFRAME") return "web-app";
  if (tagName === "TABLE") return "rectangle";
  if (LAYOUT_TAGS.has(tagName)) return "rectangle";
  if (tagName === "LI" || tagName === "BLOCKQUOTE" || tagName === "PRE" || tagName === "CODE") return "paragraph";
  return "paragraph";
}

function formControlLabel(element: Element): string {
  const labelledByText = element.getAttribute("aria-labelledby")
    ?.split(/\s+/)
    .map((id) => element.ownerDocument.getElementById(id)?.textContent ?? "")
    .map((text) => text.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" ");
  if (labelledByText) return labelledByText.slice(0, 120);

  const ariaLabel = element.getAttribute("aria-label")?.trim();
  if (ariaLabel) return ariaLabel;

  const explicitLabel = element.id
    ? Array.from(element.ownerDocument.querySelectorAll("label[for]"))
      .find((label) => label.getAttribute("for") === element.id)
    : undefined;
  const sourceLabel = element.closest("label") ?? explicitLabel;
  if (sourceLabel) {
    const clone = sourceLabel.cloneNode(true) as Element;
    clone.querySelectorAll("input, textarea, select, button").forEach((control) => control.remove());
    const labelText = (clone.textContent ?? "").replace(/\s+/g, " ").trim();
    if (labelText) return labelText.slice(0, 120);
  }

  return element.getAttribute("name")?.trim() ?? "";
}

function selectOptions(element: Element): Array<{ label: string; value: string }> {
  return Array.from(element.querySelectorAll("option")).slice(0, 100).map((option) => {
    const label = (option.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
    return {
      label,
      value: option.getAttribute("value") ?? label,
    };
  });
}

interface HtmlLayoutBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How much a flex item grows to fill free space: `flex-grow`, or the first number of `flex` (B52). */
function flexGrowOf(styles: CssDeclarations): number {
  const grow = Number(styles["flex-grow"]);
  if (styles["flex-grow"] !== undefined && Number.isFinite(grow)) return Math.max(0, grow);
  const first = splitCssTokens(styles.flex ?? "")[0]?.toLowerCase();
  if (first === undefined || first === "none") return 0;
  if (first === "auto") return 1;
  const amount = Number(first);
  return Number.isFinite(amount) ? Math.max(0, amount) : 0;
}

/**
 * The width a flex item takes when the page gives it none: its text on one line plus its side
 * padding, never more than the row. 0 means "no text to size by" (an image, an empty box), and
 * those still share what is left over (B52).
 */
function flexItemContentWidth(
  child: Element,
  styles: CssDeclarations,
  parentFontSize: number,
  available: number,
): number {
  const text = (child.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!text) return 0;
  const fontSize = cssLength(styles["font-size"], parentFontSize, parentFontSize);
  const padding = cssLength(styles.padding, available, 0);
  const sides = cssLength(styles["padding-left"], available, padding) +
    cssLength(styles["padding-right"], available, padding);
  return Math.min(available, Math.ceil(text.length * fontSize * 0.55) + sides);
}

function cssLength(value: string | undefined, basis: number, fallback: number): number {
  if (!value) return fallback;
  const match = value.match(/^(-?\d+(?:\.\d+)?)(px|rem|em|%)?$/i);
  if (!match) return fallback;
  const amount = Number(match[1]);
  const unit = match[2]?.toLowerCase();
  const result = unit === "%"
    ? basis * amount / 100
    : unit === "rem" || unit === "em"
      ? amount * 16
      : amount;
  return Number.isFinite(result) ? Math.max(0, Math.min(16_384, result)) : fallback;
}

function safeImageSource(element: Element): { src: string; mime: string } {
  const source = element.getAttribute("src")?.trim() ?? "";
  const match = source.match(/^data:(image\/(?:png|jpeg|gif|webp));base64,([a-z\d+/=]+)$/i);
  if (match && source.length <= 200_000) {
    return { src: source, mime: match[1].toLowerCase() };
  }
  try {
    const url = new URL(source);
    if (url.protocol === "https:" && !url.username && !url.password) {
      return { src: url.href, mime: "" };
    }
  } catch {
    return { src: "", mime: "" };
  }
  return { src: "", mime: "" };
}

function svgPathData(element: Element): string | undefined {
  const data = element.getAttribute("d")?.trim() ?? "";
  if (!data || data.length > 20_000 || !/^[MmZzLlHhVvCcSsQqTtAa0-9eE+.,\-\s]+$/.test(data)) return undefined;
  return data;
}

function getElementText(element: Element): string {
  if (["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName.toUpperCase())) {
    return normalizedText(element);
  }
  return Array.from(element.childNodes)
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2_000);
}

function getDirectText(element: Element): string {
  return Array.from(element.childNodes)
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2_000);
}

function setWidgetStyles(widget: Widget, styles: CssDeclarations, isContainer: boolean): void {
  const foreground = colorToHex(styles.color);
  const background = colorToHex(styles["background-color"]);
  const borderColor = colorToHex(styles["border-color"]);
  const borderWidth = cssLength(styles["border-width"], 0, 0);

  if (isContainer || ["button", "input", "textarea", "select"].includes(widget.type)) {
    widget.style.fill = background ?? null;
    widget.style.stroke = borderWidth > 0 ? borderColor ?? foreground ?? "#000000" : null;
    widget.style.strokeWidth = borderWidth;
  } else if (widget.type !== "image" && widget.type !== "path" && foreground) {
    widget.style.fill = foreground;
  } else if (widget.type === "heading" || widget.type === "paragraph") {
    // No colour anywhere in the source: a browser draws this text black, not the editor's
    // default grey (B52).
    widget.style.fill = "#000000";
  }

  if (widget.type === "path") {
    widget.style.fill = styles.fill === "none" ? null : colorToHex(styles.fill) ?? "#000000";
    widget.style.stroke = colorToHex(styles.stroke) ?? null;
    widget.style.strokeWidth = cssLength(styles["stroke-width"], 0, 1);
  }

  const radius = cssLength(styles["border-radius"], 0, 0);
  if (radius) widget.style.cornerRadius = Math.min(64, radius);
  const shadow = styles["box-shadow"];
  if (shadow && shadow !== "none") {
    const tokens = splitCssTokens(shadow);
    const lengths = tokens.filter((token) => /^(?:-?\d+(?:\.\d+)?)(?:px|rem|em)?$/i.test(token))
      .slice(0, 3)
      .map((token) => cssLength(token, 0, 0));
    const color = tokens.find((token) => colorToHex(token));
    if (color && lengths.length >= 2) {
      widget.style.shadow = {
        color: colorToHex(color),
        offsetX: lengths[0],
        offsetY: lengths[1],
        blur: lengths[2] ?? 0,
        opacity: 0.22,
      };
    }
  }
  const opacity = Number(styles.opacity);
  if (Number.isFinite(opacity)) widget.opacity = Math.max(0, Math.min(1, opacity));
}

function importedFontFamily(value: string | undefined): string {
  if (!value) return "Arial";
  const families: string[] = [];
  let start = 0;
  let quote = "";
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (quote) {
      if (character === quote) quote = "";
    } else if (character === "'" || character === '"') {
      quote = character;
    } else if (character === ",") {
      families.push(value.slice(start, index).trim().replace(/^(['"])([\s\S]*)\1$/, "$2"));
      start = index + 1;
    }
  }
  families.push(value.slice(start).trim().replace(/^(['"])([\s\S]*)\1$/, "$2"));
  const stack = families.filter(Boolean);
  if (stack.length === 0) return "Arial";
  const systemFamilies = new Set([
    "arial",
    "consolas",
    "courier new",
    "cursive",
    "fantasy",
    "georgia",
    "helvetica",
    "math",
    "monospace",
    "sans-serif",
    "serif",
    "system-ui",
    "times new roman",
    "trebuchet ms",
    "ui-monospace",
    "ui-sans-serif",
    "ui-serif",
    "verdana",
  ]);
  if (stack.some((family) => systemFamilies.has(family.toLowerCase()))) return stack.join(", ");
  return [...stack, "Arial", "sans-serif"].join(", ");
}

function createHtmlWidget(
  element: Element,
  styles: CssDeclarations,
  box: HtmlLayoutBox,
  zIndex: number,
  parentId: string | null,
  importedNode?: ImportedHtmlNode,
  pathViewBox?: { x: number; y: number; width: number; height: number },
): Widget | undefined {
  const tag = element.tagName.toUpperCase();
  const tool = mapTagToTool(element);
  if (tag === "SVG") return undefined;
  if (tag === "PATH" && !svgPathData(element)) return undefined;

  const isContainer = LAYOUT_TAGS.has(tag);
  const text = isContainer ? "" : normalizedText(element);
  const fontSize = Math.max(8, Math.min(96, cssLength(
    styles["font-size"],
    box.width,
    /^H[1-6]$/.test(tag) ? 30 - Number(tag[1]) * 2 : 16,
  )));
  const fontFamily = importedFontFamily(styles["font-family"]);
  let props: Record<string, unknown>;

  if (tool === "button") {
    props = {
      label: tag === "INPUT" ? element.getAttribute("value") ?? text : text,
      variant: "primary",
      state: "default",
      fontSize,
      fontFamily,
      textColor: colorToHex(styles.color),
      submitButton: tag === "INPUT"
        ? ["submit", "image"].includes(element.getAttribute("type")?.toLowerCase() ?? "")
        : element.getAttribute("type")?.toLowerCase() === "submit",
    };
  } else if (tool === "input") {
    props = {
      label: formControlLabel(element),
      placeholder: element.getAttribute("placeholder") ?? text,
      value: element.getAttribute("value") ?? "",
      type: element.getAttribute("type") ?? "text",
      name: element.getAttribute("name") ?? "",
      required: element.hasAttribute("required"),
      fontSize,
      fontFamily,
      textColor: colorToHex(styles.color),
    };
  } else if (tool === "textarea") {
    props = {
      label: formControlLabel(element),
      placeholder: element.getAttribute("placeholder") ?? "",
      value: element.textContent ?? "",
      name: element.getAttribute("name") ?? "",
      required: element.hasAttribute("required"),
      fontSize,
      fontFamily,
      textColor: colorToHex(styles.color),
    };
  } else if (tool === "select") {
    props = {
      label: formControlLabel(element),
      placeholder: element.getAttribute("aria-placeholder") ?? "",
      value: (element as HTMLSelectElement).value,
      name: element.getAttribute("name") ?? "",
      required: element.hasAttribute("required"),
      options: selectOptions(element),
      fontSize,
      fontFamily,
      textColor: colorToHex(styles.color),
    };
  } else if (tag === "FORM") {
    props = {
      label: element.getAttribute("aria-label") ?? element.getAttribute("name") ?? "Form",
      layout: "freeform",
      gap: 0,
      padding: 0,
      previewOnly: true,
    };
  } else if (tool === "image") {
    props = { ...safeImageSource(element), fileName: "", alt: element.getAttribute("alt") ?? "" };
  } else if (tool === "video" || tool === "audio" || tool === "web-app") {
    props = {
      label: element.getAttribute("aria-label") ?? element.getAttribute("title") ?? text ?? "",
      src: element.getAttribute("src") ?? "",
    };
  } else if (tool === "path") {
    props = {
      label: "SVG path",
      pathData: svgPathData(element) ?? "",
      pathViewBoxX: pathViewBox?.x ?? 0,
      pathViewBoxY: pathViewBox?.y ?? 0,
      pathViewBoxWidth: pathViewBox?.width ?? box.width,
      pathViewBoxHeight: pathViewBox?.height ?? box.height,
    };
  } else if (isContainer) {
    // The tag lives in the layer name and importedTagName; a label would show as text.
    props = { label: "", layout: "freeform", gap: 0, padding: 0 };
  } else {
    props = {
      text,
      fontFamily,
      fontSize,
      fontWeight: styles["font-weight"] ?? (/^H[1-6]$/.test(tag) ? "700" : "normal"),
      align: styles["text-align"] ?? "left",
      lineHeight: cssLineHeightRatio(styles["line-height"], fontSize),
      autoSize: true,
    };
  }

  if (importedNode) {
    props.importedNodeId = importedNode.id;
    props.importedTagName = importedNode.tagName;
    props.importedSuggestedIcon = importedNode.suggestedIcon;
  }
  const widget = createShapeWidget(tool, box.x, box.y, box.width, box.height, props);
  widget.name = importedNode?.elementName ?? importedElementName(element);
  widget.zIndex = zIndex;
  if (parentId) widget.groupId = parentId;
  setWidgetStyles(widget, styles, isContainer);
  return widget;
}

function renderElementTree(
  element: Element,
  x: number,
  y: number,
  availableWidth: number,
  inheritedStyles: CssDeclarations,
  parentId: string | null,
  depth: number,
  rules: ReturnType<typeof parseCssRules>,
  state: {
    widgets: Widget[];
    sourceKeys: string[];
    nextZIndex: number;
    astNodesBySourceKey: ReadonlyMap<string, ImportedHtmlNode>;
    forceVisibleSourceKeys: string[];
  },
  allocatedWidth?: number,
  sourceKey = "root",
): number {
  const tag = element.tagName.toUpperCase();
  const forceVisible = state.forceVisibleSourceKeys.some((key) =>
    sourceKey === key || sourceKey.startsWith(`${key}.`),
  );
  if (
    state.widgets.length >= MAX_IMPORTED_WIDGETS ||
    depth > 32 ||
    (SKIPPED_TAGS.has(tag) && tag !== "SVG") ||
    (element.hasAttribute("hidden") && !forceVisible)
  ) return y;

  const declarations = declarationsFor(element, rules);
  const styles = {
    ...Object.fromEntries(
      INHERITED_STYLE_PROPERTIES.flatMap((property) =>
        inheritedStyles[property] ? [[property, inheritedStyles[property]]] : [],
      ),
    ),
    ...declarations,
  };
  if (styles.display === "none") {
    if (!forceVisible) return y;
    delete styles.display;
  }

  if (tag === "SVG") {
    const viewBox = element.getAttribute("viewBox")?.trim().split(/[\s,]+/).map(Number) ?? [];
    const validViewBox = viewBox.length === 4 && viewBox.every(Number.isFinite) &&
      viewBox[2] > 0 && viewBox[3] > 0;
    const viewBoxX = validViewBox ? viewBox[0] : 0;
    const viewBoxY = validViewBox ? viewBox[1] : 0;
    const viewBoxWidth = validViewBox
      ? viewBox[2]
      : 100;
    const viewBoxHeight = validViewBox
      ? viewBox[3]
      : 100;
    const svgWidth = cssLength(
      declarations.width ?? element.getAttribute("width") ?? undefined,
      availableWidth,
      Math.min(48, availableWidth),
    );
    const svgHeight = cssLength(
      declarations.height ?? element.getAttribute("height") ?? undefined,
      viewBoxWidth,
      svgWidth * viewBoxHeight / viewBoxWidth,
    );
    for (const [pathIndex, path] of Array.from(element.querySelectorAll("path")).slice(0, 20).entries()) {
      if (state.widgets.length >= MAX_IMPORTED_WIDGETS) break;
      const pathStyles = declarationsFor(path, rules);
      const pathWidget = createHtmlWidget(
        path,
        {
          ...styles,
          ...pathStyles,
          fill: path.getAttribute("fill") ?? pathStyles.fill ?? styles.fill,
          stroke: path.getAttribute("stroke") ?? pathStyles.stroke ?? styles.stroke,
          "stroke-width": path.getAttribute("stroke-width") ??
            pathStyles["stroke-width"] ?? styles["stroke-width"],
        },
        { x, y, width: svgWidth, height: svgHeight },
        state.nextZIndex++,
        parentId,
        undefined,
        { x: viewBoxX, y: viewBoxY, width: viewBoxWidth, height: viewBoxHeight },
      );
      if (pathWidget) {
        pathWidget.props.importedSourceKey = `${sourceKey}.path.${pathIndex}`;
        state.widgets.push(pathWidget);
        state.sourceKeys.push(`${sourceKey}.path.${pathIndex}`);
      }
    }
    return y + svgHeight;
  }

  const isContainer = LAYOUT_TAGS.has(tag);
  const marginTop = cssLength(styles["margin-top"], availableWidth, 0);
  const marginBottom = cssLength(styles["margin-bottom"], availableWidth, 8);
  const marginLeft = cssLength(styles["margin-left"], availableWidth, 0);
  const marginRight = cssLength(styles["margin-right"], availableWidth, 0);
  const text = getElementText(element);
  const fontSize = cssLength(
    styles["font-size"],
    availableWidth,
    /^H[1-6]$/.test(tag) ? 30 - Number(tag[1]) * 2 : 16,
  );
  const widthValue = styles.width ??
    (tag === "IMG" || tag === "VIDEO" ? element.getAttribute("width") ?? undefined : undefined);
  const heightValue = styles.height ??
    (tag === "IMG" || tag === "VIDEO" ? element.getAttribute("height") ?? undefined : undefined);
  const maxWidth = cssLength(styles["max-width"], availableWidth, availableWidth);
  const minWidth = cssLength(styles["min-width"], availableWidth, 0);
  const naturalWidth = allocatedWidth ?? cssLength(
    widthValue,
    availableWidth,
    tag === "BUTTON"
      ? Math.max(88, Math.ceil(text.length * fontSize * 0.62 + 28))
      : tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA"
        ? Math.min(240, availableWidth)
        : tag === "IMG" || tag === "VIDEO"
          ? Math.min(tag === "VIDEO" ? 320 : 200, availableWidth)
          : availableWidth - marginLeft - marginRight,
  );
  const width = Math.max(1, Math.min(
    availableWidth,
    Math.max(minWidth, Math.min(maxWidth, naturalWidth)),
  ));
  const isPositioned = styles.position === "absolute" || styles.position === "fixed";
  const left = isPositioned
    ? cssLength(styles.left, availableWidth, x)
    : x + marginLeft;
  const top = isPositioned
    ? cssLength(styles.top, availableWidth, y)
    : y + marginTop;
  const padding = cssLength(styles.padding, width, 0);
  const paddingLeft = cssLength(styles["padding-left"], width, padding);
  const paddingRight = cssLength(styles["padding-right"], width, padding);
  const paddingTop = cssLength(styles["padding-top"], width, padding);
  const paddingBottom = cssLength(styles["padding-bottom"], width, padding);
  const lineHeightRatio = cssLineHeightRatio(styles["line-height"], fontSize);
  const lineHeight = fontSize * lineHeightRatio;
  const explicitHeight = heightValue !== undefined;
  const minHeight = cssLength(styles["min-height"], width, 0);
  const maxHeight = cssLength(styles["max-height"], width, 16_384);
  const desiredHeight = explicitHeight
    ? Math.max(minHeight, Math.min(maxHeight, cssLength(heightValue, width, 1)))
    : isContainer
      ? minHeight || 1
      : tag === "IMG" || tag === "VIDEO"
        ? Math.max(minHeight, Math.min(maxHeight, tag === "VIDEO" ? 180 : 120))
        : ["BUTTON", "INPUT", "TEXTAREA", "SELECT"].includes(tag)
        ? Math.max(minHeight, Math.min(maxHeight, 40))
        : Math.max(minHeight, Math.min(
          maxHeight,
          Math.max(1, Math.ceil(Math.max(1, text.length) * fontSize * 0.55 / Math.max(1, width - paddingLeft - paddingRight))) * lineHeight + paddingTop + paddingBottom,
        ));

  const directText = getDirectText(element);
  const hasDirectText = Boolean(getElementText(element));
  const willRender = isContainer || SEMANTIC_TAGS.has(tag) || tag === "TABLE" || tag === "VIDEO" ||
    tag === "PATH" || hasDirectText;
  const widgetHeight = explicitHeight
    ? desiredHeight
    : isContainer
      ? 32
      : desiredHeight;
  const box = {
    x: left,
    y: top,
    width,
    height: Math.max(1, Math.min(16_384, widgetHeight)),
  };
  const widget = willRender && tag !== "BODY" && tag !== "LABEL" && state.widgets.length < MAX_IMPORTED_WIDGETS
    ? createHtmlWidget(
      element,
      styles,
      box,
      state.nextZIndex++,
      parentId,
      state.astNodesBySourceKey.get(sourceKey),
    )
    : undefined;
  if (widget) {
    widget.props.importedSourceKey = sourceKey;
    state.widgets.push(widget);
    state.sourceKeys.push(sourceKey);
  }
  const ownId = widget?.id ?? parentId;
  const childStartX = left + paddingLeft;
  const childStartY = top + paddingTop;
  const childWidth = Math.max(1, width - paddingLeft - paddingRight);
  const children = (isContainer || tag === "TABLE" || tag === "SVG" || tag === "LABEL")
    ? Array.from(element.children)
      .filter((child) => (
        !SKIPPED_TAGS.has(child.tagName.toUpperCase()) ||
        child.tagName.toUpperCase() === "SVG"
      ) && !child.hasAttribute("hidden"))
    : [];
  const childIndexes = new Map(
    Array.from(element.children, (child, index) => [child, index] as const),
  );
  let childBottom = childStartY;
  const display = styles.display;
  const flexRow = (display === "flex" || display === "inline-flex") && styles["flex-direction"] !== "column";
  const gap = cssLength(styles.gap, childWidth, 0);
  const gridColumns = styles["grid-template-columns"]?.match(/^repeat\(\s*(\d+)\s*,/i)?.[1];
  const gridColumnCount = display === "grid"
    ? Math.max(1, Math.min(12, Number(gridColumns) || splitCssTokens(styles["grid-template-columns"] ?? "").length || 1))
    : 1;

  if ((isContainer || tag === "LABEL") && directText && state.widgets.length < MAX_IMPORTED_WIDGETS) {
    const textElement = element.ownerDocument.createElement("p");
    textElement.textContent = directText;
    const textHeight = Math.max(1, Math.ceil(directText.length * fontSize * 0.55 / childWidth)) * lineHeight;
    const textWidget = createHtmlWidget(
      textElement,
      styles,
      { x: childStartX, y: childStartY, width: childWidth, height: textHeight },
      state.nextZIndex++,
      ownId,
    );
    if (textWidget) {
      textWidget.props.importedSourceKey = `${sourceKey}.text`;
      state.widgets.push(textWidget);
      state.sourceKeys.push(`${sourceKey}.text`);
    }
    childBottom = childStartY + textHeight + gap;
  }

  const columnCount = flexRow ? Math.max(1, children.length) : gridColumnCount;
  const rowChildWidth = columnCount > 1
    ? Math.max(1, (childWidth - gap * (columnCount - 1)) / columnCount)
    : childWidth;
  if (flexRow && children.length) {
    // Real flexbox: an item with no width takes its content's width and the row is packed by
    // justify-content (left-aligned by default). Items that grow (flex: 1) or have nothing to
    // size by share the space that is left (B52).
    const childStylesList = children.map((child) => declarationsFor(child, rules));
    const gapsWidth = gap * (children.length - 1);
    const bases = children.map((child, index) => {
      const childStyles = childStylesList[index];
      if (childStyles.width) return cssLength(childStyles.width, childWidth, childWidth);
      if (childStyles["max-width"]) return cssLength(childStyles["max-width"], childWidth, childWidth);
      return flexItemContentWidth(child, childStyles, fontSize, childWidth);
    });
    const grows = childStylesList.map((childStyles, index) => {
      const grow = flexGrowOf(childStyles);
      return grow > 0 ? grow : bases[index] === 0 ? 1 : 0;
    });
    const totalGrow = grows.reduce((sum, item) => sum + item, 0);
    const baseTotal = bases.reduce((sum, item) => sum + item, 0);
    const freeWidth = Math.max(0, childWidth - gapsWidth - baseTotal);
    let widths = bases.map((item, index) => item + (totalGrow ? freeWidth * grows[index] / totalGrow : 0));
    const widthTotal = widths.reduce((sum, item) => sum + item, 0);
    if (widthTotal + gapsWidth > childWidth) {
      const shrink = Math.max(0, childWidth - gapsWidth) / Math.max(1, widthTotal);
      widths = widths.map((item) => item * shrink);
    }
    const leftover = Math.max(0, childWidth - gapsWidth - widths.reduce((sum, item) => sum + item, 0));
    const count = children.length;
    const justify = (styles["justify-content"] ?? "flex-start").toLowerCase();
    let startOffset = 0;
    let extraGap = 0;
    if (leftover > 0) {
      if (justify === "center") startOffset = leftover / 2;
      else if (justify === "flex-end" || justify === "end") startOffset = leftover;
      else if (justify === "space-between" && count > 1) extraGap = leftover / (count - 1);
      else if (justify === "space-around") { extraGap = leftover / count; startOffset = extraGap / 2; }
      else if (justify === "space-evenly") { extraGap = leftover / (count + 1); startOffset = extraGap; }
    }
    const justifyGap = gap + extraGap;
    let cursorX = childStartX + startOffset;
    const rowChildren: Array<{ startIndex: number; endIndex: number; nextY: number }> = [];
    for (const [index, child] of children.entries()) {
      const startIndex = state.widgets.length;
      const nextY = renderElementTree(
        child,
        cursorX,
        childStartY,
        widths[index],
        styles,
        ownId,
        depth + 1,
        rules,
        state,
        widths[index],
        `${sourceKey}.${childIndexes.get(child) ?? index}`,
      );
      rowChildren.push({ startIndex, endIndex: state.widgets.length, nextY });
      cursorX += widths[index] + justifyGap;
      childBottom = Math.max(childBottom, nextY);
    }
    if (styles["align-items"] === "center" || styles["align-items"] === "flex-end") {
      const rowBottom = Math.max(...rowChildren.map(({ nextY }) => nextY));
      for (const childLayout of rowChildren) {
        const remaining = rowBottom - childLayout.nextY;
        const shift = styles["align-items"] === "center" ? remaining / 2 : remaining;
        for (const widget of state.widgets.slice(childLayout.startIndex, childLayout.endIndex)) {
          widget.y += shift;
        }
      }
    }
  } else if (columnCount > 1) {
    let rowTop = childStartY;
    for (let offset = 0; offset < children.length; offset += columnCount) {
      if (state.widgets.length >= MAX_IMPORTED_WIDGETS) break;
      const rowChildren = children.slice(offset, offset + columnCount);
      let rowBottom = rowTop;
      for (const [column, child] of rowChildren.entries()) {
        const nextY = renderElementTree(
          child,
          childStartX + column * (rowChildWidth + gap),
          rowTop,
          rowChildWidth,
          styles,
          ownId,
          depth + 1,
          rules,
          state,
          undefined,
          `${sourceKey}.${childIndexes.get(child) ?? offset + column}`,
        );
        rowBottom = Math.max(rowBottom, nextY);
      }
      rowTop = rowBottom + gap;
    }
    childBottom = Math.max(childBottom, rowTop);
  } else {
    for (const child of children) {
      if (state.widgets.length >= MAX_IMPORTED_WIDGETS) break;
      const nextY = renderElementTree(
        child,
        childStartX,
        childBottom,
        rowChildWidth,
        styles,
        ownId,
        depth + 1,
        rules,
        state,
        undefined,
        `${sourceKey}.${childIndexes.get(child) ?? children.indexOf(child)}`,
      );
      childBottom = nextY + gap;
    }
  }

  const measuredHeight = explicitHeight
    ? desiredHeight
    : isContainer || tag === "LABEL"
      ? Math.max(minHeight, 32, childBottom - top + paddingBottom - (children.length ? gap : 0))
      : desiredHeight;
  if (widget) widget.height = Math.max(1, Math.min(16_384, measuredHeight));
  return isPositioned ? y : top + measuredHeight + marginBottom;
}

export function parseHtmlToAst(
  html: string,
  css: string,
  responsiveBreakpoints: readonly Pick<Breakpoint, "id" | "width">[] = BREAKPOINT_PRESETS,
): ImportedHtmlAst {
  if (html.length > MAX_HTML_LENGTH) throw new Error("HTML import is limited to 200 KB.");
  if (css.length > MAX_CSS_LENGTH) throw new Error("CSS import is limited to 100 KB.");

  const extracted = extractImportedCode(html, css);
  if (extracted.css.length > MAX_CSS_LENGTH) throw new Error("CSS import is limited to 100 KB.");
  const { body } = parseImportedHtmlDocument(extracted.html);
  const rules = parseCssRules(extracted.css);
  const forceVisibleSourceKeys = getAdvancedWebComponentRenderSourceKeys(extracted.html);
  const nodes: ImportedHtmlNode[] = [];
  const links: ImportedHtmlAst["links"] = [];
  const requiredIcons = new Set<string>();
  let truncated = false;

  const collect = (element: Element, parentId: string | null, sourceKey: string) => {
    const forceVisible = forceVisibleSourceKeys.some((key) =>
      sourceKey === key || sourceKey.startsWith(`${key}.`),
    );
    if (
      SKIPPED_TAGS.has(element.tagName.toUpperCase()) ||
      (element.hasAttribute("hidden") && !forceVisible)
    ) return;
    if (nodes.length >= MAX_AST_NODES) {
      truncated = true;
      return;
    }

    const id = `node-${nodes.length + 1}`;
    const icon = iconForElement(element) ?? "Layout";
    nodes.push({
      id,
      sourceKey,
      tagName: element.tagName.toLowerCase(),
      elementName: importedElementName(element),
      computedStyles: computedStylesFor(element, rules),
      parentId,
      suggestedIcon: icon,
      textContent: normalizedText(element),
    });
    if (element.tagName.toUpperCase() === "A") {
      const href = element.getAttribute("href")?.trim();
      if (href) links.push({ nodeId: id, href });
    }
    requiredIcons.add(icon);
    for (const [index, child] of Array.from(element.children).entries()) {
      collect(child, id, `${sourceKey}.${index}`);
    }
  };

  for (const [index, child] of Array.from(body.children).entries()) {
    collect(child, null, `body.${index}`);
  }
  return {
    nodes,
    links,
    mediaBreakpoints: parseImportedMediaBreakpoints(extracted.css, responsiveBreakpoints),
    requiredIcons: [...requiredIcons],
    truncated,
  };
}

interface ImportedElementText {
  kind: "text";
  value: string;
}

interface ImportedElementChild {
  kind: "element";
  value: ImportedElementRecord;
}

type ImportedElementRecordChild = ImportedElementText | ImportedElementChild;

interface ImportedElementRecord {
  occurrence: RepeatedHtmlSubtreeOccurrence;
  fingerprint: string;
  attributes: string;
  computedStyles: string;
  children: ImportedElementRecordChild[];
  nodeCount: number;
}

function stableHtmlImportValue(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableHtmlImportValue).join(",")}]`;
  }
  if (typeof value === "object" && value !== null) {
    return `{${Object.entries(value)
      .sort(([first], [second]) => first.localeCompare(second))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableHtmlImportValue(entry)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function fingerprintHtmlImportValue(value: string): string {
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < value.length; index += 1) {
    const character = value.charCodeAt(index);
    first = Math.imul(first ^ character, 0x01000193);
    second = Math.imul(second ^ character, 0x85ebca6b);
  }
  return `${(first >>> 0).toString(36)}-${(second >>> 0).toString(36)}-${value.length.toString(36)}`;
}

function sameImportedElementTree(
  first: ImportedElementRecord,
  second: ImportedElementRecord,
): boolean {
  if (
    first.fingerprint !== second.fingerprint ||
    first.occurrence.tagName !== second.occurrence.tagName ||
    first.attributes !== second.attributes ||
    first.computedStyles !== second.computedStyles ||
    first.children.length !== second.children.length
  ) {
    return false;
  }

  return first.children.every((child, index) => {
    const candidate = second.children[index];
    if (child.kind !== candidate.kind) return false;
    return child.kind === "text"
      ? candidate.kind === "text" && child.value === candidate.value
      : candidate.kind === "element" && sameImportedElementTree(child.value, candidate.value);
  });
}

export function findRepeatedHtmlSubtrees(
  pages: readonly { html: string; css: string }[],
): RepeatedHtmlSubtree[] {
  const groups: Array<{
    representative: ImportedElementRecord;
    occurrences: RepeatedHtmlSubtreeOccurrence[];
  }> = [];
  const groupsByFingerprint = new Map<string, typeof groups>();

  for (const [pageIndex, page] of pages.entries()) {
    const ast = parseHtmlToAst(page.html, page.css);
    const nodesBySourceKey = new Map(ast.nodes.map((node) => [node.sourceKey, node]));
    const { html } = extractImportedCode(page.html, page.css);
    const { body } = parseImportedHtmlDocument(html);
    const records: ImportedElementRecord[] = [];

    const collect = (element: Element, sourceKey: string): ImportedElementRecord | null => {
      if (SKIPPED_TAGS.has(element.tagName.toUpperCase()) || element.hasAttribute("hidden")) {
        return null;
      }
      const node = nodesBySourceKey.get(sourceKey);
      if (!node) return null;

      const children: ImportedElementRecordChild[] = [];
      let childElementIndex = 0;
      for (const child of Array.from(element.childNodes)) {
        if (child.nodeType === 1) {
          const childSourceKey = `${sourceKey}.${childElementIndex}`;
          childElementIndex += 1;
          const childRecord = collect(child as Element, childSourceKey);
          if (childRecord) children.push({ kind: "element", value: childRecord });
        } else if (child.nodeType === 3) {
          const text = (child.textContent ?? "").replace(/\s+/g, " ");
          if (text.trim()) children.push({ kind: "text", value: text });
        }
      }

      const attributes = stableHtmlImportValue(
        Array.from(element.attributes)
          .map(({ name, value }) => [name, value])
          .sort(([first], [second]) => String(first).localeCompare(String(second))),
      );
      const computedStyles = stableHtmlImportValue(node.computedStyles);
      const fingerprint = fingerprintHtmlImportValue(stableHtmlImportValue([
        node.tagName,
        attributes,
        computedStyles,
        children.map((child) =>
          child.kind === "text"
            ? ["text", child.value]
            : ["element", child.value.fingerprint],
        ),
      ]));
      const record: ImportedElementRecord = {
        occurrence: { pageIndex, sourceKey, tagName: node.tagName, elementName: node.elementName },
        fingerprint,
        attributes,
        computedStyles,
        children,
        nodeCount: 1 + children.reduce(
          (count, child) => count + (child.kind === "element" ? child.value.nodeCount : 0),
          0,
        ),
      };
      records.push(record);
      return record;
    };

    for (const [index, element] of Array.from(body.children).entries()) {
      collect(element, `body.${index}`);
    }

    for (const record of records) {
      let candidates = groupsByFingerprint.get(record.fingerprint);
      if (!candidates) {
        candidates = [];
        groupsByFingerprint.set(record.fingerprint, candidates);
      }
      let group = candidates.find((candidate) =>
        sameImportedElementTree(candidate.representative, record),
      );
      if (!group) {
        group = { representative: record, occurrences: [] };
        groups.push(group);
        candidates.push(group);
      }
      group.occurrences.push(record.occurrence);
    }
  }

  return groups
    .filter((group) => new Set(group.occurrences.map(({ pageIndex }) => pageIndex)).size >= 2)
    .map((group) => ({
      signature: group.representative.fingerprint,
      nodeCount: group.representative.nodeCount,
      occurrences: group.occurrences,
    }));
}

export function findRequiredIcons(html: string): Pick<ImportedHtmlAst, "requiredIcons" | "truncated"> {
  if (html.length > MAX_HTML_LENGTH) throw new Error("HTML import is limited to 200 KB.");

  const extracted = extractImportedCode(html);
  const { body } = parseImportedHtmlDocument(extracted.html);
  const forceVisibleSourceKeys = getAdvancedWebComponentRenderSourceKeys(extracted.html);
  const requiredIcons = new Set<string>();
  let nodeCount = 0;
  let truncated = false;

  const collect = (element: Element, sourceKey: string) => {
    const forceVisible = forceVisibleSourceKeys.some((key) =>
      sourceKey === key || sourceKey.startsWith(`${key}.`),
    );
    if (
      SKIPPED_TAGS.has(element.tagName.toUpperCase()) ||
      (element.hasAttribute("hidden") && !forceVisible)
    ) return;
    if (nodeCount >= MAX_AST_NODES) {
      truncated = true;
      return;
    }
    nodeCount += 1;
    const icon = iconForElement(element);
    if (icon) requiredIcons.add(icon);
    for (const [index, child] of Array.from(element.children).entries()) {
      collect(child, `${sourceKey}.${index}`);
    }
  };

  for (const [index, child] of Array.from(body.children).entries()) {
    collect(child, `body.${index}`);
  }
  return { requiredIcons: [...requiredIcons], truncated };
}

export function importHtmlToWidgets(
  html: string,
  css: string,
  canvasWidth: number,
  firstZIndex = 0,
  responsiveBreakpoints: readonly Pick<Breakpoint, "id" | "width">[] = [],
  measuredLayouts?: ReadonlyMap<number, MeasuredLayout>,
): Widget[] {
  if (html.length > MAX_HTML_LENGTH) throw new Error("HTML import is limited to 200 KB.");
  if (css.length > MAX_CSS_LENGTH) throw new Error("CSS import is limited to 100 KB.");

  const extracted = extractImportedCode(html, css);
  if (extracted.css.length > MAX_CSS_LENGTH) throw new Error("CSS import is limited to 100 KB.");
  const forceVisibleSourceKeys = getAdvancedWebComponentRenderSourceKeys(extracted.html);
  const astNodesBySourceKey = new Map(
    parseHtmlToAst(
      html,
      css,
      responsiveBreakpoints.length > 0 ? responsiveBreakpoints : BREAKPOINT_PRESETS,
    ).nodes.map((node) => [node.sourceKey, node]),
  );
  const renderAtWidth = (width: number) => {
    const { document, body } = parseImportedHtmlDocument(extracted.html);
    const rules = parseCssRules(extracted.css, width);
    const bodyStyles = declarationsFor(body, rules);
    const bodyPadding = cssLength(bodyStyles.padding, width, 0);
    const rootX = 24 + cssLength(bodyStyles["padding-left"], width, bodyPadding);
    const rootY = 24 + cssLength(bodyStyles["padding-top"], width, bodyPadding);
    const rootWidth = Math.max(
      160,
      Math.floor(width) - 48 -
        cssLength(bodyStyles["padding-left"], width, bodyPadding) -
        cssLength(bodyStyles["padding-right"], width, bodyPadding),
    );
    const state = {
      widgets: [] as Widget[],
      sourceKeys: [] as string[],
      nextZIndex: firstZIndex,
      astNodesBySourceKey,
      forceVisibleSourceKeys,
    };
    let cursorY = rootY;

    const bodyText = getDirectText(body);
    if (bodyText && state.widgets.length < MAX_IMPORTED_WIDGETS) {
      const textElement = document.createElement("p");
      textElement.textContent = bodyText;
      cursorY = renderElementTree(
        textElement,
        rootX,
        cursorY,
        rootWidth,
        bodyStyles,
        null,
        0,
        rules,
        state,
        undefined,
        "body.text",
      );
    }
    for (const [index, child] of Array.from(body.children).entries()) {
      if (state.widgets.length >= MAX_IMPORTED_WIDGETS) break;
      cursorY = renderElementTree(
        child,
        rootX,
        cursorY,
        rootWidth,
        bodyStyles,
        null,
        0,
        rules,
        state,
        undefined,
        `body.${index}`,
      );
    }
    // Where the real browser engine measured the page, use its boxes: they include flexbox,
    // grid, centring and media queries exactly, with the page edge at the screen edge.
    const measured = measuredLayouts?.get(width);
    if (measured) {
      for (const [index, widget] of state.widgets.entries()) {
        const box = measured.get(state.sourceKeys[index]);
        if (!box) continue;
        const forceVisible = forceVisibleSourceKeys.some((key) =>
          state.sourceKeys[index] === key || state.sourceKeys[index].startsWith(`${key}.`),
        );
        if (box.width === 0 && box.height === 0 && !forceVisible) {
          widget.visible = false;
          continue;
        }
        widget.x = box.x;
        widget.y = box.y;
        widget.width = Math.max(1, box.width);
        widget.height = Math.max(1, box.height);
        const fontSize = widget.props.fontSize;
        if (typeof fontSize === "number" && fontSize > 0 && typeof widget.props.text === "string") {
          // Use the line height the browser actually rendered, so wrapped lines all fit the box.
          if (box.lineHeight) widget.props.lineHeight = Math.round((box.lineHeight / fontSize) * 1000) / 1000;
          // Canvas text measures a touch wider than browser text; give it room so the last
          // glyph never wraps away, keeping the text anchored where the page aligned it.
          if (widget.type === "heading" || widget.type === "paragraph" || widget.type === "link") {
            const slack = Math.ceil(fontSize * 0.2);
            const align = widget.props.align;
            widget.x -= align === "center" ? slack / 2 : align === "right" ? slack : 0;
            widget.width += slack;
          }
        }
      }
    }
    return state;
  };

  const base = renderAtWidth(canvasWidth);
  if (base.widgets.length === 0) {
    throw new Error("No supported text or controls were found in the HTML.");
  }

  const baseIndex = new Map(base.sourceKeys.map((key, index) => [key, index]));
  const variants = new Map<string, { widgets: Widget[]; sourceKeys: string[] }>();
  for (const breakpoint of responsiveBreakpoints) {
    if (!breakpoint.id || !Number.isFinite(breakpoint.width) || breakpoint.width <= 0) continue;
    variants.set(breakpoint.id, renderAtWidth(breakpoint.width));
  }

  for (const variant of variants.values()) {
    const variantIdToSourceKey = new Map(
      variant.widgets.map((widget, index) => [widget.id, variant.sourceKeys[index]]),
    );
    for (const [index, sourceKey] of variant.sourceKeys.entries()) {
      if (baseIndex.has(sourceKey)) continue;
      const variantWidget = variant.widgets[index];
      const parentSourceKey = variantWidget.groupId
        ? variantIdToSourceKey.get(variantWidget.groupId)
        : undefined;
      const parentIndex = parentSourceKey ? baseIndex.get(parentSourceKey) : undefined;
      const widget: Widget = {
        ...variantWidget,
        id: crypto.randomUUID(),
        zIndex: firstZIndex + base.widgets.length,
        visible: false,
        groupId: parentIndex === undefined ? undefined : base.widgets[parentIndex].id,
        overrides: undefined,
      };
      baseIndex.set(sourceKey, base.widgets.length);
      base.widgets.push(widget);
      base.sourceKeys.push(sourceKey);
    }
  }

  for (const [breakpointId, variant] of variants) {
    const variantIndex = new Map(variant.sourceKeys.map((key, index) => [key, index]));
    for (const [sourceKey, widgetIndex] of baseIndex) {
      const widget = base.widgets[widgetIndex];
      const variantWidgetIndex = variantIndex.get(sourceKey);
      if (variantWidgetIndex === undefined) {
        widget.overrides = {
          ...widget.overrides,
          [breakpointId]: { visible: false },
        };
        continue;
      }
      const variantWidget = variant.widgets[variantWidgetIndex];
      const override: WidgetOverride = {};
      for (const property of ["x", "y", "width", "height", "rotation", "opacity"] as const) {
        if (widget[property] !== variantWidget[property]) override[property] = variantWidget[property];
      }
      if (JSON.stringify(widget.style) !== JSON.stringify(variantWidget.style)) {
        override.style = variantWidget.style;
      }
      if (JSON.stringify(widget.props) !== JSON.stringify(variantWidget.props)) {
        override.props = variantWidget.props;
      }
      if (widget.visible !== variantWidget.visible) override.visible = variantWidget.visible;
      if (Object.keys(override).length) {
        widget.overrides = { ...widget.overrides, [breakpointId]: override };
      }
    }
  }
  return base.widgets;
}
