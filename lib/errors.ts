// Reglas de la base que la app también revisa antes, por si llega una versión antigua de la app
const RULES: [string, string][] = [
  ["expenses_monto_valido", "El monto de un gasto va de $1 a $1.000.000 (un pago, hasta $100.000.000)."],
  ["gear_cantidad_valida", "La cantidad va de 1 a 999."],
];

// Texto de un error atrapado en un catch (de Supabase o de cualquier otro lado)
export function errorMessage(err: unknown, fallback = "Error desconocido"): string {
  let message = "";
  if (err instanceof Error) message = err.message;
  else if (err && typeof err === "object" && "message" in err && typeof err.message === "string") message = err.message;
  if (!message) return fallback;
  return RULES.find(([rule]) => message.includes(rule))?.[1] ?? message;
}
