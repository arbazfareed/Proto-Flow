// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findRequiredIcons, importHtmlToWidgets, parseHtmlToAst } from "./htmlImport";
import { extractImportedCode } from "./importedCode";
import {
  createDefaultBreakpoints,
  expandBreakpointsForWidgets,
  resolveWidgetsForBreakpoint,
} from "./responsive";

describe("importHtmlToWidgets", () => {
  beforeEach(() => {
    let id = 0;
    vi.stubGlobal("crypto", {
      randomUUID: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("places widgets at the boxes the browser measured and never prints container tag names", () => {
    const html = '<header class="nav"><div class="logo">Brightly</div><nav class="links"><a href="#">About</a></nav></header>';
    const measured = new Map([
      [1440, new Map([
        ["body.0", { x: 0, y: 0, width: 1440, height: 66 }],
        ["body.0.0", { x: 40, y: 20, width: 83, height: 25, lineHeight: 25 }],
        ["body.0.0.text", { x: 40, y: 20, width: 83, height: 25, lineHeight: 25 }],
        ["body.0.1", { x: 1356, y: 22, width: 44, height: 18 }],
        ["body.0.1.0", { x: 1356, y: 22, width: 44, height: 18, lineHeight: 18 }],
      ])],
      [390, new Map([
        ["body.0", { x: 0, y: 0, width: 390, height: 58 }],
        ["body.0.0", { x: 20, y: 16, width: 83, height: 25, lineHeight: 25 }],
        ["body.0.1", { x: 0, y: 0, width: 0, height: 0 }],
        ["body.0.1.0", { x: 0, y: 0, width: 0, height: 0 }],
      ])],
    ]);
    const breakpoints = [{ id: "mobile", width: 390 }];
    const widgets = importHtmlToWidgets(html, ".logo { font-size: 22px; }", 1440, 0, breakpoints, measured);
    const header = widgets.find((widget) => widget.name === "nav");
    const logo = widgets.find((widget) => widget.props.text === "Brightly");
    const links = widgets.find((widget) => widget.name === "links");
    expect(header).toMatchObject({ x: 0, y: 0, width: 1440, height: 66 });
    expect(header?.props.label).toBe("");
    expect(logo).toMatchObject({ x: 40, y: 20, height: 25 });
    expect(logo?.width).toBeGreaterThanOrEqual(83);
    expect(logo?.props.lineHeight).toBeCloseTo(25 / 22, 2);
    expect(links).toMatchObject({ x: 1356, y: 22 });
    const logoBox = widgets.find((widget) => widget.name === "logo");
    expect({ x: logoBox?.overrides?.mobile?.x, y: logoBox?.overrides?.mobile?.y }).toEqual({ x: 20, y: 16 });
    expect(links?.overrides?.mobile?.visible).toBe(false);
    expect(widgets.find((widget) => widget.name === "logo")?.props.label).toBe("");
  });

  it("extracts and imports documents when the parsed body is unavailable", () => {
    const parse = DOMParser.prototype.parseFromString;
    vi.spyOn(DOMParser.prototype, "parseFromString").mockImplementation((source, type) => {
      const parsed = parse.call(new DOMParser(), source, type);
      Object.defineProperty(parsed, "body", { configurable: true, value: null });
      return parsed;
    });

    const html = `<!doctype html><html><head><style>.hero { color: #123456; }</style></head>
      <body><main class="hero"><h1>Imported heading</h1><video></video></main>
      <script>document.body.dataset.ready = "yes";</script></body></html>`;
    const extracted = extractImportedCode(html);

    expect(extracted.html).toContain("Imported heading");
    expect(extracted.css).toContain(".hero { color: #123456; }");
    expect(extracted.javascript).toContain('document.body.dataset.ready = "yes"');
    expect(findRequiredIcons(html).requiredIcons).toContain("Video");

    const widgets = importHtmlToWidgets(html, "", 800);
    expect(widgets.some(({ props }) => props.text === "Imported heading")).toBe(true);
  });

  it("maps supported HTML text and controls into editable canvas widgets", () => {
    const widgets = importHtmlToWidgets(
      `<main><h1>Dashboard</h1><p>Revenue overview</p><button>Open report</button><input placeholder="Search reports"></main>`,
      `h1 { color: #123456; font-size: 32px; } button { color: red; background-color: rgb(40, 50, 60); border-radius: 6px; }`,
      1200,
      4,
    );

    expect(widgets).toHaveLength(5);
    expect(widgets.map(({ type }) => type)).toEqual([
      "rectangle", "heading", "paragraph", "button", "input",
    ]);
    expect(widgets.map(({ zIndex }) => zIndex)).toEqual([4, 5, 6, 7, 8]);
    expect(widgets[1]).toMatchObject({
      name: "h1",
      props: { text: "Dashboard", fontSize: 32 },
      style: { fill: "#123456" },
    });
    expect(widgets[3]).toMatchObject({
      props: { label: "Open report", textColor: "#ff0000" },
      style: { fill: "#28323c", cornerRadius: 6 },
    });
    expect(widgets[4].props).toMatchObject({ placeholder: "Search reports" });
    expect(widgets.slice(1).every(({ groupId }) => groupId === widgets[0].id)).toBe(true);
  });

  it("imports forms as preview-only groups with accessible, editable controls", () => {
    const widgets = importHtmlToWidgets(`
      <form id="signup" aria-label="Signup" action="https://example.test/submit" method="post">
        <label for="email">Email</label>
        <input id="email" name="email" type="email" required placeholder="you@example.test">
        <label for="message">Message</label>
        <textarea id="message" name="message" required>Initial message</textarea>
        <label for="role">Role</label>
        <select id="role" name="role" required>
          <option value="designer">Designer</option>
          <option>Engineer</option>
        </select>
        <span id="preference-label">Product</span>
        <span id="preference-description">updates</span>
        <input id="preferences" name="preferences" type="checkbox"
          aria-labelledby="preference-label preference-description" aria-label="Ignored fallback">
        <button type="submit">Send</button>
      </form>
    `, "", 1200);
    const form = widgets.find(({ type }) => type === "form");
    const email = widgets.find(({ type, props }) => type === "input" && props.name === "email");
    const preferences = widgets.find(({ type, props }) => type === "input" && props.name === "preferences");
    const message = widgets.find(({ type, props }) => type === "textarea" && props.name === "message");
    const role = widgets.find(({ type, props }) => type === "select" && props.name === "role");
    const submit = widgets.find(({ type, props }) => type === "button" && props.submitButton === true);

    expect(form?.props).toMatchObject({ label: "Signup", previewOnly: true });
    expect(form?.props).not.toHaveProperty("action");
    expect(form?.props).not.toHaveProperty("method");
    expect(email?.props).toMatchObject({
      label: "Email",
      type: "email",
      required: true,
      placeholder: "you@example.test",
    });
    expect(message?.props).toMatchObject({
      label: "Message",
      value: "Initial message",
      required: true,
    });
    expect(role?.props).toMatchObject({
      label: "Role",
      value: "designer",
      required: true,
      options: [
        { label: "Designer", value: "designer" },
        { label: "Engineer", value: "Engineer" },
      ],
    });
    expect(preferences?.props).toMatchObject({ label: "Product updates", type: "checkbox" });
    expect(submit).toMatchObject({ type: "button", props: { label: "Send", submitButton: true } });
    expect([email, message, role, preferences, submit]
      .every((widget) => widget?.groupId === form?.id)).toBe(true);
  });

  it("preserves imported font stacks and appends a system fallback when needed", () => {
    const [externalFont] = importHtmlToWidgets(
      "<h1 class='custom'>Custom font</h1>",
      ".custom { font-family: 'Brand Display'; }",
      1200,
    );
    const [fontStack] = importHtmlToWidgets(
      "<h1 class='custom'>Custom font</h1>",
      ".custom { font-family: 'Brand Display', Georgia; }",
      1200,
    );

    expect(externalFont.props.fontFamily).toBe("Brand Display, Arial, sans-serif");
    expect(fontStack.props.fontFamily).toBe("Brand Display, Georgia");
  });

  it("preserves nested positions and applies container-only layout styles", () => {
    const widgets = importHtmlToWidgets(
      `<main style="width: 400px; padding: 12px; background-color: #f0f0f0"><section style="padding-left: 8px; padding-top: 6px"><h1>Title</h1><p>Body</p></section></main>`,
      "",
      1200,
    );
    const [main, section, heading, paragraph] = widgets;

    expect(widgets).toHaveLength(4);
    expect(main).toMatchObject({ x: 24, y: 24, width: 400, style: { fill: "#f0f0f0" } });
    expect(section.groupId).toBe(main.id);
    expect(heading.groupId).toBe(section.id);
    expect(paragraph.groupId).toBe(section.id);
    expect(heading.x).toBeGreaterThan(section.x);
    expect(heading.y).toBeGreaterThan(section.y);
    expect(section.style.fill).toBeNull();
    expect(heading.y).toBeLessThan(paragraph.y);
  });

  describe("B52: flex rows and default text colour", () => {
    const navHtml = (navCss: string, extra = "") => `<!doctype html><html><head><style>
      body { margin: 0; font-family: Arial, sans-serif; }
      nav { display: flex; padding: 12px 20px; ${navCss} }
      nav a { color: #222222; }
      ${extra}
    </style></head><body><nav><a href="#">Home</a><a href="#">Pricing</a><a href="#">Contact us</a></nav></body></html>`;
    const importLinks = (navCss: string, extra = "") =>
      importHtmlToWidgets(navHtml(navCss, extra), "", 1200).filter(({ type }) => type === "link");

    it("sizes a left-aligned navbar's links to their text, with the 16 px gap between them", () => {
      const links = importLinks("gap: 16px;");
      expect(links).toHaveLength(3);
      // Not three equal stretched boxes: each is as wide as its text, so longer text is wider.
      expect(links[0].width).toBeLessThan(links[1].width);
      expect(links[1].width).toBeLessThan(links[2].width);
      expect(links[2].width).toBeLessThan(150);
      // Packed to the left, with the gap from the page's CSS.
      expect(links[1].x - (links[0].x + links[0].width)).toBeCloseTo(16, 0);
      expect(links[2].x - (links[1].x + links[1].width)).toBeCloseTo(16, 0);
    });

    it("packs the row by justify-content", () => {
      const start = importLinks("gap: 16px;");
      const center = importLinks("gap: 16px; justify-content: center;");
      const end = importLinks("gap: 16px; justify-content: flex-end;");
      const between = importLinks("justify-content: space-between;");
      const rightEdge = (links: typeof start) => links[2].x + links[2].width;

      const centreShift = center[0].x - start[0].x;
      expect(centreShift).toBeGreaterThan(100);
      expect(end[0].x - start[0].x).toBeCloseTo(centreShift * 2, 0);
      // Space-between puts the first at the start and the last at the end.
      expect(between[0].x).toBeCloseTo(start[0].x, 0);
      expect(rightEdge(between)).toBeCloseTo(rightEdge(end), 0);
      expect(between[1].x).toBeGreaterThan(start[1].x);
    });

    it("lets a flex: 1 item fill the free space while the others keep their text width", () => {
      const links = importLinks("gap: 16px;", "nav a:nth-child(2) { flex: 1; }");
      expect(links[0].width).toBeLessThan(60);
      expect(links[1].width).toBeGreaterThan(800);
      expect(links[2].width).toBeLessThan(150);
      expect(links[2].x + links[2].width).toBeGreaterThan(1100);
    });

    it("draws headings and paragraphs black when the page sets no colour, as a browser does", () => {
      const html = "<!doctype html><html><body><h1>Welcome</h1><p>Some text</p></body></html>";
      const widgets = importHtmlToWidgets(html, "", 1200);
      expect(widgets.find(({ type }) => type === "heading")?.style.fill).toBe("#000000");
      expect(widgets.find(({ type }) => type === "paragraph")?.style.fill).toBe("#000000");
      const grey = importHtmlToWidgets("<!doctype html><html><body><h1 style=\"color:#336699\">Hi</h1></body></html>", "", 1200);
      expect(grey.find(({ type }) => type === "heading")?.style.fill).toBe("#336699");
    });
  });

  it("extracts embedded document styles and applies shorthands, grid layout, and media rules", () => {
    const html = `<!doctype html><html><head><style>
      * { box-sizing: border-box; font-family: Arial, sans-serif; }
      .hero { display: flex; padding: 20px 10%; background: linear-gradient(90deg, #e4f8ee 45%, #fff); }
      .cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
      .card { padding: 16px; border: 1px solid #dddddd; border-radius: 12px; box-shadow: 0 4px 15px #ddd; }
      .card img { width: 100%; height: 100px; }
      .mobile-only { display: none; }
      @media (max-width: 600px) {
        .cards { grid-template-columns: 1fr; }
        .mobile-only { display: block; }
      }
    </style></head><body>
      <main class="hero"><div><h1>Welcome</h1></div><img src="https://images.example.test/hero.png"></main>
      <section class="cards"><article class="card"><img src="https://images.example.test/one.png"><h2>One</h2></article><article class="card"><img src="https://images.example.test/two.png"><h2>Two</h2></article><article class="card"><img src="https://images.example.test/three.png"><h2>Three</h2></article></section>
      <div class="mobile-only">Mobile only</div>
      <script>document.body.dataset.ready = "true";</script>
    </body></html>`;
    const widgets = importHtmlToWidgets(html, "", 1200, 0, [
      { id: "desktop", width: 1200 },
      { id: "mobile", width: 390 },
    ]);
    const hero = widgets.find(({ name }) => name === "hero");
    const heroHeading = widgets.find(({ name }) => name === "h1");
    const heroImage = widgets.find(({ name }) => name === "img");
    const cards = widgets.filter(({ name }) => name === "card");

    expect(hero?.style.fill).toBe("#e4f8ee");
    expect(heroHeading?.props.fontFamily).toBe("Arial, sans-serif");
    expect(heroImage?.props.src).toBe("https://images.example.test/hero.png");
    expect(cards).toHaveLength(3);
    expect(cards[0].x).toBeLessThan(cards[1].x);
    expect(cards[1].x).toBeLessThan(cards[2].x);
    const mobileCardLayouts = cards.map(({ x, y, overrides }) => ({
      x: overrides?.mobile?.x ?? x,
      y: overrides?.mobile?.y ?? y,
    }));
    expect(mobileCardLayouts[0].x).toBe(mobileCardLayouts[1].x);
    expect(mobileCardLayouts[1].x).toBe(mobileCardLayouts[2].x);
    expect(mobileCardLayouts[0].y).toBeLessThan(mobileCardLayouts[1].y);
    expect(mobileCardLayouts[1].y).toBeLessThan(mobileCardLayouts[2].y);
    const mobileOnly = widgets.find(({ name }) => name === "mobile-only");
    const mobileOnlyText = widgets.find(({ name }) => name === "p");
    expect(mobileOnly).toMatchObject({
      visible: false,
      overrides: { mobile: { visible: true }, desktop: { visible: false } },
    });
    expect(mobileOnlyText?.groupId).toBe(mobileOnly?.id);
    const resolvedMobile = resolveWidgetsForBreakpoint(
      widgets,
      createDefaultBreakpoints(1200)[0],
      1200,
    );
    const resolvedMobileCards = cards.map(({ id }) =>
      resolvedMobile.find((widget) => widget.id === id)!,
    );
    expect(resolvedMobileCards[0].x).toBe(resolvedMobileCards[1].x);
    expect(resolvedMobileCards[1].x).toBe(resolvedMobileCards[2].x);
    expect(resolvedMobileCards[0].y).toBeLessThan(resolvedMobileCards[1].y);
    expect(resolvedMobileCards[1].y).toBeLessThan(resolvedMobileCards[2].y);
    expect(resolvedMobile.find(({ id }) => id === mobileOnly?.id)?.visible).toBe(true);
    expect(cards[0].style).toMatchObject({
      stroke: "#dddddd",
      strokeWidth: 1,
      cornerRadius: 12,
    });

    expect(cards[0].style.shadow).toMatchObject({ offsetY: 4, blur: 15 });

    const mobileWidgets = importHtmlToWidgets(html, "", 390);
    const mobileCards = mobileWidgets.filter(({ name }) => name === "card");
    expect(mobileCards[0].x).toBe(mobileCards[1].x);
    expect(mobileCards[0].y).toBeLessThan(mobileCards[1].y);
  });

  it("measures unitless CSS line heights and honors container minimum heights", () => {
    const [container, heading, paragraph] = importHtmlToWidgets(
      `<main class="hero"><h1>Responsive title</h1><p>Body copy</p></main>`,
      `.hero { min-height: 570px; padding: 20px; }
       h1 { font-size: 40px; line-height: 1.2; }
       p { font-size: 16px; line-height: 1.6; }`,
      1200,
    );

    expect(container.height).toBeGreaterThanOrEqual(570);
    expect(heading.height).toBeGreaterThanOrEqual(48);
    expect(paragraph.height).toBeGreaterThanOrEqual(25);
    expect(paragraph.props.lineHeight).toBe(1.6);
  });

  it("keeps long responsive pages in document flow instead of compressing them into one viewport", () => {
    const html = `<main class="page">
      ${Array.from({ length: 8 }, (_, index) =>
        `<section class="section"><h2 id="section-${index + 1}">Section ${index + 1}</h2><p>Content for section ${index + 1}</p></section>`,
      ).join("")}
    </main>`;
    const breakpoints = createDefaultBreakpoints(1440, 900);
    const widgets = importHtmlToWidgets(
      html,
      `.section { min-height: 220px; padding: 24px; }
       @media (max-width: 767px) { .section { min-height: 180px; } }`,
      1440,
      0,
      breakpoints,
    );
    const expandedBreakpoints = expandBreakpointsForWidgets(breakpoints, widgets);
    const desktop = expandedBreakpoints.find(({ id }) => id === "desktop")!;
    const mobile = expandedBreakpoints.find(({ id }) => id === "mobile")!;
    const desktopWidgets = resolveWidgetsForBreakpoint(widgets, desktop, 1440);
    const mobileWidgets = resolveWidgetsForBreakpoint(widgets, mobile, 1440);

    expect(desktop.height).toBeGreaterThan(900);
    expect(mobile.height).toBeGreaterThan(844);
    const headings = desktopWidgets.filter(({ name }) => name?.startsWith("section-"));
    expect(headings).toHaveLength(8);
    expect(headings[7].y).toBeGreaterThan(900);
    expect(headings.every((heading, index) =>
      index === 0 || heading.y > headings[index - 1].y,
    )).toBe(true);

    const mobileHeadings = mobileWidgets.filter(({ name }) => name?.startsWith("section-"));
    expect(mobileHeadings).toHaveLength(8);
    expect(mobileHeadings.every((heading, index) =>
      index === 0 || heading.y > mobileHeadings[index - 1].y,
    )).toBe(true);
  });

  it("maps supported media queries to ProtoFlow breakpoints and ignores complex conditions", () => {
    const html = '<main><h1 class="responsive-title">Responsive title</h1></main>';
    const css = `
      .responsive-title { font-size: 32px; }
      @media screen and (max-width: 767px) {
        .responsive-title { font-size: 18px; }
      }
      @media (width >= 768px) and (width <= 1023px) {
        .responsive-title { font-size: 26px; }
      }
      @media (min-width: 48rem) and (max-width: 64rem) {
        .responsive-title { line-height: 1.5; }
      }
      @media (orientation: landscape) {
        .responsive-title { font-size: 72px; }
      }
    `;
    const breakpoints = [
      { id: "mobile", width: 390 },
      { id: "tablet", width: 768 },
      { id: "desktop", width: 1440 },
    ];
    const ast = parseHtmlToAst(html, css, breakpoints);

    expect(ast.mediaBreakpoints).toMatchObject([
      {
        query: "screen and (max-width: 767px)",
        maxWidth: 767,
        breakpointIds: ["mobile"],
        supported: true,
      },
      {
        query: "(width >= 768px) and (width <= 1023px)",
        minWidth: 768,
        maxWidth: 1023,
        breakpointIds: ["tablet"],
        supported: true,
      },
      {
        query: "(min-width: 48rem) and (max-width: 64rem)",
        minWidth: 768,
        maxWidth: 1024,
        breakpointIds: ["tablet"],
        supported: true,
      },
      {
        query: "(orientation: landscape)",
        breakpointIds: [],
        supported: false,
      },
    ]);

    const title = importHtmlToWidgets(html, css, 1440, 0, breakpoints)
      .find((widget) => widget.name === "responsive-title");
    if (!title) throw new Error("The responsive heading was not imported.");
    expect(title.props.fontSize).toBe(32);
    expect(title.overrides?.mobile?.props?.fontSize).toBe(18);
    expect(title.overrides?.tablet?.props?.fontSize).toBe(26);
    expect(title.overrides?.desktop).toBeUndefined();
  });

  it("maps responsive rules to the provided project breakpoint identifiers", () => {
    const html = '<p class="responsive-copy">Responsive text</p>';
    const css = `
      .responsive-copy { font-size: 24px; }
      @media (max-width: 700px) { .responsive-copy { font-size: 12px; } }
      @media (min-width: 1000px) { .responsive-copy { font-size: 20px; } }
    `;
    const breakpoints = [
      { id: "phone-compact", width: 360 },
      { id: "project-wide", width: 1280 },
    ];

    const ast = parseHtmlToAst(html, css, breakpoints);
    const responsiveText = importHtmlToWidgets(html, css, 900, 0, breakpoints)
      .find(({ name }) => name === "responsive-copy");

    expect(ast.mediaBreakpoints.map(({ breakpointIds }) => breakpointIds))
      .toEqual([["phone-compact"], ["project-wide"]]);
    expect(responsiveText?.props.fontSize).toBe(24);
    expect(responsiveText?.overrides?.["phone-compact"]?.props?.fontSize).toBe(12);
    expect(responsiveText?.overrides?.["project-wide"]?.props?.fontSize).toBe(20);
  });

  it("maps SVG paths and scales their viewBox onto the canvas", () => {
    const widgets = importHtmlToWidgets(
      `<main><svg viewBox="10 20 100 50"><path d="M10 20 L110 20 L110 70 Z"/></svg></main>`,
      `svg { width: 200px; height: 100px; } path { fill: #ff0000; stroke: #000000; stroke-width: 2px; }`,
      1200,
    );
    const path = widgets[1];

    expect(widgets).toHaveLength(2);
    expect(path.type).toBe("path");
    expect(path.props).toMatchObject({
      pathData: "M10 20 L110 20 L110 70 Z",
      pathViewBoxX: 10,
      pathViewBoxY: 20,
      pathViewBoxWidth: 100,
      pathViewBoxHeight: 50,
    });
    expect(path).toMatchObject({
      width: 200,
      height: 100,
      style: { fill: "#ff0000", stroke: "#000000", strokeWidth: 2 },
    });
    expect(parseHtmlToAst(
      `<svg viewBox="0 0 10 10"><path d="M0 0 L10 10"/></svg>`,
      "",
    ).nodes).toHaveLength(0);
  });

  it("ignores scripts and rejects code with no importable content", () => {
    const widgets = importHtmlToWidgets(
      `<script>window.parent.document.body.innerHTML = "bad"</script><h2>Safe heading</h2>`,
      "",
      800,
    );
    expect(widgets).toHaveLength(1);
    expect(widgets[0].props.text).toBe("Safe heading");
    expect(() => importHtmlToWidgets("<script>run()</script>", "", 800))
      .toThrow("No supported text or controls were found");
  });

  it("enforces source size limits before parsing", () => {
    expect(() => importHtmlToWidgets("x".repeat(200_001), "", 800))
      .toThrow("HTML import is limited to 200 KB");
    expect(() => importHtmlToWidgets("<p>Test</p>", "x".repeat(100_001), 800))
      .toThrow("CSS import is limited to 100 KB");
  });

  it("finds only semantic icons for imported library elements", () => {
    const result = findRequiredIcons(
      '<video aria-label="Intro"></video><table><tr><td>Report</td></tr></table><input type="date" aria-label="Start date">',
    );

    expect(result.requiredIcons).toEqual(["Video", "Table", "Calendar"]);
  });

  it("builds a flat AST with parent links, computed styles, and required semantic icons", () => {
    const ast = parseHtmlToAst(
      `<main class="p-4 bg-blue-500"><section class="text-center fw-bold fs-2"><video aria-label="Intro"></video><table><tbody><tr><td>Report</td></tr></tbody></table><input type="date" aria-label="Start date"></section></main>`,
      `section { color: #123456; }`,
    );

    expect(ast.nodes.map(({ tagName }) => tagName)).toEqual([
      "main", "section", "video", "table", "tbody", "tr", "td", "input",
    ]);
    expect(ast.nodes[0]).toMatchObject({
      id: "node-1",
      sourceKey: "body.0",
      elementName: "p-4",
      parentId: null,
      computedStyles: { padding: "16px", "background-color": "rgb(59, 130, 246)" },
    });
    expect(ast.nodes[1]).toMatchObject({
      parentId: "node-1",
      computedStyles: { color: "rgb(18, 52, 86)", "font-size": "32px", "font-weight": "700", "text-align": "center" },
    });
    expect(ast.nodes[2]).toMatchObject({
      tagName: "video",
      parentId: "node-2",
      suggestedIcon: "Video",
    });
    expect(ast.nodes[7]).toMatchObject({
      tagName: "input",
      suggestedIcon: "Calendar",
    });
    expect(ast.requiredIcons).toEqual([
      "Layout", "PanelTop", "Video", "Table", "Calendar",
    ]);
  });

  it("uses DOM names, icons, and parent links for imported layer nodes", () => {
    const widgets = importHtmlToWidgets(
      `<main id="page-root"><div class="card"><section class="content"><h1 id="page-title">Title</h1><button id="submit">Save</button></section><input type="date" aria-label="Start date"></div></main><footer class="site-footer"></footer>`,
      "",
      900,
    );
    const namedWidgets = new Map(widgets.map((widget) => [widget.name, widget]));

    expect(widgets.map(({ name }) => name)).toEqual([
      "page-root", "card", "content", "page-title", "submit", "input", "site-footer",
    ]);
    expect(widgets[0].groupId).toBeUndefined();
    expect(widgets[1].groupId).toBe(widgets[0].id);
    expect(widgets[2].groupId).toBe(widgets[1].id);
    expect(widgets[3].groupId).toBe(widgets[2].id);
    expect(widgets[4].groupId).toBe(widgets[2].id);
    expect(widgets[6].groupId).toBeUndefined();
    expect(namedWidgets.get("card")?.props).toMatchObject({
      importedNodeId: "node-2",
      importedTagName: "div",
      importedSuggestedIcon: "SquareStack",
    });
    expect(namedWidgets.get("page-title")?.props.importedSuggestedIcon).toBe("Heading1");
    expect(namedWidgets.get("submit")?.props.importedSuggestedIcon)
      .toBe("RectangleHorizontal");
    expect(namedWidgets.get("input")?.props.importedSuggestedIcon).toBe("Calendar");
  });

  it("uses anchor text as the imported layer name when no ID or class is present", () => {
    const [link] = importHtmlToWidgets('<a href="about.html">Read about</a>', "", 900);
    expect(link).toMatchObject({ type: "link", name: "Read about" });
  });

  it("suggests accurate icons for common HTML elements and input types", () => {
    const ast = parseHtmlToAst(
      `<header></header><footer></footer><nav></nav><section></section><article></article><div class="card"></div><p></p><span></span><a></a><button></button><input type="email"><textarea></textarea><select></select><form></form><table></table><ul></ul><ol></ol><img alt="Photo"><video></video><audio></audio><iframe></iframe>`,
      "",
    );

    expect(ast.nodes.map(({ suggestedIcon }) => suggestedIcon)).toEqual([
      "PanelTop", "PanelBottom", "Menu", "PanelTop", "PanelTop", "SquareStack",
      "AlignLeft", "Type", "Link", "RectangleHorizontal", "Mail", "AlignLeft",
      "ChevronDownSquare", "FileText", "Table", "List", "ListOrdered", "Image",
      "Video", "Music", "AppWindow",
    ]);
  });

  it("maps common Tailwind and Bootstrap utility classes", () => {
    const ast = parseHtmlToAst(
      `<div class="text-red-600 bg-gray-100 rounded-lg"><p class="text-sm font-bold text-center">Tailwind</p><button class="btn btn-primary fw-bold">Bootstrap</button></div>`,
      "",
    );

    expect(ast.nodes[0].computedStyles).toMatchObject({
      color: "rgb(220, 38, 38)",
      "background-color": "rgb(243, 244, 246)",
      "border-radius": "8px",
    });
    expect(ast.nodes[1].computedStyles).toMatchObject({
      "font-size": "14px",
      "font-weight": "700",
      "text-align": "center",
    });
    expect(ast.nodes[2].computedStyles).toMatchObject({
      color: "rgb(255, 255, 255)",
      "background-color": "rgb(13, 110, 253)",
      "font-weight": "700",
    });
  });

  it("reports when AST analysis reaches its node limit", () => {
    const ast = parseHtmlToAst(`<main>${"<div></div>".repeat(2_000)}</main>`, "");

    expect(ast.nodes).toHaveLength(2_000);
    expect(ast.truncated).toBe(true);
  });
});
