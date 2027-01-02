// Builds the app, packs it into the installer, and puts one file to share in release/.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const node = (script, args, cwd) => execFileSync(process.execPath, [join(root, "node_modules", script), ...args], { cwd, stdio: "inherit" });
/** GitHub checks the types beside this, so it doesn't have to wait for that here. */
const checked = !!process.env.TYPES_CHECKED;
const tauri = (cwd, ...more) => node("@tauri-apps/cli/tauri.js", ["build", "--no-bundle", ...more], cwd);

/** Rust keeps the paths it was built from, for crash messages, and they contain the Windows user name. Same length, so nothing in the file moves. */
function withoutUserName(file) {
  const name = userInfo().username;
  const plain = "user".padEnd(name.length, "_").slice(0, name.length);
  const bytes = readFileSync(file);
  for (const code of ["latin1", "utf16le"]) {
    for (const slash of ["\\", "/"]) {
      const from = Buffer.from(`Users${slash}${name}`, code);
      const to = Buffer.from(`Users${slash}${plain}`, code);
      for (let at = bytes.indexOf(from); at >= 0; at = bytes.indexOf(from, at + to.length)) to.copy(bytes, at);
    }
  }
  return bytes;
}

// Windows won't replace an app that's open, but it can be moved out of the way.
const app = join(root, "src-tauri/target/release/foresail.exe");
const old = app.replace(".exe", "-old.exe");
try { rmSync(old, { force: true }); } catch { /* Still open from last time. */ }
if (existsSync(app) && !existsSync(old)) renameSync(app, old);

tauri(root, ...(checked ? ["--config", JSON.stringify({ build: { beforeBuildCommand: "npx vite build" } })] : []));
mkdirSync(join(here, "src-tauri/payload"), { recursive: true });
writeFileSync(join(here, "src-tauri/payload/foresail.exe"), withoutUserName(app));
if (!checked) node("typescript/bin/tsc", ["--noEmit", "-p", here], root);
node("vite/bin/vite.js", ["build"], here);
tauri(here);

const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const setup = withoutUserName(join(here, "src-tauri/target/release/foresail-setup.exe"));
const out = join(root, "release", `Foresail-Setup-${version}.exe`);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, setup);
console.log(`\n${out}\n${(setup.length / 1e6).toFixed(1)} MB, SHA-256 ${createHash("sha256").update(setup).digest("hex")}`);
