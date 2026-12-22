// Respaldo completo de TrailCamp: datos de la base (también las cuentas) y fotos de boletas.
// Uso: node scripts/respaldo.mjs [carpeta] [proyecto]
//   carpeta: por defecto C:/Users/fdeca/TrailCamp-respaldos/<fecha y hora>; proyecto: por defecto la base real
// Solo lee la base. El respaldo tiene datos personales: queda fuera del proyecto y de OneDrive.

import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DEFAULT_ROOT, PRODUCCION, TABLES, checkSafeFolder, projectUrl, query, serviceKey } from "./supabase-cli.mjs";

const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
const folder = process.argv[2] ?? join(DEFAULT_ROOT, stamp);
const ref = process.argv[3] ?? PRODUCCION;
checkSafeFolder(folder);
mkdirSync(join(folder, "datos"), { recursive: true });

const manifest = { proyecto: ref, fecha: new Date().toISOString(), tablas: {}, fotos: [] };

// 1. Datos: cada tabla completa como JSON
for (const table of TABLES) {
  const [{ data }] = query(ref, `select coalesce(json_agg(t), '[]'::json) as data from ${table} t;`);
  writeFileSync(join(folder, "datos", `${table}.json`), JSON.stringify(data, null, 1));
  manifest.tablas[table] = data.length;
  console.log(`${table}: ${data.length} filas`);
}

// 2. La estructura con la que se recrea la base (funciones, reglas, permisos)
copyFileSync("supabase/estructura_actual.sql", join(folder, "estructura_actual.sql"));

// 3. Fotos de boletas, una por una, con su huella para comprobarlas después
const key = serviceKey(ref);
const objects = query(ref, "select name from storage.objects where bucket_id = 'boletas' order by name;");
for (const { name } of objects) {
  const res = await fetch(`${projectUrl(ref)}/storage/v1/object/boletas/${name}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!res.ok) throw new Error(`No se pudo bajar la foto ${name}: ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const path = join(folder, "fotos", name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
  manifest.fotos.push({
    name,
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    type: res.headers.get("content-type"),
  });
}
console.log(`fotos: ${manifest.fotos.length}`);

writeFileSync(join(folder, "manifiesto.json"), JSON.stringify(manifest, null, 2));
console.log(`Respaldo listo en ${folder}`);
