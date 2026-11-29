import htmlToImageSource from "html-to-image/dist/html-to-image.js?raw";

/**
 * B22: renders a prototype in an iframe that cannot reach the app and takes its screenshots from
 * inside that frame.
 *
 * The frame has `sandbox="allow-scripts"` and not `allow-same-origin`, so it gets an opaque
 * origin: its scripts (a prototype comes from a project file, possibly someone else's) cannot read
 * the app's DOM, storage or window, and cannot call the desktop app's native commands. The
 * screenshot library runs inside the frame and sends each picture back with `postMessage`.
 */

/** Scripts may run, but the frame has its own opaque origin. Never add `allow-same-origin`. */
export const SANDBOX_FLAGS = "allow-scripts";

const READY_TIMEOUT_MS = 30_000;
const CAPTURE_TIMEOUT_MS = 60_000;

const CAPTURE_SCRIPT = `
(function () {
  var host = window.parent;
  function send(message) { host.postMessage(message, "*"); }
  function ready() { send({ type: "pf-capture-ready" }); }
  window.addEventListener("message", function (event) {
    if (event.source !== host) return;
    var request = event.data;
    if (!request || request.type !== "pf-capture") return;
    Promise.resolve().then(function () {
      var stage = document.querySelector("#stage");
      if (!stage) throw new Error("The image renderer did not create a preview stage.");
      var decoded = Array.prototype.map.call(document.images, function (image) {
        return image.decode().catch(function () {});
      });
      return Promise.all(decoded).then(function () {
        // A timer, not requestAnimationFrame: a frame with an opaque origin that is off screen never
        // gets animation frames, and the capture would wait forever.
        return new Promise(function (resolve) { setTimeout(resolve, 60); });
      }).then(function () {
        return window.htmlToImage.toPng(stage, { pixelRatio: request.pixelRatio, cacheBust: true });
      });
    }).then(function (dataUrl) {
      send({ type: "pf-captured", id: request.id, dataUrl: dataUrl });
    }, function (error) {
      send({ type: "pf-captured", id: request.id, error: String((error && error.message) || error) });
    });
  });
  if (document.readyState === "complete") ready();
  else window.addEventListener("load", ready);
})();
`;

function inlineScript(source: string): string {
  // A script must not contain a closing script tag or an HTML comment opener.
  return `<script>${source.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--")}</script>`;
}

/** The prototype page with the screenshot library and the capture listener added. */
export function buildSandboxedCaptureDocument(previewHtml: string): string {
  const scripts = `${inlineScript(htmlToImageSource)}${inlineScript(CAPTURE_SCRIPT)}`;
  const bodyEnd = previewHtml.lastIndexOf("</body>");
  return bodyEnd === -1
    ? `${previewHtml}${scripts}`
    : `${previewHtml.slice(0, bodyEnd)}${scripts}${previewHtml.slice(bodyEnd)}`;
}

interface CaptureResponse {
  type: "pf-captured";
  id: number;
  dataUrl?: string;
  error?: string;
}

function isCaptureResponse(data: unknown): data is CaptureResponse {
  return typeof data === "object" && data !== null && (data as { type?: unknown }).type === "pf-captured";
}

export interface SandboxedCaptureOptions {
  /** The finished prototype page (see generatePublishedPreviewHtml). */
  html: string;
  width: number;
  height: number;
  title: string;
  pixelRatios: readonly number[];
}

/** Returns one PNG data URL per pixel ratio, in the same order. */
export async function captureStageInSandbox(options: SandboxedCaptureOptions): Promise<string[]> {
  const iframe = document.createElement("iframe");
  iframe.title = options.title;
  iframe.setAttribute("sandbox", SANDBOX_FLAGS);
  // Invisible but inside the window. A frame with an opaque origin that is moved off screen stops
  // getting rendering turns, and the screenshot library then waits forever for an image to decode.
  iframe.setAttribute("aria-hidden", "true");
  iframe.tabIndex = -1;
  iframe.style.position = "fixed";
  iframe.style.left = "0";
  iframe.style.top = "0";
  iframe.style.width = `${options.width}px`;
  iframe.style.height = `${options.height}px`;
  iframe.style.opacity = "0";
  iframe.style.pointerEvents = "none";
  iframe.style.zIndex = "-1";
  iframe.style.border = "0";

  let onReady: (() => void) | undefined;
  const waiting = new Map<number, (response: CaptureResponse) => void>();
  const onMessage = (event: MessageEvent) => {
    // Only the frame we created is listened to. Its origin is opaque, so the source is what counts.
    if (event.source !== iframe.contentWindow) return;
    const data: unknown = event.data;
    if (typeof data === "object" && data !== null && (data as { type?: unknown }).type === "pf-capture-ready") {
      onReady?.();
    } else if (isCaptureResponse(data)) {
      waiting.get(data.id)?.(data);
    }
  };
  window.addEventListener("message", onMessage);

  try {
    const ready = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`The ${options.title} did not finish loading.`)),
        READY_TIMEOUT_MS,
      );
      onReady = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    iframe.srcdoc = buildSandboxedCaptureDocument(options.html);
    document.body.append(iframe);
    await ready;

    const pictures: string[] = [];
    let nextId = 0;
    for (const pixelRatio of options.pixelRatios) {
      const id = (nextId += 1);
      const response = await new Promise<CaptureResponse>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error(`The ${options.title} took too long to draw an image.`)),
          CAPTURE_TIMEOUT_MS,
        );
        waiting.set(id, (value) => {
          clearTimeout(timer);
          resolve(value);
        });
        iframe.contentWindow?.postMessage({ type: "pf-capture", id, pixelRatio }, "*");
      });
      waiting.delete(id);
      if (response.error || !response.dataUrl) {
        throw new Error(response.error || `The ${options.title} did not return an image.`);
      }
      pictures.push(response.dataUrl);
    }
    return pictures;
  } finally {
    window.removeEventListener("message", onMessage);
    iframe.remove();
  }
}
