import { describe, expect, it } from "vitest";
import { SANDBOX_FLAGS, buildSandboxedCaptureDocument } from "./sandboxedCapture";

describe("sandboxed device-image capture (B22)", () => {
  it("never lets the frame share the app's origin", () => {
    expect(SANDBOX_FLAGS.split(/\s+/)).not.toContain("allow-same-origin");
    expect(SANDBOX_FLAGS.split(/\s+/)).not.toContain("allow-top-navigation");
    expect(SANDBOX_FLAGS.split(/\s+/)).not.toContain("allow-popups");
  });

  it("adds the screenshot library and the capture listener before the end of the page", () => {
    const page = '<!doctype html><html><body><div id="stage"></div></body></html>';
    const document = buildSandboxedCaptureDocument(page);
    expect(document.startsWith('<!doctype html><html><body><div id="stage"></div><script>')).toBe(true);
    expect(document.endsWith("</body></html>")).toBe(true);
    expect(document).toContain("htmlToImage");
    expect(document).toContain("pf-capture-ready");
    expect(document).toContain('request.type !== "pf-capture"');
  });

  it("still works for a page without a closing body tag", () => {
    const document = buildSandboxedCaptureDocument('<div id="stage"></div>');
    expect(document.startsWith('<div id="stage"></div><script>')).toBe(true);
    expect(document).toContain("pf-capture-ready");
  });

  it("does not let the injected scripts close themselves early", () => {
    const document = buildSandboxedCaptureDocument("<body></body>");
    const scriptTags = document.match(/<script>/g) ?? [];
    const closers = document.match(/<\/script>/g) ?? [];
    expect(scriptTags.length).toBe(2);
    expect(closers.length).toBe(2);
  });
});
