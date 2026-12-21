import type { Expense, Participant } from "@/lib/types";
import { todayISO } from "@/lib/dates";
import { categoryOf, expenseDate, inTrash, sharesOf, summarize } from "@/lib/expenses";

// Exporta los gastos a un CSV que Excel en español abre directo: separado por ";" y con la
// marca UTF-8 al inicio, sin la cual Excel muestra mal las tildes.

type Cell = string | number;

const BOM = "\uFEFF";

function toCell(value: Cell): string {
  // Pesos sin decimales ni símbolo, para que Excel los tome como números
  if (typeof value === "number") return String(Math.round(value));
  let text = value.replace(/\s+/g, " ").trim();
  // Un texto que parte así se ejecutaría como fórmula al abrir el archivo
  if (/^[=+\-@]/.test(text)) text = "'" + text;
  return /[;"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// Los gastos (con lo que le toca a cada persona), el resumen por persona y los pagos.
// Lo de la papelera no se incluye.
export function buildExpensesCsv(tripName: string, participants: Participant[], expenses: Expense[]): string {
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
  const people = summarize(names.map((name) => ({ name })), active);

  const rows: Cell[][] = [
    [`Gastos de ${tripName}`],
    [`Exportado el ${todayISO()} desde TrailCamp. Montos en pesos chilenos, sin decimales.`],
    [],
    ["GASTOS"],
    ["Fecha", "Descripción", "Categoría", "Pagó", "Monto", ...names.map((n) => `Le toca a ${n}`)],
    ...spent.map((e) => {
      const shares = sharesOf(e);
      return [
        expenseDate(e),
        e.description ?? "",
        categoryOf(e),
        e.paid_by,
        Number(e.amount) || 0,
        ...names.map((n) => shares[n] ?? 0),
      ];
    }),
    ["Total", "", "", "", spent.reduce((sum, e) => sum + (Number(e.amount) || 0), 0), ...people.map((p) => p.consumed)],
    [],
    ["RESUMEN POR PERSONA"],
    ["Persona", "Pagó en gastos", "Le correspondía", "Pagos que hizo", "Pagos que recibió", "Saldo", "Estado"],
    ...people.map((p) => {
      const sent = payments.filter((e) => e.paid_by === p.name).reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      const received = payments.reduce((sum, e) => sum + (sharesOf(e)[p.name] ?? 0), 0);
      // Igual que en la pantalla: $1 de diferencia es redondeo
      const balance = Math.abs(Math.round(p.balance)) <= 1 ? 0 : p.balance;
      return [p.name, p.paid, p.consumed, sent, received, balance, balance === 0 ? "A mano" : balance > 0 ? "Le deben" : "Debe"];
    }),
    [],
    ["PAGOS REALIZADOS"],
    ...(payments.length === 0
      ? [["No hay pagos registrados."]]
      : [
          ["Fecha", "Quién pagó", "Quién recibió", "Monto"],
          ...payments.map((e) => [expenseDate(e), e.paid_by, Object.keys(sharesOf(e)).join(", "), Number(e.amount) || 0]),
        ]),
  ];
  return BOM + rows.map((row) => row.map(toCell).join(";")).join("\r\n") + "\r\n";
}

// Descarga el archivo. En iPhone se abre el menú de compartir (Guardar en Archivos, Excel,
// WhatsApp…), porque la app instalada en el inicio no puede descargar.
export async function saveExpensesCsv(tripName: string, csv: string): Promise<void> {
  const safeName = tripName.replace(/[\\/:*?"<>|\s]+/g, " ").trim().slice(0, 80);
  const file = new File([csv], `Gastos - ${safeName || "viaje"}.csv`, { type: "text/csv" });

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
