// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  findRepeatedHtmlSubtrees,
  importHtmlToWidgets,
  parseHtmlToAst,
} from "./htmlImport";
import { createInteractionRule } from "./interactions";
import type { Screen, Widget } from "./schema";
import { extractRepeatedHtmlSymbols } from "./repeatedHtmlSymbols";

function createImportedScreen(
  html: string,
  index: number,
  destination: string,
): Screen {
  const codeId = crypto.randomUUID();
  const widgets: Widget[] = importHtmlToWidgets(html, "", 1440).map((widget) => ({
    ...widget,
    props: {
      ...widget.props,
      importedCodeId: codeId,
      importedPageId: `page-${index}`,
      importedPagePath: `page-${index}.html`,
    },
  }));
  const linkNodeId = parseHtmlToAst(html, "").links[0]?.nodeId;
  const linkWidget = widgets.find((widget) => widget.props.importedNodeId === linkNodeId);
  const interactionRules = linkWidget
    ? [createNavigationRule(linkWidget, codeId, destination)]
    : [];
  return {
    id: crypto.randomUUID(),
    name: `Page ${index}`,
    inputMode: "both",
    widgets,
    interactionRules,
  };
}

function createNavigationRule(widget: Widget, codeId: string, destination: string) {
  const rule = createInteractionRule(widget);
  rule.importedCodeId = codeId;
  rule.actions[0] = { type: "navigate", target: destination };
  return rule;
}

describe("repeated imported HTML symbols", () => {
  const pages = [
    {
      html: '<header class="shared-header"><a href="about.html">About</a></header><main><h1>Home</h1></main>',
      css: "",
    },
    {
      html: '<header class="shared-header"><a href="about.html">About</a></header><main><h1>About</h1></main>',
      css: "",
    },
  ];

  it("extracts identical page components and preserves their page-specific interactions", () => {
    const screens = pages.map((page, index) =>
      createImportedScreen(page.html, index + 1, `screen-${index + 1}`),
    );

    const result = extractRepeatedHtmlSymbols(screens, pages, []);

    expect(result.extractedComponentCount).toBe(1);
    expect(result.symbols).toHaveLength(1);
    const instances = result.screens.map((screen) =>
      screen.widgets.filter((widget) => widget.type === "symbol-instance"),
    );
    expect(instances.map((items) => items[0]?.symbolId))
      .toEqual([result.symbols[0].id, result.symbols[0].id]);
    expect(instances.every((items) => items.length === 1)).toBe(true);

    const linkMaster = result.symbols[0].widgets.find(
      (widget) => widget.props.importedTagName === "a",
    );
    expect(linkMaster).toBeDefined();
    expect(result.screens.map((screen) => screen.interactionRules[0].widgetId))
      .toEqual([linkMaster?.id, linkMaster?.id]);
    expect(result.screens.map((screen) => screen.interactionRules[0].actions[0].target))
      .toEqual(["screen-1", "screen-2"]);
  });

  it("leaves a block unextracted when its attributes differ between pages", () => {
    const differentPages = [
      pages[0],
      {
        ...pages[1],
        html: pages[1].html
          .replace('class="shared-header"', 'class="other-header"')
          .replace('href="about.html"', 'href="home.html"'),
      },
    ];
    const screens = differentPages.map((page, index) =>
      createImportedScreen(page.html, index + 1, `screen-${index + 1}`),
    );

    const result = extractRepeatedHtmlSymbols(screens, differentPages, []);

    expect(result.extractedComponentCount).toBe(0);
    expect(result.symbols).toHaveLength(0);
    expect(result.screens.every((screen) =>
      screen.widgets.every((widget) => widget.type !== "symbol-instance"),
    )).toBe(true);
  });

  it("extracts only repeated blocks whose signatures were selected", () => {
    const candidates = findRepeatedHtmlSubtrees(pages);
    const largestCandidate = candidates.reduce((largest, candidate) =>
      candidate.nodeCount > largest.nodeCount ? candidate : largest,
    );
    const screens = pages.map((page, index) =>
      createImportedScreen(page.html, index + 1, `screen-${index + 1}`),
    );

    const result = extractRepeatedHtmlSymbols(screens, pages, [], {
      selectedSignatures: new Set([largestCandidate.signature]),
    });

    expect(result.extractedComponentCount).toBe(1);
    expect(result.symbols).toHaveLength(1);
    expect(result.symbols[0].widgets[0].props.importedHtmlSignature)
      .toBe(largestCandidate.signature);
  });

  it("reuses the same shared Symbol when imported pages are rendered again", () => {
    const screens = pages.map((page, index) =>
      createImportedScreen(page.html, index + 1, `screen-${index + 1}`),
    );
    const firstImport = extractRepeatedHtmlSymbols(screens, pages, []);
    const secondImport = extractRepeatedHtmlSymbols(screens, pages, firstImport.symbols);

    expect(secondImport.extractedComponentCount).toBe(1);
    expect(secondImport.symbols).toHaveLength(1);
    expect(secondImport.symbols[0].id).toBe(firstImport.symbols[0].id);
    expect(secondImport.screens.flatMap((screen) =>
      screen.widgets
        .filter((widget) => widget.type === "symbol-instance")
        .map((widget) => widget.symbolId),
    )).toEqual([firstImport.symbols[0].id, firstImport.symbols[0].id]);
  });
});
