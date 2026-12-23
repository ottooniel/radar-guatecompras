import { cpSync, existsSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { execSync } from "node:child_process";
const { T3CODE_PROJECT_ROOT: raiz, T3CODE_WORKTREE_PATH: destino } =
  process.env;
if (!raiz || !destino) throw new Error("Faltan las rutas de T3 Code");
const docs = "docs/rediseno-v7";
const origen = join(raiz, docs);
if (existsSync(origen) && resolve(raiz) !== resolve(destino)) {
  cpSync(origen, join(destino, docs), {
    recursive: true,
    filter: (p) => !basename(p).toLowerCase().startsWith(".env"),
  });
}
execSync("pnpm install --frozen-lockfile", { cwd: destino, stdio: "inherit" });
