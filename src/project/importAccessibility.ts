import { extractImportedCode, parseImportedHtmlDocument } from "./importedCode";

const MAX_HTML_LENGTH = 200_000;
const MAX_SCANNED_ELEMENTS = 2_000;
const MAX_REPORTED_ISSUES = 100;
const INTERACTIVE_SELECTOR = [
  "button",
  "input:not([type='hidden'])",
  "select",
  "textarea",
  "a[href]",
  "summary",
  "[role='button']",
  "[role='link']",
  "[role='tab']",
  "[role='checkbox']",
  "[role='radio']",
].join(", ");

export interface ImportedAccessibilityIssue {
  rule: "missing-image-alt" | "unnamed-interactive" | "heading-order";
  target: string;
  message: string;
}

export interface ImportedAccessibilityAudit {
  issues: ImportedAccessibilityIssue[];
  truncated: boolean;
}

function normalizedText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function elementText(element: Element): string {
  const descendants = Array.from(element.querySelectorAll("img[alt], svg title"))
    .map((descendant) => descendant.tagName.toLowerCase() === "img"
      ? descendant.getAttribute("alt") ?? ""
      : descendant.textContent ?? "");
  return normalizedText([element.textContent ?? "", ...descendants].join(" "));
}

function associatedLabelText(element: Element, document: Document): string {
  const id = element.getAttribute("id");
  return normalizedText(Array.from(document.querySelectorAll("label"))
    .filter((label) => label.contains(element) || (id !== null && label.htmlFor === id))
    .map((label) => {
      const clone = label.cloneNode(true) as Element;
      clone.querySelectorAll("input, textarea, select, button")
        .forEach((control) => control.remove());
      return clone.textContent ?? "";
    })
    .join(" "));
}

export function getExplicitAccessibleName(element: Element): string {
  const document = element.ownerDocument;
  const labelledBy = element.getAttribute("aria-labelledby")
    ?.split(/\s+/)
    .map((id) => {
      const referencedElement = document.getElementById(id);
      return referencedElement ? elementText(referencedElement) : "";
    })
    .filter(Boolean)
    .join(" ");
  if (labelledBy && normalizedText(labelledBy)) return normalizedText(labelledBy);

  const ariaLabel = element.getAttribute("aria-label");
  if (ariaLabel?.trim()) return ariaLabel.trim();

  return associatedLabelText(element, document);
}

function accessibleName(element: Element): string {
  const explicitName = getExplicitAccessibleName(element);
  if (explicitName) return explicitName;

  const tagName = element.tagName.toLowerCase();
  if (tagName === "input") {
    const type = (element.getAttribute("type") ?? "text").toLowerCase();
    if (type === "image") return element.getAttribute("alt")?.trim() ?? "";
    if (["button", "submit", "reset"].includes(type)) {
      const value = element.getAttribute("value")?.trim();
      if (value) return value;
      if (type === "submit") return "Submit";
      if (type === "reset") return "Reset";
    }
  }

  if (tagName === "select" || tagName === "textarea") {
    return element.getAttribute("title")?.trim() ?? "";
  }

  const text = elementText(element);
  if (text) return text;
  return element.getAttribute("title")?.trim() ?? "";
}

function targetName(element: Element): string {
  const id = element.getAttribute("id");
  if (id) return `<${element.tagName.toLowerCase()} id="${id}">`;

  const name = element.getAttribute("name");
  if (name) return `<${element.tagName.toLowerCase()} name="${name}">`;

  const source = element.getAttribute("src") ?? element.getAttribute("href");
  if (source) {
    const attribute = element.tagName.toLowerCase() === "img" ? "src" : "href";
    return `<${element.tagName.toLowerCase()} ${attribute}="${source.slice(0, 80)}">`;
  }

  return `<${element.tagName.toLowerCase()}>`;
}

export function analyzeImportedAccessibility(html: string): ImportedAccessibilityAudit {
  if (html.length > MAX_HTML_LENGTH) {
    throw new Error("HTML import is limited to 200 KB.");
  }

  const { body } = parseImportedHtmlDocument(extractImportedCode(html).html);
  const elements = Array.from(body.querySelectorAll("*"));
  const scannedElements = elements.slice(0, MAX_SCANNED_ELEMENTS);
  const issues: ImportedAccessibilityIssue[] = [];
  let previousHeadingLevel: number | undefined;

  for (const element of scannedElements) {
    if (element.closest("[hidden], [aria-hidden='true']")) continue;

    const alt = element.getAttribute("alt");
    if (element.tagName.toLowerCase() === "img" && (alt === null || (alt.trim() === "" && alt !== ""))) {
      issues.push({
        rule: "missing-image-alt",
        target: targetName(element),
        message: 'Image is missing alt text. Add a description or use alt="" if decorative.',
      });
    }

    if (element.matches(INTERACTIVE_SELECTOR) && !accessibleName(element)) {
      issues.push({
        rule: "unnamed-interactive",
        target: targetName(element),
        message: "Interactive element has no accessible name. Add visible text, a label, or an ARIA name.",
      });
    }

    const headingLevel = /^h([1-6])$/i.exec(element.tagName)?.[1];
    if (headingLevel) {
      const level = Number(headingLevel);
      if (previousHeadingLevel !== undefined && level > previousHeadingLevel + 1) {
        issues.push({
          rule: "heading-order",
          target: targetName(element),
          message: `Heading level skips from h${previousHeadingLevel} to h${level}.`,
        });
      }
      previousHeadingLevel = level;
    }
  }

  return {
    issues: issues.slice(0, MAX_REPORTED_ISSUES),
    truncated: elements.length > scannedElements.length || issues.length > MAX_REPORTED_ISSUES,
  };
}
