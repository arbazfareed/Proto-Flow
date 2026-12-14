export const DEFAULT_TEXT_FONT_SIZE = 24;
export const DEFAULT_TEXT_LINE_HEIGHT = 1.2;

export function isCanvasTextWidget(type: string): boolean {
  return type === "text" ||
    type === "heading" ||
    type === "paragraph" ||
    type === "label" ||
    type === "link";
}
