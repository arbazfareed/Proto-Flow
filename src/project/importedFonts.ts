import { resolveImportedFontFaces } from "./externalAssets";

export interface ImportedFontLoadResult {
  loadedFamilies: string[];
  failedFamilies: string[];
  warnings: string[];
}

function fontSourceBuffer(source: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(source.byteLength);
  new Uint8Array(buffer).set(source);
  return buffer;
}

export async function loadImportedFonts(
  html: string,
  css: string,
  options: {
    baseUrl?: string;
    fetcher?: typeof fetch;
    fontSet?: Pick<FontFaceSet, "add">;
    FontFaceConstructor?: typeof FontFace;
  } = {},
): Promise<ImportedFontLoadResult> {
  const resolution = await resolveImportedFontFaces(html, css, options);
  const loadedFamilies: string[] = [];
  const failedFamilies = [...resolution.failedFamilies];
  const warnings = [...resolution.warnings];
  if (resolution.fontFaces.length === 0) {
    return { loadedFamilies, failedFamilies, warnings };
  }

  const fontSet = options.fontSet ?? globalThis.document?.fonts;
  const FontFaceConstructor = options.FontFaceConstructor ?? globalThis.FontFace;
  if (!fontSet || !FontFaceConstructor) {
    const families = resolution.fontFaces.map(({ family }) => family);
    return {
      loadedFamilies,
      failedFamilies: [...failedFamilies, ...families],
      warnings: [...warnings, "The browser font loading API is unavailable; system fallbacks will be used."],
    };
  }

  for (const font of resolution.fontFaces) {
    try {
      const face = new FontFaceConstructor(font.family, fontSourceBuffer(font.source), {
        weight: font.weight,
        style: font.style,
        ...(font.unicodeRange ? { unicodeRange: font.unicodeRange } : {}),
      });
      await face.load();
      fontSet.add(face);
      loadedFamilies.push(font.family);
    } catch (error) {
      if (!failedFamilies.includes(font.family)) failedFamilies.push(font.family);
      warnings.push(
        `${font.family}: ${error instanceof Error ? error.message : "The font could not be loaded."}`,
      );
    }
  }
  return { loadedFamilies, failedFamilies, warnings };
}
