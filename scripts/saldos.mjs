// Guarda o compara el total de cada viaje y el saldo de cada persona (supabase/consultas/saldos.sql).
// Solo lee la base.
//   node scripts/saldos.mjs guardar <archivo.json> [proyecto]
//   node scripts/saldos.mjs comparar <antes.json> [proyecto]   → compara con la base de ahora
// El resultado tiene nombres y montos: guárdalo junto a los respaldos, no en el proyecto.

import { readFileSync, writeFileSync } from "node:fs";
import { PRODUCCION, checkSafeFolder, query } from "./supabase-cli.mjs";

const [mode, file, ref = PRODUCCION] = process.argv.slice(2);
if (!["guardar", "comparar"].includes(mode) || !file) {
  console.error("Uso: node scripts/saldos.mjs guardar|comparar <archivo.json> [proyecto]");
  process.exit(1);
}

const now = query(ref, readFileSync("supabase/consultas/saldos.sql", "utf8"));

if (mode === "guardar") {
  checkSafeFolder(file);
  writeFileSync(file, JSON.stringify(now, null, 1));
  const people = now.reduce((n, t) => n + t.personas.length, 0);
  console.log(`Guardado: ${now.length} viajes y ${people} personas en ${file}`);
} else {
  const before = JSON.parse(readFileSync(file, "utf8"));
  const differences = compare(before, now);
  if (differences.length === 0) {
    console.log(`IDÉNTICOS: ${before.length} viajes, mismos totales y mismos saldos.`);
  } else {
    console.log(`HAY ${differences.length} DIFERENCIAS:`);
    differences.forEach((d) => console.log("  " + d));
    process.exit(2);
  }
}

// Compara por viaje y por persona (identificador de su tarjeta). Tolera menos de $0,01 por redondeo.
function compare(before, after) {
  const out = [];
  const near = (a, b) => Math.abs(Number(a) - Number(b)) < 0.01;
  const afterTrips = new Map(after.map((t) => [t.viaje, t]));
  for (const t of before) {
    const a = afterTrips.get(t.viaje);
    if (!a) {
      out.push(`viaje ${t.viaje}: ya no está`);
      continue;
    }
    if (!near(t.total_gastado, a.total_gastado)) out.push(`viaje ${t.viaje}: total ${t.total_gastado} → ${a.total_gastado}`);
    const people = new Map(a.personas.map((p) => [p.participante, p]));
    for (const p of t.personas) {
      const q = people.get(p.participante);
      if (!q) {
        out.push(`viaje ${t.viaje}, persona ${p.participante}: ya no está`);
        continue;
      }
      for (const k of ["pago", "le_toca", "saldo"]) {
        if (!near(p[k], q[k])) out.push(`viaje ${t.viaje}, persona ${p.participante}: ${k} ${p[k]} → ${q[k]}`);
      }
    }
  }
  return out;
}
