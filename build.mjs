import { build } from "esbuild";
await build({
  entryPoints: ["main", "worker", "preload"].map(
    (n) => "apps/desktop/" + n + ".ts",
  ),
  bundle: true,
  platform: "node",
  external: ["electron", "sharp", "onnxruntime-node", "electron-updater"],
  outdir: "dist",
  outExtension: { ".js": ".cjs" },
});
await (
  await import("node:fs/promises")
).copyFile("packages/imaging/models/u2netp.onnx", "dist/u2netp.onnx");
await (
  await import("node:fs/promises")
).copyFile(
  "packages/export/fonts/MPLUS1p-Regular.ttf",
  "dist/MPLUS1p-Regular.ttf",
);
await (
  await import("node:fs/promises")
).copyFile("packages/export/clip/tone-effect.b64", "dist/tone-effect.b64");
