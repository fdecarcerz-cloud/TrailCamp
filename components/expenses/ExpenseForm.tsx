"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Expense, Participant } from "@/lib/types";
import { ReceiptThumb } from "@/components/expenses/Receipt";
import {
  CATEGORIES,
  CATEGORY_INFO,
  type Category,
  type SplitMode,
  SPLIT_LABELS,
  CONFIRM_ABOVE,
  MAX_EXPENSE,
  categoryOf,
  clp,
  expenseDate,
  guessCategory,
} from "@/lib/expenses";
import { todayISO } from "@/lib/dates";

export interface ExpenseDraft {
  description: string;
  amount: number;
  paid_by: string;
  split_between: string[];
  split_mode: SplitMode;
  split_values: number[] | null;
  category: Category;
  expense_date: string; // "AAAA-MM-DD"
  notes: string | null;
  // Foto de la boleta: una nueva para subir, o quitar la que había (si no, queda igual)
  photo: File | null;
  removePhoto: boolean;
}

interface ExpenseFormProps {
  participants: Participant[];
  // Marcaron "No voy": en un gasto nuevo parten sin marcar
  notGoing?: string[];
  initial?: Expense;
  saving: boolean;
  submitLabel: string;
  onSubmit: (draft: ExpenseDraft) => void;
  onCancel?: () => void;
  // Sin recuadro propio (dentro de una ventana que ya lo tiene)
  bare?: boolean;
}

const inputClass =
  "w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-emerald-500";

// Formulario de gasto estilo Tricount: partes iguales, por partes (2 y 1) o montos exactos
export default function ExpenseForm({
  participants,
  notGoing = [],
  initial,
  saving,
  submitLabel,
  onSubmit,
  onCancel,
  bare = false,
}: ExpenseFormProps) {
  const names = participants.map((p) => p.name);

  // Valores iniciales: al editar se reconstruye la división guardada
  const initialValues = (): Record<string, string> => {
    const out: Record<string, string> = {};
    const people = initial?.split_between ?? [];
    const values = initial?.split_values ?? null;
    people.forEach((p, i) => (out[p] = values ? String(values[i] ?? "") : "1"));
    return out;
  };

  const [description, setDescription] = useState(initial?.description ?? "");
  const [amount, setAmount] = useState<string>(initial ? String(initial.amount) : "");
  const [paidBy, setPaidBy] = useState(initial?.paid_by ?? "");
  const [date, setDate] = useState(() => (initial && expenseDate(initial)) || todayISO());
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [mode, setMode] = useState<SplitMode>(initial?.split_mode ?? "igual");
  const [included, setIncluded] = useState<string[]>(
    initial ? initial.split_between.filter((n) => names.includes(n)) : names.filter((n) => !notGoing.includes(n))
  );
  const [values, setValues] = useState<Record<string, string>>(initialValues);
  // null = la categoría se deduce sola de la descripción
  const [categoryOverride, setCategoryOverride] = useState<Category | null>(
    initial?.category ? categoryOf(initial) : null
  );
  const [pickingCategory, setPickingCategory] = useState(false);
  const [error, setError] = useState("");

  // Foto opcional de la boleta
  const [photo, setPhoto] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const photoPreview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
  }, [photoPreview]);
  const savedPhoto = !photo && !removePhoto ? (initial?.receipt_path ?? null) : null;

  const total = Number(amount) || 0;
  const category = categoryOverride ?? guessCategory(description);
  const ordered = names.filter((n) => included.includes(n));

  const valueOf = (name: string) => {
    const raw = values[name];
    if (raw === undefined || raw === "") return mode === "partes" ? 1 : 0;
    return Number(raw) || 0;
  };

  // Vista previa de cuánto le toca a cada uno
  const preview: Record<string, number> = {};
  if (mode === "montos") {
    ordered.forEach((n) => (preview[n] = valueOf(n)));
  } else {
    const weights = ordered.map((n) => (mode === "partes" ? Math.max(0, valueOf(n)) : 1));
    const sum = weights.reduce((a, b) => a + b, 0) || 1;
    ordered.forEach((n, i) => (preview[n] = (total * weights[i]) / sum));
  }
  const assigned = ordered.reduce((a, n) => a + (preview[n] || 0), 0);
  const remaining = Math.round(total - assigned);

  const toggle = (name: string) =>
    setIncluded((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!description.trim() || total <= 0 || !paidBy || !date) {
      setError("Completa la descripción, el monto, la fecha y quién pagó.");
      return;
    }
    if (Math.round(total) > MAX_EXPENSE) {
      setError(`El monto máximo de un gasto es ${clp(MAX_EXPENSE)}.`);
      return;
    }
    if (ordered.length === 0) {
      setError("Marca al menos a una persona en el gasto.");
      return;
    }
    if (mode === "partes" && ordered.every((n) => valueOf(n) <= 0)) {
      setError("Pon al menos 1 parte a alguien.");
      return;
    }
    if (mode === "montos" && remaining !== 0) {
      setError(
        remaining > 0
          ? `Faltan ${clp(remaining)} por repartir.`
          : `Te pasaste por ${clp(-remaining)}: la suma es mayor que el gasto.`
      );
      return;
    }
    // Un monto alto se confirma (al editar, solo si cambió), por si sobra un cero
    if (
      Math.round(total) > CONFIRM_ABOVE &&
      Math.round(total) !== Math.round(Number(initial?.amount) || 0) &&
      !confirm(`¿El gasto es de ${clp(total)}? Revisa que no sobre un cero.`)
    ) {
      return;
    }
    // Quien queda con 0 partes o $0 no participa del gasto
    const people = mode === "igual" ? ordered : ordered.filter((n) => valueOf(n) > 0);
    onSubmit({
      description: description.trim(),
      amount: Math.round(total),
      paid_by: paidBy,
      split_between: people,
      split_mode: mode,
      split_values: mode === "igual" ? null : people.map(valueOf),
      category,
      expense_date: date,
      notes: notes.trim() || null,
      photo,
      removePhoto: removePhoto && !photo,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`space-y-4 text-xs ${bare ? "" : "bg-slate-950/60 border border-slate-800 p-4 rounded-xl"}`}
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <label className="text-slate-400 block mb-1">Descripción</label>
          <input
            type="text"
            required
            placeholder="Ej: Bencina, Supermercado"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClass}
          />
          <div className="mt-1 text-[11px] text-slate-500">
            Categoría:{" "}
            {pickingCategory ? (
              <select
                autoFocus
                value={category}
                onChange={(e) => {
                  setCategoryOverride(e.target.value as Category);
                  setPickingCategory(false);
                }}
                onBlur={() => setPickingCategory(false)}
                className="bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-slate-200"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_INFO[c].emoji} {c}
                  </option>
                ))}
              </select>
            ) : (
              <button
                type="button"
                onClick={() => setPickingCategory(true)}
                className="text-slate-300 hover:text-emerald-300 underline decoration-dotted"
                title="Cambiar categoría"
              >
                {CATEGORY_INFO[category].emoji} {category}
              </button>
            )}
          </div>
        </div>

        <div className="min-w-0">
          <label className="text-slate-400 block mb-1">Monto ($)</label>
          <input
            type="number"
            required
            min={1}
            inputMode="numeric"
            placeholder="Ej: 30000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={inputClass}
          />
        </div>

        <div className="min-w-0">
          <label className="text-slate-400 block mb-1">Fecha</label>
          <input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            onClick={(e) => e.currentTarget.showPicker?.()}
            className={`${inputClass} [color-scheme:dark] cursor-pointer`}
          />
        </div>

        <div className="col-span-2">
          <label className="text-slate-400 block mb-1">¿Quién pagó?</label>
          <select required value={paidBy} onChange={(e) => setPaidBy(e.target.value)} className={inputClass}>
            <option value="">Seleccionar...</option>
            {participants.map((p) => (
              <option key={p.id} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-slate-400">¿Cómo se divide?</span>
          <div className="grid grid-cols-3 gap-1 bg-slate-900 p-1 rounded-lg border border-slate-800">
            {(Object.keys(SPLIT_LABELS) as SplitMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap ${
                  mode === m ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                {SPLIT_LABELS[m]}
              </button>
            ))}
          </div>
        </div>

        {participants.length === 0 ? (
          <p className="text-slate-600 italic">Agrega integrantes en &quot;Equipo&quot; para poder dividir gastos.</p>
        ) : (
          <div className="border border-slate-800 rounded-lg divide-y divide-slate-800">
            {participants.map((p) => {
              const on = included.includes(p.name);
              return (
                <div key={p.id} className={`flex items-center gap-2 px-3 py-2 ${on ? "" : "opacity-50"}`}>
                  <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => toggle(p.name)}
                      className="accent-emerald-500 w-4 h-4 shrink-0"
                    />
                    <span className="truncate text-slate-200">{p.name}</span>
                    {notGoing.includes(p.name) && <span className="text-[10px] text-slate-500 shrink-0">no va</span>}
                  </label>
                  {on && mode !== "igual" && (
                    <div className="flex items-center gap-1 shrink-0">
                      {mode === "montos" && <span className="text-slate-500">$</span>}
                      <input
                        type="number"
                        min={0}
                        step={mode === "partes" ? 0.5 : 1}
                        inputMode="decimal"
                        value={values[p.name] ?? (mode === "partes" ? "1" : "")}
                        onChange={(e) => setValues((v) => ({ ...v, [p.name]: e.target.value }))}
                        className="w-20 bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-right text-white"
                        aria-label={mode === "partes" ? `Partes de ${p.name}` : `Monto de ${p.name}`}
                      />
                      {mode === "partes" && <span className="hidden sm:inline text-slate-500">partes</span>}
                    </div>
                  )}
                  <span className="w-[4.5rem] text-right font-mono text-slate-400 shrink-0">
                    {on ? clp(preview[p.name] || 0) : "no va"}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {mode === "montos" && total > 0 && remaining !== 0 && (
          <p className={remaining > 0 ? "text-amber-400" : "text-rose-400"}>
            {remaining > 0 ? `Faltan ${clp(remaining)} por repartir` : `Sobran ${clp(-remaining)}`}
          </p>
        )}
      </div>

      <div>
        <label className="text-slate-400 block mb-1">Nota (opcional)</label>
        <textarea
          rows={2}
          maxLength={500}
          placeholder="Ej: incluye la leña y el hielo; se pagó con tarjeta"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className={`${inputClass} resize-y`}
        />
      </div>

      <div className="space-y-1.5">
        <span className="text-slate-400 block">Foto de la boleta (opcional)</span>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              setPhoto(file);
              setRemovePhoto(false);
            }
            e.target.value = ""; // para poder elegir la misma foto otra vez
          }}
        />
        {photoPreview || savedPhoto ? (
          <div className="flex items-center gap-3">
            <ReceiptThumb src={photoPreview ?? undefined} path={savedPhoto} />
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className="text-slate-300 hover:text-white"
            >
              Cambiar
            </button>
            <button
              type="button"
              onClick={() => {
                setPhoto(null);
                setRemovePhoto(true);
              }}
              className="text-slate-500 hover:text-rose-400"
            >
              Quitar
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="px-3 py-2 rounded-lg border border-dashed border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white"
          >
            📷 Agregar foto
          </button>
        )}
      </div>

      {error && <p className="text-rose-400">{error}</p>}

      <div className="flex justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-2 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700"
          >
            Cancelar
          </button>
        )}
        <button
          type="submit"
          disabled={saving}
          className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-2 px-4 rounded-lg transition-colors disabled:opacity-50"
        >
          {saving ? "Guardando..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
