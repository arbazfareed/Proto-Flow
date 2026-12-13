// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  findImportedPageNavigationLinks,
  validateImportedPagePaths,
} from "./importedPageLinks";

const pages = [
  {
    id: "home",
    name: "Home",
    path: "index.html",
    html: `<main><a href="about.html#team">About</a><a href="#section">Section</a>
      <a href="https://example.com/">External</a></main>`,
  },
  {
    id: "about",
    name: "About",
    path: "about.html",
    html: `<main><a href="/">Home</a></main>`,
  },
];

describe("imported page links", () => {
  it("maps relative and root links to imported pages and ignores external or same-page anchors", () => {
    expect(findImportedPageNavigationLinks(pages)).toEqual([
      { sourcePageId: "home", nodeId: "node-2", targetPageId: "about" },
      { sourcePageId: "about", nodeId: "node-2", targetPageId: "home" },
    ]);
  });

  it("normalizes extensionless links and index.htm directory paths", () => {
    expect(findImportedPageNavigationLinks([
      {
        id: "home",
        name: "Home",
        path: "site/index.htm",
        html: '<a href="./about">About</a>',
      },
      {
        id: "about",
        name: "About",
        path: "site/about/index.htm",
        html: '<a href="../">Home</a>',
      },
    ])).toEqual([
      { sourcePageId: "home", nodeId: "node-1", targetPageId: "about" },
      { sourcePageId: "about", nodeId: "node-1", targetPageId: "home" },
    ]);
  });

  it("rejects duplicate or non-local page paths", () => {
    expect(() => validateImportedPagePaths([
      ...pages,
      { id: "duplicate", name: "Duplicate", path: "/ABOUT.HTML", html: "<p>Third</p>" },
    ])).toThrow('Page path "/ABOUT.HTML" is used more than once.');
    expect(() => validateImportedPagePaths([
      { id: "external", name: "External", path: "https://example.com/page.html", html: "<p>Page</p>" },
    ])).toThrow("not a valid local page path");
  });

  it("does not guess when a link matches ambiguous path aliases", () => {
    expect(findImportedPageNavigationLinks([
      { id: "home", name: "Home", path: "index.html", html: '<a href="about">About</a>' },
      { id: "about-html", name: "About HTML", path: "about.html", html: "<p>A</p>" },
      { id: "about-dir", name: "About directory", path: "about/", html: "<p>B</p>" },
    ])).toEqual([]);
  });
});
