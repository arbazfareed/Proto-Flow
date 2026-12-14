// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { analyzeImportedAccessibility } from "./importAccessibility";

describe("analyzeImportedAccessibility", () => {
  it("reports missing image alternatives, unnamed controls and links, and heading skips", () => {
    const audit = analyzeImportedAccessibility(`
      <h1>Account</h1>
      <h3>Security</h3>
      <img src="/profile.png">
      <label for="email">Email</label>
      <input id="email" placeholder="name@example.test">
      <input name="search" placeholder="Search">
      <a href="/help"><img alt="" src="/help.png"></a>
      <button><svg><title>Save</title></svg></button>
    `);

    expect(audit.truncated).toBe(false);
    expect(audit.issues.map(({ rule }) => rule)).toEqual([
      "heading-order",
      "missing-image-alt",
      "unnamed-interactive",
      "unnamed-interactive",
    ]);
    expect(audit.issues[0].message).toContain("h1 to h3");
    expect(audit.issues[1].target).toContain("profile.png");
  });

  it("accepts explicit accessible names and decorative images", () => {
    const audit = analyzeImportedAccessibility(`
      <img alt="" src="/decoration.png">
      <img alt=" " src="/blank-alternative.png">
      <button aria-label="Save changes"></button>
      <a href="/help" aria-labelledby="help-name"></a>
      <span id="help-name">Get help</span>
      <select><option>One</option></select>
      <label><input type="checkbox"> Subscribe</label>
    `);

    expect(audit.issues).toEqual([
      expect.objectContaining({
        rule: "missing-image-alt",
        target: expect.stringContaining("blank-alternative.png"),
      }),
      expect.objectContaining({
        rule: "unnamed-interactive",
        target: "<select>",
      }),
    ]);
  });

  it("ignores content inside hidden sections", () => {
    const audit = analyzeImportedAccessibility(`
      <section hidden>
        <button></button>
        <img src="/hidden.png">
        <h1>Hidden</h1><h3>Also hidden</h3>
      </section>
    `);

    expect(audit.issues).toEqual([]);
  });

  it("limits scans to 2,000 elements and reports when the scan is truncated", () => {
    const html = `<main>${"<div></div>".repeat(2_001)}</main>`;

    expect(analyzeImportedAccessibility(html)).toMatchObject({
      issues: [],
      truncated: true,
    });
  });

  it("limits the number of reported findings", () => {
    const html = `<main>${'<img src="/photo.png">'.repeat(101)}</main>`;
    const audit = analyzeImportedAccessibility(html);

    expect(audit).toMatchObject({
      issues: expect.arrayContaining([expect.objectContaining({ rule: "missing-image-alt" })]),
      truncated: true,
    });
    expect(audit.issues).toHaveLength(100);
  });

  it("rejects HTML beyond the import size limit", () => {
    expect(() => analyzeImportedAccessibility("x".repeat(200_001)))
      .toThrow("HTML import is limited to 200 KB.");
  });
});
