# Importing code

Choose **Import Code** in the top bar to open the HTML/CSS/JavaScript editor and live preview. The preview refreshes 300 ms after the last edit.

## Preview security and external assets

The preview runs in an iframe with `sandbox="allow-scripts"` and no same-origin permission. Its Content Security Policy blocks network connections, external scripts, embedded frames, and form submissions. Inline JavaScript runs in the isolated preview; treat pasted code as untrusted and do not use it to display secrets.

Use **Resolve external assets** to fetch public HTTPS stylesheets, scripts, and images before previewing or rendering. If assets use relative URLs, provide their page URL in **Asset base URL**. Stylesheet `@import` rules and CSS raster-image/font URLs are resolved recursively and inlined; fetched `<img>` sources become data URLs for canvas rendering, and external scripts are added to the JavaScript editor for analysis and sandbox preview. Only PNG, JPEG, GIF, and WebP images are inlined. File size, request count, and total transfer size are bounded. Downloads omit credentials, reject redirects, and refuse local or non-HTTPS URLs. Cross-origin downloads may fail without CORS permission; failed or unsupported assets remain in the source and appear in **External asset warnings**.

When rendering on the canvas, imported `@font-face` rules and stylesheet links (including Google Fonts links) are fetched using the same public-HTTPS and size limits. Valid font files are loaded with the browser `FontFace` API before canvas widgets are created. Font-family stacks are preserved and get an Arial/system fallback when needed. Blocked, invalid, or unsupported font files produce a toast and use the fallback. The isolated preview does not fetch external fonts.

## Render a page on the canvas

**Render on Canvas** converts supported HTML text, controls, and containers into editable ProtoFlow widgets. Layout approximates normal flow, flex rows, and grid; this is a bounded translation, not a full browser layout engine.

Supported width-based `@media` rules using `screen`/`all` and `min-width`/`max-width` (including `em`/`rem`), or CSS width ranges, map to the screen's Desktop, Tablet, and Mobile breakpoints. Changes are saved as per-breakpoint widget overrides; switch **Active breakpoint** to inspect the mapped layout, style, and visibility changes. Breakpoint artboards expand to fit imported content. Orientation, hover, color-scheme, and other complex conditions cannot be mapped reliably; the dialog warns when detected, while the isolated preview continues to use browser CSS behavior. Device selection alone does not change the active breakpoint.

Basic CSS selectors and inline styles can set text color, background color, font family, font size, weight, line height, alignment, border radius, and spacing. Common Tailwind color, text, weight, spacing, and rounded-corner classes and Bootstrap theme, button, text, alignment, and rounded-corner classes are also recognized. Gradients are approximated as solid fills. Unsupported markup, pseudo-state styling, and complex CSS layout may need manual refinement.

Imported layer names prefer an element's `id`, then its first class, then its tag name. The layer tree follows imported DOM parent relationships, with direct `<body>` children at the top level. Selecting a layer selects its canvas widget. The **Required Icons** row lists icons inferred from semantic elements; after rendering, matching tools appear in **From imported code**. Click a shortcut to activate its tool or drag it onto the canvas. A toast reports newly surfaced shortcuts.

The preview also extracts unique computed background, text, and border colors, plus text styles grouped by font family, size, and weight. These appear under **Imported Tokens** in the left sidebar. Select an unlocked canvas element to apply a color token, or a text-capable element to apply a text style.

## Forms are preview-only

Imported forms render their supported controls (`input`, `select`, and `textarea`) and display a **Form preview only** badge. They do not submit HTTP requests or connect to a backend or database; PHP, Node.js server logic, and database behavior are not imported. To reproduce a supported submit behavior, explicitly convert a detected JavaScript event listener in **JavaScript Events**. Only supported listener actions become ProtoFlow interactions; other callback logic stays in the isolated preview.

For example, the controls render, but this form does not send its values to a server:

```html
<form>
  <label>Email <input type="email" name="email"></label>
  <button type="submit">Continue</button>
</form>
```

## Tabs and accordions

Recognized tabs and `<details>` accordions become native Dynamic Panels with `setPanelState` interactions:

- ARIA tablists are recognized when controls point to distinct panels with `aria-controls`.
- Unordered lists can be recognized when their hash links or hash-prefixed `data-tab-target` values (for example, `#overview`) point to distinct panel IDs.
- A selected tab is initially active when marked; otherwise, the first tab is active. Hidden panel content is retained for its state.
- An accordion needs a `<summary>` as the first child and content after it. Its summary toggles between closed and open states; `<details open>` starts open.

Example ARIA tabs:

```html
<div role="tablist">
  <button role="tab" aria-controls="overview" aria-selected="true">Overview</button>
  <button role="tab" aria-controls="features">Features</button>
</div>
<section id="overview" role="tabpanel"><h2>Overview content</h2></section>
<section id="features" role="tabpanel" hidden><p>Feature content</p></section>
```

Hash-linked unordered-list tabs are also recognized:

```html
<ul>
  <li><a href="#overview">Overview</a></li>
  <li><a href="#features">Features</a></li>
</ul>
<section id="overview"><h2>Overview content</h2></section>
<section id="features" hidden><p>Feature content</p></section>
```

Example accordion:

```html
<details>
  <summary>Shipping details</summary>
  <p>Orders ship in two business days.</p>
</details>
```

Class-only or arbitrary JavaScript-driven tabs are not reliably recognized. Patterns without clear panel targets, or markup without an accordion summary and content, remain regular HTML imports. Very deeply nested Dynamic Panels are also subject to ProtoFlow's five-level nesting limit.

## Import multiple pages and share components

In **Import Code**, use **Add Page** to add each page, then set its **Imported page name** and **Imported page path**. Links whose `href` matches another imported page path become screen-navigation interactions.

For example, an imported page with the path `about.html` can be linked with `<a href="about.html">About</a>`.

When the same HTML subtree, attributes, and computed styles appear on at least two imported pages, ProtoFlow can convert the repeated block into a shared Symbol. Editing the Symbol master updates its instances across those pages. Blocks that differ in markup or computed styling may not match and remain separate.

## Review conversions before importing (PF-T818)

Choose **Review import** to see detected tab/accordion patterns and repeated HTML candidates before changing the canvas. Select or clear each Dynamic Panel candidate per page and each repeated-block candidate independently; **Select all** and **Clear** are available for both groups.

Selections are not guarantees: a selected pattern may remain a regular widget if its canvas structure cannot be mapped, and selected repeated blocks may remain separate if their imported widgets do not match. Nested repeated blocks can overlap; when a larger selected block is converted, an overlapping nested candidate may be skipped. The completion notification reports converted, unselected, and selected-but-unconverted candidates. Unrecognized JavaScript-driven controls, backend logic, and unsupported CSS/layout are not converted.

The review also runs quick accessibility checks for images without an `alt` attribute, unnamed interactive elements, and skipped heading levels. These are non-blocking hints, not a complete accessibility audit; decorative images should use `alt=""`, and imported output should still be tested with a keyboard and assistive technology. Checks scan up to 2,000 HTML elements and report up to 100 findings per page.

## Import support matrix

| Area | Supported | Partial | Not imported |
| --- | --- | --- | --- |
| Canvas content | Common text, controls, containers, and semantic shortcuts | Flex/grid layout and CSS are approximated; unsupported rules may need manual refinement | Arbitrary browser layout, pseudo-states, and custom JavaScript behavior |
| Responsive CSS | Width-based media queries map to the target screen's breakpoint IDs and widths | Complex queries are reported; the isolated preview still uses browser CSS | Orientation, hover, and other unsupported media conditions on the canvas |
| Forms | Labeled `input`, `select`, and `textarea` controls; `aria-label`, `aria-labelledby`, and associated labels | Preview-only submission can trigger explicitly converted supported interactions | HTTP submission, server code, PHP/Node.js logic, and database behavior |
| Internal navigation | Relative links to another imported page, including `.html`/`.htm`, extensionless, and `index` paths | Ambiguous or unmatched paths remain ordinary links | External URLs are not converted to project-screen navigation |
| Tabs and accordions | Recognized tab sets and `<details>` patterns become interactive Dynamic Panels with tab, tablist, and panel relationships | Tabs support selected-state roving focus with arrow keys, Home, and End; accordion triggers expose expanded state | Arbitrary JavaScript-driven controls and patterns without clear targets |
| Shared Symbols | Matching repeated HTML blocks across imported pages | Differing markup/styles, overlapping candidates, or unmappable canvas trees may remain separate | Automatic merging of merely similar, non-identical blocks |
| Library shortcuts | Detected semantic elements surface matching tools in the sidebar | Unlocks last only for the current app session | Unlock preferences are not persisted across sessions |

Imported tab triggers use the selected tab as the only Tab-stop in their tablist. Horizontal tabs respond to Left/Right Arrow, vertical tabs to Up/Down Arrow, and both support Home/End; Enter and Space activate the focused tab. Accordion triggers respond to Enter and Space and expose their expanded state. Preview-only form controls retain accessible names from associated labels or ARIA naming attributes, and their buttons remain keyboard-operable. Always review the preview with the keyboard and assistive technology before relying on an import.

## Interactions and JavaScript events

Use **Inspect elements** in the live preview to select an HTML node and bind its click to navigation to another project screen. The saved rule references the canvas widget and imported DOM node; edit it in the Interactions inspector and run it in ProtoFlow Preview.

The **JavaScript Events** section uses Acorn to detect static `document.querySelector(...).addEventListener(...)` and `document.getElementById(...).addEventListener(...)` calls for supported DOM events. It offers conversion when a callback assigns a string literal to `event.target` or `event.currentTarget` text. Other callback logic remains JavaScript-only in the isolated code preview and is not translated.

## Limits and updating an import

HTML input is limited to 200 KB, CSS to 100 KB, and canvas conversion to 200 widgets. After an import, moving or resizing its canvas widgets writes their geometry as inline styles in the saved HTML draft. Reopen **Import Code**, edit the HTML, and choose **Render on Canvas** to update that imported widget group rather than adding duplicates. Other canvas widgets and screens are left unchanged.
