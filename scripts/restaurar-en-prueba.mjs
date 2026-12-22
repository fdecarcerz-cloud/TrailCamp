// Restaura un respaldo (scripts/respaldo.mjs) en la base de PRUEBA: estructura, datos, cuentas
// y fotos de boletas. Al final compara los conteos y los saldos con los del respaldo.
// Uso: node scripts/restaurar-en-prueba.mjs <carpeta-del-respaldo> <proyecto-de-prueba>
// Nunca escribe en la base real: se niega si el proyecto no se llama "trailcamp-pruebas".

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PRODUCCION, TABLES, projectName, projectUrl, query, serviceKey } from "./supabase-cli.mjs";

const [folder, ref] = process.argv.slice(2);
if (!folder || !ref) {
  console.error("Uso: node scripts/restaurar-en-prueba.mjs <carpeta-del-respaldo> <proyecto-de-prueba>");
  process.exit(1);
}
if (ref === PRODUCCION || projectName(ref) !== "trailcamp-pruebas") {
  throw new Error("Solo se restaura en el proyecto de prueba (trailcamp-pruebas).");
}
const manifest = JSON.parse(readFileSync(join(folder, "manifiesto.json"), "utf8"));

const [{ n }] = query(ref, "select count(*)::int as n from information_schema.tables where table_schema = 'public';");
if (n > 0) throw new Error("La base de prueba no está vacía. Vacíala antes de restaurar.");

// 1. Estructura: tablas, funciones, reglas, permisos, tiempo real y el espacio de las boletas
console.log("Estructura...");
// Las funciones se revisan al usarlas, no al crearlas: algunas nombran cosas que se crean más abajo
query(ref, "set check_function_bodies = off;\n" + readFileSync(join(folder, "estructura_actual.sql"), "utf8"), { write: true });

// 2. Datos, en una sola transacción. Los automatismos de la base se apagan mientras tanto,
//    para que no cambien nada (quién lo creó, links nuevos, historial de gastos).
console.log("Datos...");
const tag = `$r${Date.now()}$`;
const statements = ["begin;", "set local session_replication_role = replica;"];
for (const table of TABLES.filter((t) => !t.startsWith("storage."))) {
  const rows = readFileSync(join(folder, "datos", `${table}.json`), "utf8");
  if (rows.includes(tag)) throw new Error("Los datos contienen el separador; vuelve a intentar.");
  const [schema, name] = table.split(".");
  const cols = query(
    ref,
    `select string_agg(quote_ident(column_name), ', ' order by ordinal_position) as cols
     from information_schema.columns
     where table_schema = '${schema}' and table_name = '${name}' and is_generated = 'NEVER';`
  )[0].cols;
  statements.push(`insert into ${table} (${cols}) select ${cols} from json_populate_recordset(null::${table}, ${tag}${rows}${tag}::json);`);
}
// Los números de las tablas siguen desde el más alto restaurado
for (const table of ["trips", "participants", "gear", "carpools", "expenses"]) {
  statements.push(
    `select setval(pg_get_serial_sequence('public.${table}', 'id'), greatest((select max(id) from public.${table}), 1));`
  );
}
statements.push("commit;");
query(ref, statements.join("\n"), { write: true });

// 3. Fotos de boletas
const key = serviceKey(ref);
for (const photo of manifest.fotos) {
  const res = await fetch(`${projectUrl(ref)}/storage/v1/object/boletas/${photo.name}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": photo.type ?? "image/jpeg" },
    body: readFileSync(join(folder, "fotos", photo.name)),
  });
  if (!res.ok) throw new Error(`No se pudo subir la foto ${photo.name}: ${res.status} ${await res.text()}`);
}
console.log(`Fotos: ${manifest.fotos.length}`);

// 4. Comprobar: mismas filas por tabla y mismos saldos
let ok = true;
for (const table of TABLES) {
  const [{ n: count }] = query(ref, `select count(*)::int as n from ${table};`);
  const expected = manifest.tablas[table];
  const same = count === expected;
  if (!same) ok = false;
  console.log(`${same ? "OK " : "MAL"} ${table}: ${count} (respaldo: ${expected})`);
}
if (existsSync(join(folder, "saldos.json"))) {
  const r = spawnSync(process.execPath, ["scripts/saldos.mjs", "comparar", join(folder, "saldos.json"), ref], {
    stdio: "inherit",
  });
  if (r.status !== 0) ok = false;
}
console.log(ok ? "Restauración comprobada." : "La restauración tiene diferencias.");
process.exit(ok ? 0 : 1);
