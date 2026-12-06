// Regenerate desktop icons from the approved light/dark artwork. Run on macOS; outputs are committed.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

if (process.platform !== "darwin") process.exit(0);
const build = resolve(import.meta.dirname, "../build");
function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.status !== 0) throw new Error(`${command} failed to generate icons`);
}
for (const [source, output] of [
  ["light", "icon"],
  ["dark", "icon-dark"],
] as const) {
  run("swift", [
    "-module-cache-path",
    join(tmpdir(), "q-note-swift-cache"),
    join(import.meta.dirname, "render-macos-icon.swift"),
    join(build, "branding", `${source}.png`),
    join(build, `${output}.png`),
  ]);
}
const temporary = mkdtempSync(join(tmpdir(), "qtnote-icons-"));
// iconutil requires the .iconset suffix.
const iconset = join(temporary, "Q.Note.iconset");
mkdirSync(iconset);
try {
  for (const size of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      run("sips", [
        "-z",
        String(size * scale),
        String(size * scale),
        join(build, "icon.png"),
        "--out",
        join(iconset, `icon_${size}x${size}${scale === 2 ? "@2x" : ""}.png`),
      ]);
    }
  }
  run("iconutil", ["-c", "icns", iconset, "-o", join(build, "icon.icns")]);
  for (const size of [16, 24, 32, 48, 64, 128, 256, 512]) {
    run("sips", [
      "-z",
      String(size),
      String(size),
      join(build, "icon.png"),
      "--out",
      join(build, "icons", `${size}x${size}.png`),
    ]);
  }
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
