import { parseHtmlToAst } from "./htmlImport";

const IMPORT_ORIGIN = "https://protoflow-import.invalid";

export interface ImportedPageSource {
  id: string;
  name: string;
  path: string;
  html: string;
}

export interface ImportedPageNavigationLink {
  sourcePageId: string;
  nodeId: string;
  targetPageId: string;
}

function localPath(value: string): string | null {
  const path = value.trim();
  if (!path || path.includes("#") || path.includes("?")) return null;
  try {
    const url = new URL(path, `${IMPORT_ORIGIN}/`);
    return url.origin === IMPORT_ORIGIN ? url.pathname : null;
  } catch {
    return null;
  }
}

function pathAliases(path: string): string[] {
  const normalized = path.toLowerCase();
  const aliases = new Set([normalized]);
  if (/\/index\.html?$/.test(normalized)) {
    const directory = normalized.slice(0, normalized.lastIndexOf("/") + 1) || "/";
    aliases.add(directory);
    aliases.add(directory.slice(0, -1) || "/");
    aliases.add(`${directory}index.html`);
    aliases.add(`${directory}index.htm`);
  } else if (normalized.endsWith(".html") || normalized.endsWith(".htm")) {
    const extension = normalized.endsWith(".html") ? ".html" : ".htm";
    const stem = normalized.slice(0, -extension.length);
    aliases.add(stem);
    aliases.add(`${stem}${extension === ".html" ? ".htm" : ".html"}`);
  } else if (normalized.endsWith("/")) {
    const directory = normalized || "/";
    aliases.add(`${directory}index.html`);
    aliases.add(`${directory}index.htm`);
    aliases.add(directory.slice(0, -1) || "/");
  } else {
    aliases.add(`${normalized}.html`);
    aliases.add(`${normalized}.htm`);
    aliases.add(`${normalized}/`);
  }
  return [...aliases];
}

export function validateImportedPagePaths(pages: readonly ImportedPageSource[]): void {
  const paths = new Set<string>();
  for (const page of pages) {
    const path = localPath(page.path);
    if (!path) {
      throw new Error(`"${page.path}" is not a valid local page path.`);
    }
    if (paths.has(path.toLowerCase())) {
      throw new Error(`Page path "${page.path}" is used more than once.`);
    }
    paths.add(path.toLowerCase());
  }
}

export function findImportedPageNavigationLinks(
  pages: readonly ImportedPageSource[],
): ImportedPageNavigationLink[] {
  validateImportedPagePaths(pages);
  const pageIdsByAlias = new Map<string, Set<string>>();

  for (const page of pages) {
    const path = localPath(page.path);
    if (!path) continue;
    for (const alias of pathAliases(path)) {
      const pageIds = pageIdsByAlias.get(alias) ?? new Set<string>();
      pageIds.add(page.id);
      pageIdsByAlias.set(alias, pageIds);
    }
  }

  const links: ImportedPageNavigationLink[] = [];
  for (const page of pages) {
    const basePath = localPath(page.path);
    if (!basePath) continue;
    const base = new URL(basePath, `${IMPORT_ORIGIN}/`);
    for (const { nodeId, href } of parseHtmlToAst(page.html, "").links) {
      if (href.startsWith("#")) continue;
      let destination: URL;
      try {
        destination = new URL(href, base);
      } catch {
        continue;
      }
      if (destination.origin !== IMPORT_ORIGIN) continue;
      const candidates = new Set<string>();
      for (const alias of pathAliases(destination.pathname)) {
        for (const pageId of pageIdsByAlias.get(alias) ?? []) candidates.add(pageId);
      }
      if (candidates.size !== 1) continue;
      const [targetPageId] = candidates;
      if (targetPageId !== page.id) {
        links.push({ sourcePageId: page.id, nodeId, targetPageId });
      }
    }
  }
  return links;
}
