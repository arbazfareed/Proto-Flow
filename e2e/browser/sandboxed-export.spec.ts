import { expect, test } from "playwright/test";
import { PNG } from "pngjs";
import { goOffline } from "./workspace";

test("B22: the device-image renderer cannot reach the app, and still draws the picture", async ({ page }) => {
  await goOffline(page);
  await page.goto("/");

  const dataUrl = await page.evaluate(async () => {
    const { captureStageInSandbox } = await import("/src/preview/sandboxedCapture.ts");
    // A hostile prototype: it tries to read the app's page, storage and window. Every attempt that
    // works counts as a leak. The stage turns green only when nothing leaked.
    const html = `<!doctype html><html><body><div id="stage" style="width:60px;height:40px;background:#999"></div><script>
      var attempts = [
        function () { return parent.document.title; },
        function () { return window.top.document.body; },
        function () { localStorage.setItem("pf-b22", "1"); return true; },
        function () { return parent.location.href; },
        function () { return parent.indexedDB; },
        function () { return parent.window.name; }
      ];
      var leaks = 0;
      attempts.forEach(function (attempt) {
        try { if (attempt() !== undefined) leaks += 1; } catch (error) { /* blocked */ }
      });
      document.getElementById("stage").style.background = leaks === 0 ? "#00aa00" : "#cc0000";
    </script></body></html>`;
    const pictures = await captureStageInSandbox({
      html,
      width: 120,
      height: 80,
      title: "isolation test",
      pixelRatios: [1],
    });
    return pictures[0];
  });

  const image = PNG.sync.read(Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
  expect(image.width).toBe(60);
  expect(image.height).toBe(40);
  let green = 0;
  let red = 0;
  for (let index = 0; index < image.data.length; index += 4) {
    const [r, g, b] = [image.data[index], image.data[index + 1], image.data[index + 2]];
    if (r < 40 && g > 140 && b < 40) green += 1;
    if (r > 180 && g < 60 && b < 60) red += 1;
  }
  expect(red, "the hostile page reached the app").toBe(0);
  expect(green).toBeGreaterThan(60 * 40 * 0.9);
});
