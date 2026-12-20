"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Participant } from "@/lib/types";
import { frequentContacts, type Contact } from "@/lib/contacts";
import { useApp } from "@/components/app/AppProvider";

// Van primero quienes estuvieron en más de tus viajes (lib/contacts.ts); los demás, con "Ver todos"
const SHOWN = 6;

// Gente de tus otros viajes. tripId es el viaje que se arma (null si aún no existe) y current, su
// equipo tal como se ve ahora: así quien se acaba de sumar desaparece de la lista al tiro.
export function useFrequentContacts(tripId: string | null, current: Participant[], takenNames: string[]) {
  const { userId, email, trips } = useApp();
  const [others, setOthers] = useState<Participant[]>([]);

  useEffect(() => {
    const ids = trips.map((t) => t.id).filter((id) => String(id) !== String(tripId));
    if (ids.length === 0) return;
    supabase
      .from("participants")
      .select("*")
      .in("trip_id", ids)
      .then(({ data }) => setOthers(data ?? []));
  }, [trips, tripId]);

  const taken = takenNames.join("\n");
  return useMemo(
    () =>
      frequentContacts({
        all: [...others, ...current],
        tripId,
        takenNames: taken ? taken.split("\n") : [],
        userId,
        email,
      }),
    [others, current, tripId, taken, userId, email]
  );
}

// Chips con los contactos. onToggle recibe el que se tocó; isOn dice cuáles se ven marcados.
export function ContactChips({
  contacts,
  isOn,
  onToggle,
}: {
  contacts: Contact[];
  isOn: (c: Contact) => boolean;
  onToggle: (c: Contact) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? contacts : contacts.slice(0, SHOWN);

  return (
    <div className="flex flex-wrap gap-1.5">
      {visible.map((c) => {
        const on = isOn(c);
        return (
          <button
            key={c.key}
            type="button"
            onClick={() => onToggle(c)}
            aria-pressed={on}
            className={`px-2.5 py-1 rounded-full border transition-colors ${
              on
                ? "bg-emerald-600 border-emerald-500 text-white"
                : "bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-500"
            }`}
          >
            {on ? "✓ " : ""}
            {c.name}
            {c.trips > 1 && <span className={on ? "text-emerald-100" : "text-slate-500"}> · {c.trips}</span>}
          </button>
        );
      })}
      {contacts.length > SHOWN && (
        <button
          type="button"
          onClick={() => setShowAll(!showAll)}
          className="px-2.5 py-1 text-slate-400 hover:text-slate-200"
        >
          {showAll ? "Ver menos" : `Ver todos (${contacts.length})`}
        </button>
      )}
    </div>
  );
}

const NO_ONE: Participant[] = [];

// Para armar el grupo de un viaje nuevo marcando nombres.
// Avisa a quién se marcó; el viaje nuevo los suma al equipo al crearse.
export default function FrequentContacts({ onChange }: { onChange: (chosen: Contact[]) => void }) {
  const { displayName } = useApp();
  // El creador entra como Organizador con su nombre: nadie más puede usarlo
  const contacts = useFrequentContacts(null, NO_ONE, [displayName]);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  if (contacts.length === 0) return null;

  const toggle = (c: Contact) => {
    const next = new Set(selected);
    if (next.has(c.key)) next.delete(c.key);
    else next.add(c.key);
    setSelected(next);
    onChange(contacts.filter((x) => next.has(x.key)));
  };

  return (
    <div className="space-y-2">
      <div>
        <span className="block text-slate-400 font-medium">¿Quiénes van?</span>
        <p className="text-[11px] text-slate-500">
          Marca a gente de tus otros viajes. A los demás los sumas después en Equipo. Quienes tienen
          correo verán todo el viaje apenas entren.
        </p>
      </div>
      <ContactChips contacts={contacts} isOn={(c) => selected.has(c.key)} onToggle={toggle} />
    </div>
  );
}
