import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));

function sourceFiles(directory: string, extensions: string[]): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (name === "node_modules" || name === "target") return [];
    if (statSync(path).isDirectory()) return sourceFiles(path, extensions);
    return extensions.some((extension) => name.endsWith(extension)) ? [path] : [];
  });
}

// B26: the product name was written "ProtoFlow", "Proto Flow" and "protoflow" across the app. "ProtoFlow" is the one
// people see (window title, sidebar, emails), so text shown to people and written to logs uses that. Lowercase
// "protoflow" stays in storage keys and addresses, which saved data depends on.
describe("product name and license (B26)", () => {
  it('writes the product name "ProtoFlow", never "Proto Flow", in the app and the desktop code', () => {
    const offenders = [
      ...sourceFiles(join(root, "src"), [".ts", ".tsx"]),
      ...sourceFiles(join(root, "src-tauri", "src"), [".rs"]),
    ]
      .filter((path) => !path.endsWith("brand.test.ts"))
      .filter((path) => readFileSync(path, "utf8").includes("Proto Flow"))
      .map((path) => path.slice(root.length));

    expect(offenders).toEqual([]);
  });

  it("has an MIT license file and declares it in package.json and Cargo.toml", () => {
    expect(existsSync(join(root, "LICENSE"))).toBe(true);
    expect(readFileSync(join(root, "LICENSE"), "utf8")).toMatch(/^MIT License\s+Copyright \(c\) \d{4} Proto Flow UI\/UX Design/);
    expect(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).license).toBe("MIT");
    expect(readFileSync(join(root, "src-tauri", "Cargo.toml"), "utf8")).toMatch(/^license = "MIT"$/m);
  });
});
