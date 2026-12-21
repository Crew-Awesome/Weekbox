import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import prettier from "prettier";

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, "src");
const TAURI_DIR = path.join(ROOT, "src-tauri");
const PRETTIER_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".css", ".json"]);

async function collectFiles(dir, out = []) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "target" || entry.name === "dist") {
        continue;
      }
      await collectFiles(fullPath, out);
    } else if (
      PRETTIER_EXTS.has(path.extname(entry.name)) &&
      !entry.name.endsWith(".min.css") &&
      !entry.name.endsWith(".min.js")
    ) {
      out.push(fullPath);
    }
  }
  return out;
}

async function formatFrontend() {
  const files = await collectFiles(SRC_DIR);
  let formattedCount = 0;

  for (const filePath of files) {
    const source = await fs.readFile(filePath, "utf8");
    const config = (await prettier.resolveConfig(filePath)) ?? {};
    const formatted = await prettier.format(source, {
      ...config,
      filepath: filePath,
    });
    if (formatted !== source) {
      await fs.writeFile(filePath, formatted, "utf8");
      formattedCount++;
    }
  }

  console.log(`Formatted ${formattedCount}/${files.length} files in src/ with Prettier.`);
}

function formatRust() {
  const manifestPath = path.join(TAURI_DIR, "Cargo.toml");
  const result = spawnSync("cargo", ["fmt", "--manifest-path", manifestPath], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });

  if (result.error) {
    console.warn("cargo fmt is not available on this machine; skipping src-tauri Rust formatting.");
    return;
  }

  if (result.status !== 0) {
    console.warn(`cargo fmt exited with status ${result.status}.`);
    return;
  }

  console.log("Formatted Rust code in src-tauri/ with cargo fmt.");
}

async function main() {
  await formatFrontend();
  formatRust();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
