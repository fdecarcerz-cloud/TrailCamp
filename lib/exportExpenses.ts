import type { Expense, Participant } from "@/lib/types";
import { todayISO } from "@/lib/dates";
import { categoryOf, clp, expenseDate, inTrash, sharesOf, summarize } from "@/lib/expenses";
import { S, type XCell, buildXlsx, colName, excelDate } from "@/lib/xlsx";

// Exporta los gastos a una planilla de Excel con formato: los gastos (con lo que le toca a
// cada persona), el resumen por persona y los pagos. Lo de la papelera no se incluye.
// Los montos se guardan exactos y se muestran sin decimales, así los totales calzan con la app.

const amountOf = (e: Expense) => Number(e.amount) || 0;

export function buildExpensesWorkbook(tripName: string, participants: Participant[], expenses: Expense[]) {
  const active = expenses
    .filter((e) => !inTrash(e))
    .sort((a, b) => expenseDate(a).localeCompare(expenseDate(b)) || Number(a.id) - Number(b.id));
  const spent = active.filter((e) => !e.is_settlement);
  const payments = active.filter((e) => e.is_settlement);

  // El equipo y, por si acaso, cualquier nombre que aparezca en un gasto y ya no esté en él
  const names = [
    ...new Set([
      ...participants.map((p) => p.name),
      ...active.flatMap((e) => [e.paid_by, ...Object.keys(sharesOf(e))]),
    ]),
  ].filter(Boolean);
  const people = summarize(
    names.map((name) => ({ name })),
    active
  );

  const text = (v: string, s: number = S.text): XCell => ({ v, s });
  const money = (v: number, s: number = S.money): XCell => ({ v, s });
  const date = (iso: string): XCell => {
    const serial = excelDate(iso);
    return serial === null ? text(iso) : { v: serial, s: S.date };
  };

  const rows: XCell[][] = [];
  const heights: Record<number, number> = {};
  const merges: string[] = [];
  const add = (cells: XCell[], height?: number) => {
    if (height) heights[rows.length] = height;
    rows.push(cells);
  };
  // Los títulos de las columnas de montos van a la derecha, como los montos
  const header = (labels: string[], firstNumeric: number, lastNumeric = labels.length - 1) =>
    add(
      labels.map((v, i) => ({ v, s: i > lastNumeric ? S.headIndent : i >= firstNumeric ? S.headNum : S.head })),
      20
    );

  const today = todayISO().split("-").reverse().join("-");
  add([text(`Gastos de ${tripName}`, S.title)], 26);
  add([text(`Exportado desde TrailCamp el ${today}. Montos en pesos chilenos.`, S.subtitle)]);
  add([]);

  // ---------- Gastos ----------
  add([text("Gastos", S.section)], 20);
  if (spent.length === 0) {
    add([text("No hay gastos registrados.", S.subtitle)]);
  } else {
    // Sobre las columnas de cada persona, un título que las agrupa
    const fixed = ["Fecha", "Descripción", "Categoría", "Pagó", "Monto"];
    const groupRow = rows.length;
    add(
      [
        ...fixed.map(() => text("", S.head)),
        ...names.map((_, i) => text(i === 0 ? "Le toca a cada uno" : "", S.headCenter)),
      ],
      18
    );
    if (names.length > 1) merges.push(`${colName(fixed.length)}${groupRow + 1}:${colName(fixed.length + names.length - 1)}${groupRow + 1}`);
    header([...fixed, ...names], 4);

    const first = rows.length + 1; // fila de Excel del primer gasto
    for (const e of spent) {
      const shares = sharesOf(e);
      add([
        date(expenseDate(e)),
        text(e.description ?? "", S.wrap),
        text(categoryOf(e)),
        text(e.paid_by),
        money(amountOf(e)),
        ...names.map((n) => money(shares[n] ?? 0)),
      ]);
    }
    const last = rows.length;
    // Los totales quedan como fórmulas, por si alguien agrega filas a mano
    const sum = (col: number, value: number): XCell => ({
      v: value,
      s: S.totalMoney,
      f: `SUM(${colName(col)}${first}:${colName(col)}${last})`,
    });
    add(
      [
        text("Total", S.totalLabel),
        text("", S.totalLabel),
        text("", S.totalLabel),
        text("", S.totalLabel),
        sum(4, spent.reduce((n, e) => n + amountOf(e), 0)),
        ...people.map((p, i) => sum(5 + i, p.consumed)),
      ],
      20
    );
  }
  add([]);

  // ---------- Resumen por persona ----------
  add([text("Resumen por persona", S.section)], 20);
  header(["Persona", "Pagó en gastos", "Le correspondía", "Pagos que hizo", "Pagos que recibió", "Saldo", "Estado"], 1, 5);
  for (const p of people) {
    const sent = payments.filter((e) => e.paid_by === p.name).reduce((n, e) => n + amountOf(e), 0);
    const received = payments.reduce((n, e) => n + (sharesOf(e)[p.name] ?? 0), 0);
    // Igual que en la pantalla: $1 de diferencia es redondeo
    const balance = Math.abs(Math.round(p.balance)) <= 1 ? 0 : p.balance;
    add([
      text(p.name),
      money(p.paid),
      money(p.consumed),
      money(sent),
      money(received),
      money(balance, S.balance),
      balance === 0 ? text("A mano", S.even) : balance > 0 ? text("Le deben", S.owed) : text("Debe", S.owes),
    ]);
  }
  add([text("Saldo = lo que pagó − lo que le correspondía + los pagos que hizo − los que recibió.", S.subtitle)]);
  add([]);

  // ---------- Pagos ----------
  add([text("Pagos realizados", S.section)], 20);
  if (payments.length === 0) {
    add([text("No hay pagos registrados.", S.subtitle)]);
  } else {
    header(["Fecha", "Quién pagó", "Quién recibió", "Monto"], 3);
    for (const e of payments) {
      add([date(expenseDate(e)), text(e.paid_by), text(Object.keys(sharesOf(e)).join(", ")), money(amountOf(e))]);
    }
  }

  // Ancho de cada columna según lo más largo que tenga (sin contar títulos ni notas)
  const free: number[] = [S.title, S.subtitle, S.section, S.headCenter];
  const indent: number[] = [S.owes, S.owed, S.even, S.headIndent];
  const widths: number[] = [];
  rows.forEach((row) =>
    row.forEach((c, i) => {
      if (!c || free.includes(c.s ?? 0)) return;
      const len = c.s === S.date ? 10 : typeof c.v === "number" ? clp(c.v).length : c.v.length;
      widths[i] = Math.max(widths[i] ?? 0, len + (indent.includes(c.s ?? 0) ? 2 : 0));
    })
  );
  const cols = Array.from({ length: Math.max(widths.length, 1) }, (_, i) =>
    Math.min(Math.max((widths[i] ?? 0) + 3, 10), 42)
  );

  return buildXlsx({ name: "Gastos", rows, widths: cols, heights, merges });
}

// Descarga la planilla. En iPhone se abre el menú de compartir (Guardar en Archivos, Excel,
// WhatsApp…), porque la app instalada en el inicio no puede descargar.
export async function exportExpenses(tripName: string, participants: Participant[], expenses: Expense[]) {
  const safeName = tripName.replace(/[\\/:*?"<>|\s]+/g, " ").trim().slice(0, 80);
  const file = new File([buildExpensesWorkbook(tripName, participants, expenses)], `Gastos - ${safeName || "viaje"}.xlsx`, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

  if (/iphone|ipad|ipod/i.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return; // cerró el menú
    }
  }

  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
