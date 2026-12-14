import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import {
  Code2,
  Crosshair,
  FileText,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  findRepeatedHtmlSubtrees,
  findRequiredIcons,
  parseImportedMediaBreakpoints,
} from "../project/htmlImport";
import {
  getAdvancedWebComponentCandidates,
  type AdvancedWebComponentCandidate,
} from "../project/advancedWebComponentMapper";
import {
  analyzeImportedAccessibility,
  type ImportedAccessibilityIssue,
} from "../project/importAccessibility";
import { extractImportedCode } from "../project/importedCode";
import {
  analyzeImportedJsListeners,
} from "../project/importedJsEvents";
import type { ImportedJsListenerSuggestion } from "../project/importedJsEvents";
import {
  createImportedDomInspectorScript,
  parseImportedDomSelectionMessage,
} from "../project/importedDomInspector";
import type {
  ImportedDomInteractionBinding,
  ImportedDomSelection,
} from "../project/importedDomInspector";
import {
  createDesignTokenCollectorScript,
  parseImportedDesignTokenMessage,
} from "../project/importedDesignTokens";
import type { ImportedDesignTokens } from "../project/importedDesignTokens";
import { resolveExternalAssets } from "../project/externalAssets";
import { IMPORTED_HTML_ICON_REGISTRY } from "./widgetIcons";

export interface ImportedCode {
  html: string;
  css: string;
  javascript: string;
}

export interface ImportedCodePage extends ImportedCode {
  id: string;
  name: string;
  path: string;
}

export interface ImportedCodePageRender {
  page: ImportedCodePage;
  code: Pick<ImportedCode, "html" | "css">;
  tokens: ImportedDesignTokens;
  interactionBinding: ImportedDomInteractionBinding | null;
  javascriptListeners: ImportedJsListenerSuggestion[];
  sourceCode: ImportedCode;
}

export interface ImportConversionOptions {
  dynamicPanelSourceKeysByPageId: Record<string, string[]>;
  repeatedHtmlSignatures: string[];
}

interface ImportReviewSummary {
  pageCount: number;
  accessibilityIssues: Array<ImportedAccessibilityIssue & {
    pageId: string;
    pageName: string;
  }>;
  accessibilityScanTruncated: boolean;
  dynamicPanels: Array<AdvancedWebComponentCandidate & {
    pageId: string;
    pageName: string;
  }>;
  repeatedComponents: Array<{
    signature: string;
    label: string;
    pageNames: string[];
    nodeCount: number;
  }>;
}

interface ImportCodeDialogProps {
  initialCode?: ImportedCode | null;
  initialPages?: ImportedCodePage[] | null;
  screens: Array<{ id: string; name: string }>;
  sourceScreenId: string;
  onClose: () => void;
  onDraftChange?: (code: ImportedCode) => void;
  onPagesDraftChange?: (pages: ImportedCodePage[]) => void;
  onRenderOnCanvas: (
    code: Pick<ImportedCode, "html" | "css">,
    tokens: ImportedDesignTokens,
    interactionBinding: ImportedDomInteractionBinding | null,
    javascriptListeners: ImportedJsListenerSuggestion[],
    sourceCode: ImportedCode,
    pageId: string,
    conversionOptions: ImportConversionOptions,
  ) => void | Promise<void>;
  onRenderPages?: (
    pages: ImportedCodePageRender[],
    conversionOptions: ImportConversionOptions,
  ) => void | Promise<void>;
}

const INITIAL_HTML = `<main class="card">
  <h1>Welcome to ProtoFlow</h1>
  <p>Edit the code to update this preview.</p>
  <button id="demo-button">Try it</button>
</main>`;

const INITIAL_CSS = `body {
  margin: 0;
  padding: 32px;
  font-family: Arial, sans-serif;
  color: #242033;
  background: #f3f0fa;
}
.card {
  max-width: 420px;
  padding: 28px;
  border-radius: 16px;
  background: white;
  box-shadow: 0 12px 32px #30204a22;
}
button {
  padding: 10px 16px;
  border: 0;
  border-radius: 8px;
  color: white;
  background: #795ed0;
  cursor: pointer;
}`;

const INITIAL_JS = `document.querySelector("#demo-button")?.addEventListener("click", (event) => {
  event.currentTarget.textContent = "It works!";
});`;

function getDocumentTitle(html: string): string {
  if (typeof DOMParser === "undefined") return "";
  return new DOMParser().parseFromString(html, "text/html").title.trim().slice(0, 120);
}

function createImportedPage(index: number, code?: ImportedCode): ImportedCodePage {
  const defaultName = `Page ${index}`;
  const title = code ? getDocumentTitle(code.html) : "";
  return {
    id: crypto.randomUUID(),
    name: title || defaultName,
    path: index === 1 ? "index.html" : `page-${index}.html`,
    html: code?.html ?? `<main><h1>${defaultName}</h1></main>`,
    css: code?.css ?? (index === 1 ? INITIAL_CSS : ""),
    javascript: code?.javascript ?? (index === 1 ? INITIAL_JS : ""),
  };
}

const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob: https:",
  "font-src data:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-src 'none'",
  "object-src 'none'",
].join("; ");

export function compileSandboxDocument(
  html: string,
  css: string,
  javascript: string,
  tokenNonce = "preview",
): string {
  const extracted = extractImportedCode(html, css, javascript);
  if (extracted.html.length + extracted.css.length + extracted.javascript.length > 300_000) {
    throw new Error("Imported HTML, CSS, and JavaScript are limited to 300 KB.");
  }
  const safeCss = extracted.css.replace(/<\/style/gi, "<\\/style");
  const safeJavascript = extracted.javascript.replace(/<\/script/gi, "<\\/script");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}">
  <meta name="referrer" content="no-referrer">
  <style>${safeCss}</style>
</head>
<body>
${extracted.html}
<script>${createImportedDomInspectorScript(tokenNonce)}</script>
<script>${createDesignTokenCollectorScript(tokenNonce)}</script>
<script>${safeJavascript}</script>
</body>
</html>`;
}

function getExternalCode(
html: string,
css: string,
javascript: string,
): { css: string; javascript: string } {
const documentSources = extractImportedCode(html);
const hasEmbeddedSources = Boolean(documentSources.css || documentSources.javascript);
const isFullDocument = /<!doctype\b|<html(?:\s|>)/i.test(html);
const shouldIgnoreUntouchedDefaults = hasEmbeddedSources || isFullDocument;
return {
  css: shouldIgnoreUntouchedDefaults && css === INITIAL_CSS ? "" : css,
  javascript: shouldIgnoreUntouchedDefaults && javascript === INITIAL_JS ? "" : javascript,
};
}

export function ImportCodeDialog({
  initialCode,
  initialPages,
  screens,
  sourceScreenId,
  onClose,
  onDraftChange,
  onPagesDraftChange,
  onRenderOnCanvas,
  onRenderPages,
}: ImportCodeDialogProps) {
  const [pages, setPages] = useState<ImportedCodePage[]>(() =>
    initialPages?.length
      ? initialPages
      : [createImportedPage(1, initialCode ?? {
          html: INITIAL_HTML,
          css: INITIAL_CSS,
          javascript: INITIAL_JS,
        })],
  );
  const [activePageId, setActivePageId] = useState(pages[0].id);
  const activePage = pages.find((page) => page.id === activePageId) ?? pages[0];
  const [activeTab, setActiveTab] = useState<"html" | "css" | "js">("html");
  const [html, setHtml] = useState(activePage.html);
  const [css, setCss] = useState(activePage.css);
  const [javascript, setJavascript] = useState(activePage.javascript);
  const [previewDocument, setPreviewDocument] = useState("");
  const [error, setError] = useState("");
  const [rendering, setRendering] = useState(false);
  const [reviewSummary, setReviewSummary] = useState<ImportReviewSummary | null>(null);
  const [conversionOptions, setConversionOptions] = useState<ImportConversionOptions>({
    dynamicPanelSourceKeysByPageId: {},
    repeatedHtmlSignatures: [],
  });
  const previewNonce = useMemo(() => crypto.randomUUID(), []);
  const [designTokensByPage, setDesignTokensByPage] =
    useState<Record<string, ImportedDesignTokens>>({});
  const designTokens = designTokensByPage[activePageId] ?? { colors: [], textStyles: [] };
  const setDesignTokens = (tokens: ImportedDesignTokens) => {
    setDesignTokensByPage((current) => ({ ...current, [activePageId]: tokens }));
  };
  const [inspectorMode, setInspectorMode] = useState(false);
  const [selectedDomNode, setSelectedDomNode] = useState<ImportedDomSelection | null>(null);
  const [interactionBindings, setInteractionBindings] =
    useState<Record<string, ImportedDomInteractionBinding>>({});
  const interactionBinding = interactionBindings[activePageId] ?? null;
  const setInteractionBinding = (binding: ImportedDomInteractionBinding | null) => {
    setInteractionBindings((current) => {
      const next = { ...current };
      if (binding) next[activePageId] = binding;
      else delete next[activePageId];
      return next;
    });
  };
  const [convertedListenerIdsByPage, setConvertedListenerIdsByPage] =
    useState<Record<string, string[]>>({});
  const convertedListenerIds = convertedListenerIdsByPage[activePageId] ?? [];
  const setConvertedListenerIds = (update: (ids: string[]) => string[]) => {
    setConvertedListenerIdsByPage((current) => ({
      ...current,
      [activePageId]: update(current[activePageId] ?? []),
    }));
  };
  const [assetBaseUrl, setAssetBaseUrl] = useState("");
  const [assetWarnings, setAssetWarnings] = useState<string[]>([]);
  const [resolvingAssets, setResolvingAssets] = useState(false);
  const [targetScreenId, setTargetScreenId] = useState(
    () => screens.find((screen) => screen.id !== sourceScreenId)?.id ?? "",
  );
  const previewFrameRef = useRef<HTMLIFrameElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const activeEditorRef = useRef<HTMLTextAreaElement>(null);
  const iconAnalysis = useMemo(() => {
    if (html.length > 200_000) {
      return { requiredIcons: [], truncated: false, unavailable: true };
    }
    return { ...findRequiredIcons(html), unavailable: false };
  }, [html]);
  const unsupportedMediaQueries = useMemo(() => pages.flatMap((page) => {
    const externalCode = getExternalCode(page.html, page.css, page.javascript);
    const source = extractImportedCode(page.html, externalCode.css, externalCode.javascript);
    return parseImportedMediaBreakpoints(source.css)
      .filter(({ supported }) => !supported)
      .map(({ query }) => pages.length > 1 ? `${page.name}: @media ${query}` : `@media ${query}`);
  }), [pages]);
  const javascriptListenerAnalysis = useMemo(
    () => {
      const externalCode = getExternalCode(html, css, javascript);
      const source = extractImportedCode(html, externalCode.css, externalCode.javascript);
      return analyzeImportedJsListeners(source.javascript, source.html);
    },
    [css, html, javascript],
  );

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    activeEditorRef.current?.focus();
    return () => previousFocus?.focus();
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      const externalCode = getExternalCode(html, css, javascript);
      setDesignTokens({ colors: [], textStyles: [] });
      setSelectedDomNode(null);
      setInteractionBinding(null);
      setPreviewDocument(compileSandboxDocument(html, externalCode.css, externalCode.javascript, previewNonce));
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [css, html, javascript, previewNonce]);

  useEffect(() => {
    const handlePreviewMessage = (event: MessageEvent<unknown>) => {
      if (event.source !== document.querySelector<HTMLIFrameElement>(
        'iframe[title="Sandboxed code preview"]',
      )?.contentWindow) return;
      const tokens = parseImportedDesignTokenMessage(event.data, previewNonce);
      if (tokens) setDesignTokens(tokens);
      const selectedNode = parseImportedDomSelectionMessage(event.data, previewNonce);
      if (selectedNode) setSelectedDomNode(selectedNode);
    };
    window.addEventListener("message", handlePreviewMessage);
    return () => window.removeEventListener("message", handlePreviewMessage);
  }, [activePageId, previewNonce]);

  const sendInspectorMode = (enabled: boolean) => {
    previewFrameRef.current?.contentWindow?.postMessage({
      type: "protoflow-dom-inspector-mode",
      nonce: previewNonce,
      enabled,
    }, "*");
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), textarea, select:not(:disabled), iframe',
    );
    if (!focusable?.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const handleReview = () => {
    setError("");
    try {
      const pageSources = pages.map((page) => {
        const externalCode = getExternalCode(page.html, page.css, page.javascript);
        const extracted = extractImportedCode(page.html, externalCode.css, externalCode.javascript);
        return {
          page,
          code: { html: extracted.html, css: extracted.css },
          candidates: getAdvancedWebComponentCandidates(extracted.html),
          accessibility: analyzeImportedAccessibility(extracted.html),
        };
      });
      const repeatedComponents = pages.length > 1
        ? findRepeatedHtmlSubtrees(pageSources.map(({ code }) => code))
        : [];
      const summary: ImportReviewSummary = {
        pageCount: pages.length,
        accessibilityIssues: pageSources.flatMap(({ page, accessibility }) =>
          accessibility.issues.map((issue) => ({
            ...issue,
            pageId: page.id,
            pageName: page.name || page.path,
          })),
        ),
        accessibilityScanTruncated: pageSources.some(({ accessibility }) =>
          accessibility.truncated,
        ),
        dynamicPanels: pageSources.flatMap(({ page, candidates }) =>
          candidates.map((candidate) => ({
            ...candidate,
            pageId: page.id,
            pageName: page.name || page.path,
          })),
        ),
        repeatedComponents: repeatedComponents.map((candidate) => {
          const firstOccurrence = candidate.occurrences[0];
          const pageNames = [...new Set(candidate.occurrences.flatMap(({ pageIndex }) =>
            pages[pageIndex] ? [pages[pageIndex].name || `Page ${pageIndex + 1}`] : [],
          ))];
          return {
            signature: candidate.signature,
            label: firstOccurrence ? `<${firstOccurrence.elementName}>` : "Repeated HTML block",
            pageNames,
            nodeCount: candidate.nodeCount,
          };
        }),
      };
      setConversionOptions({
        dynamicPanelSourceKeysByPageId: Object.fromEntries(pageSources.map(({ page, candidates }) => [
          page.id,
          candidates.map(({ sourceKey }) => sourceKey),
        ])),
        repeatedHtmlSignatures: summary.repeatedComponents.map(({ signature }) => signature),
      });
      setReviewSummary(summary);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The import could not be analyzed.");
    }
  };

  const setDynamicPanelCandidateSelected = (
    pageId: string,
    sourceKey: string,
    selected: boolean,
  ) => {
    setConversionOptions((current) => {
      const currentKeys = current.dynamicPanelSourceKeysByPageId[pageId] ?? [];
      const nextKeys = selected
        ? [...new Set([...currentKeys, sourceKey])]
        : currentKeys.filter((key) => key !== sourceKey);
      return {
        ...current,
        dynamicPanelSourceKeysByPageId: {
          ...current.dynamicPanelSourceKeysByPageId,
          [pageId]: nextKeys,
        },
      };
    });
  };

  const setAllDynamicPanelCandidates = (selected: boolean) => {
    if (!reviewSummary) return;
    const candidatesByPage = new Map<string, string[]>();
    for (const candidate of reviewSummary.dynamicPanels) {
      const sourceKeys = candidatesByPage.get(candidate.pageId) ?? [];
      sourceKeys.push(candidate.sourceKey);
      candidatesByPage.set(candidate.pageId, sourceKeys);
    }
    setConversionOptions((current) => ({
      ...current,
      dynamicPanelSourceKeysByPageId: selected
        ? Object.fromEntries(candidatesByPage)
        : {},
    }));
  };

  const setAllRepeatedComponents = (selected: boolean) => {
    if (!reviewSummary) return;
    setConversionOptions((current) => ({
      ...current,
      repeatedHtmlSignatures: selected
        ? reviewSummary.repeatedComponents.map(({ signature }) => signature)
        : [],
    }));
  };

  const setRepeatedComponentSelected = (signature: string, selected: boolean) => {
    setConversionOptions((current) => ({
      ...current,
      repeatedHtmlSignatures: selected
        ? [...new Set([...current.repeatedHtmlSignatures, signature])]
        : current.repeatedHtmlSignatures.filter((item) => item !== signature),
    }));
  };

  const handleImport = async () => {
    if (rendering) return;
    setError("");
    setRendering(true);
    try {
      const renderPages = pages.map((page) => {
        const sourceCode = {
          html: page.html,
          css: page.css,
          javascript: page.javascript,
        };
        const externalCode = getExternalCode(
          sourceCode.html,
          sourceCode.css,
          sourceCode.javascript,
        );
        const extracted = extractImportedCode(
          sourceCode.html,
          externalCode.css,
          externalCode.javascript,
        );
        const listenerAnalysis = analyzeImportedJsListeners(
          extracted.javascript,
          extracted.html,
        );
        return {
          page,
          code: { html: sourceCode.html, css: externalCode.css },
          tokens: designTokensByPage[page.id] ?? (
            page.id === activePageId ? designTokens : { colors: [], textStyles: [] }
          ),
          interactionBinding: interactionBindings[page.id] ?? null,
          javascriptListeners: listenerAnalysis.listeners.filter((listener) =>
            (convertedListenerIdsByPage[page.id] ?? []).includes(listener.id),
          ),
          sourceCode,
        };
      });
      onPagesDraftChange?.(pages);
      if (renderPages.length > 1) {
        if (!onRenderPages) {
          throw new Error("Multi-page import is not available in this workspace.");
        }
        await onRenderPages(renderPages, conversionOptions);
      } else {
        const [page] = renderPages;
        onDraftChange?.(page.sourceCode);
        await onRenderOnCanvas(
          page.code,
          page.tokens,
          page.interactionBinding,
          page.javascriptListeners,
          page.sourceCode,
          page.page.id,
          conversionOptions,
        );
      }
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The code could not be rendered on the canvas.");
    } finally {
      setRendering(false);
    }
  };

  const handleResolveExternalAssets = async () => {
    setResolvingAssets(true);
    setError("");
    setAssetWarnings([]);
    try {
      const result = await resolveExternalAssets(html, css, javascript, {
        baseUrl: assetBaseUrl,
      });
      setHtml(result.html);
      setCss(result.css);
      setJavascript(result.javascript);
      updateCurrentPage({
        ...activePage,
        html: result.html,
        css: result.css,
        javascript: result.javascript,
      });
      setAssetWarnings(result.warnings.length > 0
        ? result.warnings
        : result.resolvedCount > 0
          ? [`Resolved ${result.resolvedCount} external asset${result.resolvedCount === 1 ? "" : "s"}.`]
          : ["No external assets were found."]);
      setDesignTokens({ colors: [], textStyles: [] });
      setInspectorMode(false);
      sendInspectorMode(false);
      setSelectedDomNode(null);
      setInteractionBinding(null);
      setConvertedListenerIds(() => []);
    } catch (cause) {
      setError(cause instanceof Error
        ? cause.message
        : "External assets could not be resolved.");
    } finally {
      setResolvingAssets(false);
    }
  };

  const currentValue = activeTab === "html" ? html : activeTab === "css" ? css : javascript;
  const updateCurrentPage = (updatedPage: ImportedCodePage) => {
    const nextPages = pages.map((page) =>
      page.id === activePageId ? updatedPage : page,
    );
    setPages(nextPages);
    onDraftChange?.({
      html: updatedPage.html,
      css: updatedPage.css,
      javascript: updatedPage.javascript,
    });
    onPagesDraftChange?.(nextPages);
  };

  const selectPage = (pageId: string) => {
    const page = pages.find((candidate) => candidate.id === pageId);
    if (!page || page.id === activePageId) return;
    setActivePageId(page.id);
    setHtml(page.html);
    setCss(page.css);
    setJavascript(page.javascript);
    setActiveTab("html");
    setError("");
    setAssetWarnings([]);
    setSelectedDomNode(null);
    setInspectorMode(false);
    sendInspectorMode(false);
  };

  const addPage = () => {
    let pageNumber = pages.length + 1;
    while (pages.some((page) =>
      page.path === `page-${pageNumber}.html` || page.name === `Page ${pageNumber}`,
    )) pageNumber += 1;
    const page = createImportedPage(pageNumber);
    const nextPages = [...pages, page];
    setPages(nextPages);
    onPagesDraftChange?.(nextPages);
    setActivePageId(page.id);
    setHtml(page.html);
    setCss(page.css);
    setJavascript(page.javascript);
    setActiveTab("html");
    setDesignTokensByPage((current) => ({
      ...current,
      [page.id]: { colors: [], textStyles: [] },
    }));
    setSelectedDomNode(null);
    setInspectorMode(false);
    setError("");
    setAssetWarnings([]);
  };

  const removeActivePage = () => {
    if (pages.length <= 1) return;
    const activeIndex = pages.findIndex((page) => page.id === activePageId);
    const nextPages = pages.filter((page) => page.id !== activePageId);
    const nextPage = nextPages[Math.max(0, activeIndex - 1)];
    setPages(nextPages);
    onPagesDraftChange?.(nextPages);
    setActivePageId(nextPage.id);
    setHtml(nextPage.html);
    setCss(nextPage.css);
    setJavascript(nextPage.javascript);
    setActiveTab("html");
    setDesignTokensByPage((current) => {
      const next = { ...current };
      delete next[activePageId];
      return next;
    });
    setInteractionBindings((current) => {
      const next = { ...current };
      delete next[activePageId];
      return next;
    });
    setConvertedListenerIdsByPage((current) => {
      const next = { ...current };
      delete next[activePageId];
      return next;
    });
    setSelectedDomNode(null);
    setInspectorMode(false);
    setError("");
    setAssetWarnings([]);
  };

  const updateCurrentValue = (value: string) => {
    setAssetWarnings([]);
    setDesignTokens({ colors: [], textStyles: [] });
    setInspectorMode(false);
    sendInspectorMode(false);
    setSelectedDomNode(null);
    setInteractionBinding(null);
    setConvertedListenerIds(() => []);
    const hasEmbeddedCode = /<!doctype\b|<html(?:\s|>)|<style\b|<script\b/i.test(value);
    const nextCss = activeTab === "html" && hasEmbeddedCode && css === INITIAL_CSS ? "" : css;
    const nextJavascript = activeTab === "html" && hasEmbeddedCode && javascript === INITIAL_JS
      ? ""
      : javascript;
    const updated = {
      html: activeTab === "html" ? value : html,
      css: activeTab === "css" ? value : nextCss,
      javascript: activeTab === "js" ? value : nextJavascript,
    };
    const documentTitle = activeTab === "html" ? getDocumentTitle(value) : "";
    updateCurrentPage({
      ...activePage,
      ...updated,
      ...(documentTitle && /^Page \d+$/.test(activePage.name)
        ? { name: documentTitle }
        : {}),
    });
    if (activeTab === "html") setHtml(value);
    else if (activeTab === "css") setCss(value);
    else setJavascript(value);
    if (activeTab === "html") {
      if (nextCss !== css) setCss(nextCss);
      if (nextJavascript !== javascript) setJavascript(nextJavascript);
    }
  };

  return (
    <div
      className="import-code-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        className="import-code-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-code-title"
        onKeyDown={handleKeyDown}
      >
        <header className="import-code-header">
          <div className="import-code-title">
            <span className="import-code-icon"><Code2 size={17} /></span>
            <div>
              <span className="eyebrow">LOCAL CODE SANDBOX</span>
              <h2 id="import-code-title">Import code</h2>
            </div>
          </div>
          <div className="import-code-security"><ShieldCheck size={14} /> Isolated preview</div>
          <button className="icon-button" aria-label="Close Import Code" onClick={onClose}>
            <X size={17} />
          </button>
        </header>

        <div className="import-code-split" hidden={reviewSummary !== null}>
          <section className="import-code-editor" aria-label="Code editor">
            <div className="import-code-page-toolbar">
              <div className="import-code-page-tabs" role="tablist" aria-label="Imported pages">
                {pages.map((page, index) => (
                  <button
                    key={page.id}
                    type="button"
                    role="tab"
                    aria-selected={page.id === activePageId}
                    aria-label={`Page ${index + 1}: ${page.name}`}
                    title={page.path}
                    onClick={() => selectPage(page.id)}
                  >
                    {page.name}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="button button-secondary"
                onClick={addPage}
                disabled={rendering}
              >
                Add Page
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove page ${activePage.name}`}
                title="Remove page"
                onClick={removeActivePage}
                disabled={pages.length <= 1 || rendering}
              >
                <X size={14} />
              </button>
            </div>
            <div className="import-code-page-details">
              <label>
                Page name
                <input
                  aria-label="Imported page name"
                  value={activePage.name}
                  maxLength={120}
                  onChange={(event) => updateCurrentPage({
                    ...activePage,
                    name: event.currentTarget.value,
                  })}
                />
              </label>
              <label>
                Page path
                <input
                  aria-label="Imported page path"
                  value={activePage.path}
                  onChange={(event) => updateCurrentPage({
                    ...activePage,
                    path: event.currentTarget.value,
                  })}
                />
              </label>
            </div>
            <div className="import-code-tabs" role="tablist" aria-label="Code language">
              {(["html", "css", "js"] as const).map((tab) => (
                <button
                  key={tab}
                  id={`import-code-tab-${tab}`}
                  className={activeTab === tab ? "is-active" : ""}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab}
                  aria-controls={`import-code-panel-${tab}`}
                  onClick={() => setActiveTab(tab)}
                >
                  {tab.toUpperCase()}
                </button>
              ))}
            </div>
            <label className="import-code-editor-label" htmlFor={`import-code-input-${activeTab}`}>
              {activeTab.toUpperCase()} source
            </label>
            <div
              id={`import-code-panel-${activeTab}`}
              className="import-code-editor-panel"
              role="tabpanel"
              aria-labelledby={`import-code-tab-${activeTab}`}
            >
              <textarea
                ref={activeEditorRef}
                id={`import-code-input-${activeTab}`}
                aria-label={`${activeTab.toUpperCase()} code`}
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                value={currentValue}
                onChange={(event) => updateCurrentValue(event.currentTarget.value)}
              />
            </div>
            <p className="import-code-hint">
              Embedded styles/scripts are extracted automatically. CSS is mapped to canvas elements; JavaScript runs only in the isolated preview.
            </p>
            <section className="import-code-assets" aria-label="External asset resolver">
              <label htmlFor="import-code-asset-base">Asset base URL (optional)</label>
              <input
                id="import-code-asset-base"
                type="url"
                aria-label="Asset base URL"
                placeholder="https://example.com/page/"
                value={assetBaseUrl}
                onChange={(event) => setAssetBaseUrl(event.currentTarget.value)}
              />
              <button
                type="button"
                className="button button-secondary"
                aria-label="Resolve external assets"
                onClick={() => void handleResolveExternalAssets()}
                disabled={resolvingAssets}
              >
                {resolvingAssets ? "Resolving assets…" : "Resolve external assets"}
              </button>
              {assetWarnings.length > 0 && (
                <ul aria-label="External asset warnings" role="status" aria-live="polite">
                  {assetWarnings.map((warning, index) => <li key={`${index}:${warning}`}>{warning}</li>)}
                </ul>
              )}
            </section>
          </section>

          <section className="import-code-preview" aria-label="Live code preview">
            <div className="import-code-preview-heading">
              <span>LIVE PREVIEW</span>
              <button
                type="button"
                className={`import-code-inspector-toggle${inspectorMode ? " is-active" : ""}`}
                aria-pressed={inspectorMode}
                onClick={() => {
                  const enabled = !inspectorMode;
                  setInspectorMode(enabled);
                  sendInspectorMode(enabled);
                }}
              >
                <Crosshair size={12} /> {inspectorMode ? "Stop inspecting" : "Inspect elements"}
              </button>
            </div>
            <iframe
              key={previewDocument}
              ref={previewFrameRef}
              title="Sandboxed code preview"
              sandbox="allow-scripts"
              referrerPolicy="no-referrer"
              srcDoc={previewDocument}
              onLoad={() => sendInspectorMode(inspectorMode)}
            />
            <section className="import-code-dom-inspector" aria-label="DOM inspector">
              <div className="import-code-dom-inspector-title">
                <strong>DOM INSPECTOR</strong>
                <span>{selectedDomNode ? selectedDomNode.nodeId : "Click an element in the preview"}</span>
              </div>
              {selectedDomNode ? (
                <>
                  <p>
                    <code>&lt;{selectedDomNode.tagName}&gt;</code> {selectedDomNode.label}
                    {selectedDomNode.textContent && ` · ${selectedDomNode.textContent}`}
                  </p>
                  {interactionBinding?.nodeId === selectedDomNode.nodeId ? (
                    <p className="import-code-binding-status" role="status">
                      onClick navigates to {screens.find((screen) =>
                        screen.id === interactionBinding.targetScreenId,
                      )?.name ?? "the selected screen"}
                    </p>
                  ) : (
                    <div className="import-code-binding-controls">
                      <select
                        aria-label="Interaction destination"
                        value={targetScreenId}
                        onChange={(event) => setTargetScreenId(event.currentTarget.value)}
                      >
                        <option value="">Choose destination</option>
                        {screens.filter((screen) => screen.id !== sourceScreenId).map((screen) => (
                          <option key={screen.id} value={screen.id}>{screen.name}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={!targetScreenId || !screens.some((screen) =>
                          screen.id === targetScreenId && screen.id !== sourceScreenId,
                        )}
                        onClick={() => setInteractionBinding({
                          nodeId: selectedDomNode.nodeId,
                          targetScreenId,
                        })}
                      >
                        Bind onClick navigation
                      </button>
                    </div>
                  )}
                  {interactionBinding && interactionBinding.nodeId !== selectedDomNode.nodeId && (
                    <p className="import-code-binding-status">
                      Another element is already bound. Binding this element will replace it.
                    </p>
                  )}
                </>
              ) : (
                <p>Enable Inspect elements, then click an HTML element to bind a ProtoFlow action.</p>
              )}
              {screens.filter((screen) => screen.id !== sourceScreenId).length === 0 && (
                <p className="import-code-binding-status">Add another screen before binding navigation.</p>
              )}
            </section>
            <section className="import-code-js-suggestions" aria-label="JavaScript event suggestions">
              <div className="import-code-dom-inspector-title">
                <strong>JAVASCRIPT EVENTS</strong>
                <span>{javascriptListenerAnalysis.listeners.length} detected</span>
              </div>
              {javascriptListenerAnalysis.error ? (
                <p className="import-code-binding-status" role="status">
                  {javascriptListenerAnalysis.error}
                </p>
              ) : javascriptListenerAnalysis.listeners.length > 0 ? (
                <ul>
                  {javascriptListenerAnalysis.listeners.map((listener) => {
                    const converted = convertedListenerIds.includes(listener.id);
                    return (
                      <li key={listener.id}>
                        <div>
                          <strong>{listener.eventName} on {listener.selector}</strong>
                          <span>
                            {listener.textValue === undefined
                              ? "This handler has no supported text update to convert."
                              : `${listener.protoFlowEvent} sets text to "${listener.textValue}"`}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="button button-secondary"
                          aria-label={`Convert ${listener.eventName} listener on ${listener.selector} to ProtoFlow rule`}
                          aria-pressed={converted}
                          disabled={listener.textValue === undefined}
                          onClick={() => setConvertedListenerIds((current) =>
                            converted
                              ? current.filter((id) => id !== listener.id)
                              : [...current, listener.id],
                          )}
                        >
                          {converted ? "Rule selected" : "Convert to rule"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p>No supported addEventListener calls were found in the JavaScript.</p>
              )}
            </section>
            <div className="import-code-required-icons" aria-label="Required icons">
              <span>REQUIRED ICONS</span>
              <div>
                {iconAnalysis.requiredIcons.length
                  ? iconAnalysis.requiredIcons.map((name) => {
                    const Icon = IMPORTED_HTML_ICON_REGISTRY[name] ?? FileText;
                    return (
                      <span className="import-code-icon-chip" key={name}>
                        <Icon size={12} aria-hidden="true" />
                        {name}
                      </span>
                    );
                  })
                  : <span className="import-code-no-icons">No semantic icons detected</span>}
                {iconAnalysis.truncated && (
                  <span className="import-code-no-icons">Icon scan limited to 2,000 elements</span>
                )}
                {iconAnalysis.unavailable && (
                  <span className="import-code-no-icons">Source exceeds parser limits</span>
                )}
              </div>
            </div>
          </section>
        </div>

        {reviewSummary && (
          <section className="import-code-review" aria-label="Import review">
            <div className="import-code-review-heading">
              <span className="eyebrow">PF-T818 IMPORT REVIEW</span>
              <h3>Review before importing</h3>
              <p>
                Analyzed {reviewSummary.pageCount} {reviewSummary.pageCount === 1 ? "page" : "pages"}.
                Choose which supported structures to convert; other content remains separate.
              </p>
            </div>
            <section className="import-code-review-candidate-group" aria-label="Accessibility checks">
              <h4>Potential accessibility issues ({reviewSummary.accessibilityIssues.length})</h4>
              {reviewSummary.accessibilityIssues.length > 0 ? (
                <ul>
                  {reviewSummary.accessibilityIssues.map((issue, index) => (
                    <li key={`${issue.pageId}:${issue.rule}:${issue.target}:${index}`}>
                      <strong>{issue.pageName}</strong>
                      <small>{issue.message} <code>{issue.target}</code></small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No common accessibility issues detected by this quick check.</p>
              )}
              <p className="import-code-review-limit">
                Checks cover common missing names, image alt text, and heading skips; they are not a full accessibility audit.
                {reviewSummary.accessibilityScanTruncated &&
                  " At least one page exceeded the 2,000-element scan or 100-finding display limit; some results may be omitted."}
              </p>
            </section>
            <section className="import-code-review-candidate-group" aria-label="Dynamic Panel candidates">
              <div className="import-code-review-candidate-heading">
                <h4>Tabs and accordions ({reviewSummary.dynamicPanels.length})</h4>
                <div>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setAllDynamicPanelCandidates(true)}
                    disabled={reviewSummary.dynamicPanels.length === 0 || rendering}
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setAllDynamicPanelCandidates(false)}
                    disabled={reviewSummary.dynamicPanels.length === 0 || rendering}
                  >
                    Clear
                  </button>
                </div>
              </div>
              {reviewSummary.dynamicPanels.length > 0 ? (
                <ul>
                  {reviewSummary.dynamicPanels.map((candidate) => (
                    <li key={`${candidate.pageId}:${candidate.sourceKey}`}>
                      <label>
                        <input
                          type="checkbox"
                          aria-label={`Convert ${candidate.type === "tabs" ? "tab set" : "accordion"} "${candidate.label}" on ${candidate.pageName}`}
                          checked={(conversionOptions.dynamicPanelSourceKeysByPageId[candidate.pageId] ?? [])
                            .includes(candidate.sourceKey)}
                          disabled={rendering}
                          onChange={(event) => setDynamicPanelCandidateSelected(
                            candidate.pageId,
                            candidate.sourceKey,
                            event.currentTarget.checked,
                          )}
                        />
                        <span>
                          <strong>{candidate.type === "tabs" ? "Tab set" : "Accordion"}: {candidate.label}</strong>
                          <small>{candidate.pageName}</small>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No supported tab or accordion patterns were detected.</p>
              )}
            </section>
            <section className="import-code-review-candidate-group" aria-label="Repeated component candidates">
              <div className="import-code-review-candidate-heading">
                <h4>Repeated HTML blocks ({reviewSummary.repeatedComponents.length})</h4>
                <div>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setAllRepeatedComponents(true)}
                    disabled={reviewSummary.repeatedComponents.length === 0 || rendering}
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setAllRepeatedComponents(false)}
                    disabled={reviewSummary.repeatedComponents.length === 0 || rendering}
                  >
                    Clear
                  </button>
                </div>
              </div>
              {reviewSummary.repeatedComponents.length > 0 ? (
                <ul>
                  {reviewSummary.repeatedComponents.map((candidate) => (
                    <li key={candidate.signature}>
                      <label>
                        <input
                          type="checkbox"
                          aria-label={`Create Symbol from ${candidate.label} on ${candidate.pageNames.join(", ")}`}
                          value={candidate.signature}
                          checked={conversionOptions.repeatedHtmlSignatures.includes(candidate.signature)}
                          disabled={rendering}
                          onChange={(event) => setRepeatedComponentSelected(
                            candidate.signature,
                            event.currentTarget.checked,
                          )}
                        />
                        <span>
                          <strong>{candidate.label}</strong>
                          <small>{candidate.pageNames.join(", ")} · {candidate.nodeCount} HTML elements</small>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No repeated blocks with matching markup and computed styles were found on multiple pages.</p>
              )}
            </section>
            <p className="import-code-review-note">
              Nested repeated blocks can overlap. If a larger selected block is converted, an overlapping nested candidate may stay separate.
            </p>
            <p className="import-code-review-limit">
              Custom JavaScript behavior, backend logic, and unsupported CSS/layout are not converted by this review.
            </p>
          </section>
        )}

        <footer className="import-code-footer">
          {error && <p className="import-code-error" role="alert">{error}</p>}
          {unsupportedMediaQueries.length > 0 && (
            <section
              className="import-code-warning"
              aria-label="Responsive import warnings"
              role="status"
              aria-live="polite"
            >
              <strong>Some complex media queries cannot be mapped to ProtoFlow breakpoints.</strong>
              <ul>
                {unsupportedMediaQueries.map((warning, index) => (
                  <li key={`${index}:${warning}`}>{warning}</li>
                ))}
              </ul>
            </section>
          )}
          {!reviewSummary ? (
            <>
              <p>Scripts cannot access ProtoFlow or make network requests from this preview.</p>
              <div>
                <button className="button button-secondary" onClick={onClose}>Cancel</button>
                <button className="button button-primary" onClick={handleReview} disabled={rendering}>
                  Review import
                </button>
              </div>
            </>
          ) : (
            <>
              <p>Review the detected conversions before updating the canvas.</p>
              <div>
                <button
                  className="button button-secondary"
                  onClick={() => setReviewSummary(null)}
                  disabled={rendering}
                >
                  Back to code
                </button>
                <button className="button button-primary" onClick={() => void handleImport()} disabled={rendering} aria-busy={rendering}>
                  {rendering ? "Importing…" : "Import selected"}
                </button>
              </div>
            </>
          )}
        </footer>
      </section>
    </div>
  );
}
