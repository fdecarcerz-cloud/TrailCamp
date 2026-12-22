// Pruebas de los cálculos de gastos (lib/expenses.ts). Se corren con `npm test`.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import type { Expense, Participant } from "@/lib/types";
import { buildSummaryMessage, clp, computeTransfers, inTrash, sharesOf, summarize } from "@/lib/expenses";
import { buildExpensesWorkbook } from "@/lib/exportExpenses";

// ---------- Datos de prueba ----------

let nextId = 1;
const gasto = (e: Partial<Expense> & Pick<Expense, "amount" | "paid_by" | "split_between">): Expense => ({
  id: String(nextId++),
  trip_id: "1",
  description: "Gasto",
  ...e,
});
const pago = (de: string, a: string, amount: number, extra: Partial<Expense> = {}) =>
  gasto({ description: `Pago de ${de} a ${a}`, amount, paid_by: de, split_between: [a], is_settlement: true, ...extra });
const equipo = (...names: string[]): Participant[] =>
  names.map((name, i) => ({ id: String(i + 1), trip_id: "1", name, role: "Participante", status: "Confirmado" }));

const saldoDe = (people: ReturnType<typeof summarize>, name: string) => people.find((p) => p.name === name)!;
const casi = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} debería ser ${b}`);

// ---------- Cuánto le toca a cada uno ----------

describe("partes iguales", () => {
  test("divide en partes iguales", () => {
    assert.deepEqual(sharesOf(gasto({ amount: 30000, paid_by: "Ana", split_between: ["Ana", "Beto", "Caro"] })), {
      Ana: 10000,
      Beto: 10000,
      Caro: 10000,
    });
  });

  test("sin modo guardado también es partes iguales", () => {
    const s = sharesOf(gasto({ amount: 9000, paid_by: "Ana", split_between: ["Ana", "Beto"], split_mode: undefined }));
    assert.deepEqual(s, { Ana: 4500, Beto: 4500 });
  });

  test("$10.000 entre 3 guarda los decimales y suma exacto", () => {
    const s = sharesOf(gasto({ amount: 10000, paid_by: "Ana", split_between: ["Ana", "Beto", "Caro"] }));
    casi(s.Ana, 10000 / 3);
    casi(s.Ana + s.Beto + s.Caro, 10000);
  });

  test("sin personas no le toca nada a nadie", () => {
    assert.deepEqual(sharesOf(gasto({ amount: 5000, paid_by: "Ana", split_between: [] })), {});
  });

  test("una persona repetida recibe dos partes", () => {
    const s = sharesOf(gasto({ amount: 9000, paid_by: "Ana", split_between: ["Ana", "Beto", "Ana"] }));
    assert.deepEqual(s, { Ana: 6000, Beto: 3000 });
  });
});

describe("por partes", () => {
  test("reparte según el peso de cada uno", () => {
    const s = sharesOf(
      gasto({ amount: 30000, paid_by: "Ana", split_between: ["Ana", "Beto"], split_mode: "partes", split_values: [2, 1] })
    );
    assert.deepEqual(s, { Ana: 20000, Beto: 10000 });
  });

  test("admite medias partes", () => {
    const s = sharesOf(
      gasto({ amount: 3000, paid_by: "Ana", split_between: ["Ana", "Beto"], split_mode: "partes", split_values: [0.5, 1] })
    );
    assert.deepEqual(s, { Ana: 1000, Beto: 2000 });
  });

  test("una parte negativa cuenta como cero", () => {
    const s = sharesOf(
      gasto({ amount: 3000, paid_by: "Ana", split_between: ["Ana", "Beto"], split_mode: "partes", split_values: [-1, 1] })
    );
    assert.deepEqual(s, { Ana: 0, Beto: 3000 });
  });

  test("si las partes no calzan con las personas, se divide en partes iguales", () => {
    const s = sharesOf(
      gasto({ amount: 3000, paid_by: "Ana", split_between: ["Ana", "Beto"], split_mode: "partes", split_values: [2] })
    );
    assert.deepEqual(s, { Ana: 1500, Beto: 1500 });
  });
});

describe("montos exactos", () => {
  test("a cada uno le toca lo que se escribió", () => {
    const s = sharesOf(
      gasto({ amount: 30000, paid_by: "Ana", split_between: ["Ana", "Beto"], split_mode: "montos", split_values: [18000, 12000] })
    );
    assert.deepEqual(s, { Ana: 18000, Beto: 12000 });
  });

  test("si los montos no calzan con las personas, se divide en partes iguales", () => {
    const s = sharesOf(
      gasto({ amount: 30000, paid_by: "Ana", split_between: ["Ana", "Beto"], split_mode: "montos", split_values: [30000] })
    );
    assert.deepEqual(s, { Ana: 15000, Beto: 15000 });
  });
});

// ---------- Saldos ----------

describe("saldos", () => {
  test("lo que pagó menos lo que le toca", () => {
    const people = summarize(equipo("Ana", "Beto", "Caro"), [
      gasto({ amount: 30000, paid_by: "Ana", split_between: ["Ana", "Beto", "Caro"] }),
      gasto({ amount: 6000, paid_by: "Beto", split_between: ["Beto", "Caro"] }),
    ]);
    assert.deepEqual(saldoDe(people, "Ana"), { name: "Ana", paid: 30000, consumed: 10000, balance: 20000 });
    assert.deepEqual(saldoDe(people, "Beto"), { name: "Beto", paid: 6000, consumed: 13000, balance: -7000 });
    assert.deepEqual(saldoDe(people, "Caro"), { name: "Caro", paid: 0, consumed: 13000, balance: -13000 });
  });

  test("los saldos del grupo siempre suman cero", () => {
    const people = summarize(equipo("Ana", "Beto", "Caro"), [
      gasto({ amount: 10000, paid_by: "Ana", split_between: ["Ana", "Beto", "Caro"] }),
      gasto({ amount: 7777, paid_by: "Caro", split_between: ["Ana", "Beto"], split_mode: "partes", split_values: [3, 1] }),
      pago("Beto", "Ana", 1000),
    ]);
    casi(people.reduce((s, p) => s + p.balance, 0), 0);
  });

  test("un pago mueve el saldo pero no cuenta como gasto", () => {
    const people = summarize(equipo("Ana", "Beto"), [
      gasto({ amount: 10000, paid_by: "Ana", split_between: ["Ana", "Beto"] }),
      pago("Beto", "Ana", 5000),
    ]);
    assert.deepEqual(saldoDe(people, "Ana"), { name: "Ana", paid: 10000, consumed: 5000, balance: 0 });
    assert.deepEqual(saldoDe(people, "Beto"), { name: "Beto", paid: 0, consumed: 5000, balance: 0 });
  });

  test("alguien que no está en el equipo no aparece", () => {
    const people = summarize(equipo("Ana"), [gasto({ amount: 4000, paid_by: "Ana", split_between: ["Ana", "Zoe"] })]);
    assert.deepEqual(
      people.map((p) => p.name),
      ["Ana"]
    );
    assert.equal(saldoDe(people, "Ana").balance, 2000);
  });

  test("la gente sin gastos queda en cero", () => {
    const people = summarize(equipo("Ana", "Beto"), []);
    assert.deepEqual(saldoDe(people, "Beto"), { name: "Beto", paid: 0, consumed: 0, balance: 0 });
  });
});

// ---------- Papelera ----------

describe("papelera", () => {
  const borrado = gasto({ amount: 50000, paid_by: "Beto", split_between: ["Ana", "Beto"], deleted_at: "2026-12-01T10:00:00Z" });
  const vivo = gasto({ amount: 10000, paid_by: "Ana", split_between: ["Ana", "Beto"] });

  test("se reconoce lo que está en la papelera", () => {
    assert.equal(inTrash(borrado), true);
    assert.equal(inTrash(vivo), false);
  });

  test("lo de la papelera no cuenta en los saldos", () => {
    const people = summarize(equipo("Ana", "Beto"), [vivo, borrado].filter((e) => !inTrash(e)));
    assert.equal(saldoDe(people, "Ana").balance, 5000);
    assert.equal(saldoDe(people, "Beto").balance, -5000);
  });

  test("lo de la papelera no sale en el Excel", () => {
    const xlsx = buildExpensesWorkbook("Prueba", equipo("Ana", "Beto"), [
      { ...vivo, description: "Supermercado" },
      { ...borrado, description: "Gasto borrado" },
    ]);
    const hoja = leerZip(xlsx)["xl/worksheets/sheet1.xml"];
    assert.ok(hoja.includes("Supermercado"));
    assert.ok(!hoja.includes("Gasto borrado"));
  });
});

// ---------- Quién le paga a quién ----------

describe("quién le paga a quién", () => {
  test("el que más debe le paga al que más le deben", () => {
    const people = summarize(equipo("Ana", "Beto", "Caro"), [
      gasto({ amount: 30000, paid_by: "Ana", split_between: ["Ana", "Beto", "Caro"] }),
    ]);
    assert.deepEqual(computeTransfers(people), [
      { from: "Beto", to: "Ana", amount: 10000 },
      { from: "Caro", to: "Ana", amount: 10000 },
    ]);
  });

  test("una deuda se reparte entre dos acreedores", () => {
    const people = summarize(equipo("Ana", "Beto", "Caro"), [
      gasto({ amount: 20000, paid_by: "Ana", split_between: ["Caro"] }),
      gasto({ amount: 10000, paid_by: "Beto", split_between: ["Caro"] }),
    ]);
    assert.deepEqual(computeTransfers(people), [
      { from: "Caro", to: "Ana", amount: 20000 },
      { from: "Caro", to: "Beto", amount: 10000 },
    ]);
  });

  test("las diferencias de $1 por redondeo no generan deudas", () => {
    const people = summarize(equipo("Ana", "Beto", "Caro"), [
      gasto({ amount: 10000, paid_by: "Ana", split_between: ["Ana", "Beto", "Caro"] }),
      pago("Beto", "Ana", 3333),
      pago("Caro", "Ana", 3333),
    ]);
    assert.deepEqual(computeTransfers(people), []);
  });

  test("los montos se redondean a pesos", () => {
    const people = summarize(equipo("Ana", "Beto", "Caro"), [
      gasto({ amount: 10000, paid_by: "Ana", split_between: ["Ana", "Beto", "Caro"] }),
    ]);
    assert.deepEqual(computeTransfers(people), [
      { from: "Beto", to: "Ana", amount: 3333 },
      { from: "Caro", to: "Ana", amount: 3333 },
    ]);
  });

  test("un pago parcial deja el resto por pagar", () => {
    const people = summarize(equipo("Ana", "Beto"), [
      gasto({ amount: 20000, paid_by: "Ana", split_between: ["Ana", "Beto"] }),
      pago("Beto", "Ana", 4000),
    ]);
    assert.deepEqual(computeTransfers(people), [{ from: "Beto", to: "Ana", amount: 6000 }]);
  });

  test("pagar todo deja las cuentas a mano", () => {
    const people = summarize(equipo("Ana", "Beto"), [
      gasto({ amount: 20000, paid_by: "Ana", split_between: ["Ana", "Beto"] }),
      pago("Beto", "Ana", 4000),
      pago("Beto", "Ana", 6000),
    ]);
    assert.deepEqual(computeTransfers(people), []);
  });

  test("pagar de más da vuelta la deuda", () => {
    const people = summarize(equipo("Ana", "Beto"), [
      gasto({ amount: 20000, paid_by: "Ana", split_between: ["Ana", "Beto"] }),
      pago("Beto", "Ana", 15000),
    ]);
    assert.deepEqual(computeTransfers(people), [{ from: "Ana", to: "Beto", amount: 5000 }]);
  });

  test("un pago deshecho (en la papelera) vuelve a dejar la deuda", () => {
    const people = summarize(
      equipo("Ana", "Beto"),
      [
        gasto({ amount: 20000, paid_by: "Ana", split_between: ["Ana", "Beto"] }),
        pago("Beto", "Ana", 10000, { deleted_at: "2026-12-02T10:00:00Z" }),
      ].filter((e) => !inTrash(e))
    );
    assert.deepEqual(computeTransfers(people), [{ from: "Beto", to: "Ana", amount: 10000 }]);
  });
});

// ---------- Textos ----------

describe("textos", () => {
  test("formato de pesos chilenos", () => {
    assert.equal(clp(1234567), "$1.234.567");
    assert.equal(clp(-2500.4), "-$2.500");
    assert.equal(clp(0.4), "$0");
  });

  test("el resumen de WhatsApp lista quién le paga a quién", () => {
    const people = summarize(equipo("Ana", "Beto"), [gasto({ amount: 20000, paid_by: "Ana", split_between: ["Ana", "Beto"] })]);
    const texto = buildSummaryMessage({
      tripName: "Pucón",
      totalSpent: 20000,
      expenseCount: 1,
      people,
      transfers: computeTransfers(people),
      url: "https://trail-camp.vercel.app",
    });
    assert.ok(texto.includes('Cuentas de "Pucón"'));
    assert.ok(texto.includes("Total gastado: $20.000 (1 gasto)"));
    assert.ok(texto.includes("• Beto → Ana: $10.000"));
  });
});

// Lee los archivos de un .xlsx (un zip) para revisar su contenido
function leerZip(data: Uint8Array): Record<string, string> {
  const files: Record<string, string> = {};
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let pos = 0;
  while (view.getUint32(pos, true) === 0x04034b50) {
    const method = view.getUint16(pos + 8, true);
    const size = view.getUint32(pos + 18, true);
    const nameLength = view.getUint16(pos + 26, true);
    const extra = view.getUint16(pos + 28, true);
    const name = new TextDecoder().decode(data.subarray(pos + 30, pos + 30 + nameLength));
    const start = pos + 30 + nameLength + extra;
    const raw = data.subarray(start, start + size);
    files[name] = new TextDecoder().decode(method === 8 ? inflateRawSync(raw) : raw);
    pos = start + size;
  }
  return files;
}
