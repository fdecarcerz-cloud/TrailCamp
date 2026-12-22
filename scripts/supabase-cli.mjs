// Ayudas para los scripts de respaldo: hablan con Supabase a través del CLI (`npx supabase`),
// que ya tiene la sesión iniciada en este computador. Nunca imprimen claves.

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const PRODUCCION = "eysvljnbutnehnknczzq";

function cli(args) {
  const r = spawnSync("npx", ["supabase", ...args], {
    shell: process.platform === "win32",
    encoding: "utf8",
    maxBuffer: 512 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (r.status !== 0) {
    throw new Error(`supabase ${args[0]} ${args[1] ?? ""} falló:\n${(r.stderr || r.stdout || "").slice(0, 2000)}`);
  }
  return r.stdout;
}

// Corre SQL en un proyecto y devuelve las filas de la última consulta.
// Solo lectura salvo que se pida escribir (y nunca escribe en producción desde estos scripts).
export function query(ref, sql, { write = false } = {}) {
  if (write && ref === PRODUCCION) throw new Error("Estos scripts no escriben en la base real.");
  const dir = mkdtempSync(join(tmpdir(), "trailcamp-sql-"));
  const file = join(dir, "consulta.sql");
  try {
    writeFileSync(file, sql);
    const out = cli(["db", "query", `--remote=${ref}`, write ? "--yes" : "--read-only", "-o", "json", "-f", file]);
    const start = out.indexOf("{");
    return start === -1 ? [] : (JSON.parse(out.slice(start)).rows ?? []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Clave interna del proyecto (para bajar y subir fotos). Se usa en memoria, nunca se muestra.
export function serviceKey(ref) {
  const keys = JSON.parse(cli(["projects", "api-keys", `--remote=${ref}`, "--reveal", "-o", "json"]));
  const key = keys.find((k) => k.name === "service_role")?.api_key;
  if (!key) throw new Error("No se encontró la clave interna del proyecto.");
  return key;
}

export const projectUrl = (ref) => `https://${ref}.supabase.co`;

// Nombre del proyecto en Supabase (para confirmar que es el de prueba antes de escribir)
export function projectName(ref) {
  const list = JSON.parse(cli(["projects", "list", "-o", "json"]));
  return (list.projects ?? list).find((p) => (p.ref ?? p.id) === ref)?.name ?? null;
}

// Los respaldos tienen datos personales: nunca dentro del proyecto (GitHub) ni en OneDrive
export function checkSafeFolder(folder) {
  const full = resolve(folder).toLowerCase();
  const repo = resolve(".").toLowerCase();
  if (full.startsWith(repo) || full.includes("onedrive")) {
    throw new Error(`La carpeta ${folder} no es segura para un respaldo (está en el proyecto o en OneDrive).`);
  }
}

export const DEFAULT_ROOT = "C:/Users/fdeca/TrailCamp-respaldos";

// Tablas que se respaldan, en el orden en que se restauran
export const TABLES = [
  "auth.users",
  "auth.identities",
  "public.trips",
  "public.participants",
  "public.participant_invites",
  "public.gear",
  "public.carpools",
  "public.expenses",
  "storage.buckets",
  "storage.objects",
];
