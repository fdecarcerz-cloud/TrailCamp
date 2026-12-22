# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Product

TrailCamp organizes camping trips and getaways: a home screen with the user's trips, a packing list (gear), carpool to organize cars, and Tricount-style shared expenses.

Deployed on Vercel from GitHub: pushing to `main` goes to production, so run `npm run build` before pushing and never push without the user's OK.

- The Vercel project is `trail-camp` (https://trail-camp.vercel.app). The folder is linked (`.vercel/`) and the CLI is used via `npx vercel` (network, so the sandbox must be disabled).
- Check deploys with `npx vercel ls trail-camp` and logs with `npx vercel inspect <url> --logs`.
- The Supabase env vars live in Vercel for Production and Preview.
- `vercel link` and `vercel env pull` rewrite `.env.local`, so check the Supabase keys survive afterwards.

## Commands

- `npm run dev`: dev server at http://localhost:3000
- `npm run build`: production build. It also runs the TypeScript type check, so run it to catch type errors. Type drift between components and the shared interfaces has broken production builds before.
- `npm run lint`: ESLint 9 flat config (`eslint-config-next` core-web-vitals + typescript)

There is no test framework configured.

## Stack

Next.js 16 (App Router) + React 19, Tailwind CSS v4 (via `@tailwindcss/postcss`), and Supabase (`@supabase/supabase-js`) as the only backend. There are no API routes, server actions or server components that touch data. Everything runs client-side against Supabase with the anon key.

Env vars (in `.env.local`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`. The client lives in `lib/supabase.ts`.

## Database (Supabase)

Project ref: `eysvljnbutnehnknczzq`. The CLI is used through `npx` and is already logged in. It is not linked, so pass `--linked --project-ref eysvljnbutnehnknczzq`. The sandbox blocks network, so these commands need the sandbox disabled.

- Query or apply SQL: `npx supabase db query --remote=eysvljnbutnehnknczzq --read-only "<sql>"` for reads. For writes, use `--yes` instead of `--read-only`, plus `-f file.sql`; since CLI v3 a write in agent mode fails without it, and only with the user's OK. `--linked --project-ref` still works but is deprecated.
- Security lint: `npx supabase db advisors --linked --project-ref eysvljnbutnehnknczzq --type security`
- `supabase/estructura_actual.sql`: full snapshot of the public schema. Regenerate it after every DB change.
- Auth emails go out through custom SMTP: a dedicated Gmail account with an app password, set in the dashboard. The Spanish templates are in `supabase/plantillas-correo/` and are pasted into the dashboard by hand. Auth error messages are translated in `lib/authErrors.ts`. Google sign-in is also enabled: the OAuth client lives in the user's Google Cloud project, and `/privacidad` is the privacy policy Google requires. The button is Google Identity Services (`components/GoogleSignInButton.tsx`) and calls `signInWithIdToken` with a nonce, so the consent screen says "Trailcamp" instead of the Supabase domain. Its container uses `color-scheme: light`; otherwise the app's dark scheme makes the browser paint a white square behind Google's iframe. It needs `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, and local tests must run on port 3000, which is an authorized JS origin.
- The project is on the free plan, which pauses it after about a week without use. The domain then stops resolving and login fails. `.github/workflows/mantener-supabase.yml` queries the DB every 3 days to keep it active. If it gets paused anyway, restore it from the dashboard; `npx supabase projects list` shows the status (`INACTIVE` = paused).
- `supabase/migrations/`: changes applied to production, each with a matching undo script in `supabase/rollback/`. They were applied via `db query -f` wrapped in `begin/commit`, not via `db push`, so there is no remote migration history table.

## Architecture

TrailCamp is a camping-trip coordinator. The UI text and code comments are in Spanish, so keep new UI strings in Spanish.

- **Routes:**
  - `/` is Inicio (`components/home/HomeScreen.tsx`). It shows the next trip, cross-trip to-dos, upcoming and past trips, and a short "Tus estadísticas" for the current trip (or the last one done) with a link to `/estadisticas`. The math is in `lib/home.ts`, loaded by `components/home/useHomeSummary.ts`.
  - `/estadisticas` (`components/home/StatsScreen.tsx`, linked from the ⋯ menu) shows the all-time stats: trips, nights, your share in total, by category and per trip, and your most frequent companion. Only trips that count: past or ongoing (an ongoing trip counts whole), not expense groups and not trips where you said No voy (`counts` in `lib/home.ts`). The companion only counts people who went. The Inicio card also skips No-voy trips.
  - `/viaje/[id]` is one trip (`components/trip/TripScreen.tsx`, keyed by id). It holds the tabs, the notes, the edit button (creator and organizers), the creator-only delete button, and the realtime subscription.
  - `/privacidad` is the privacy policy. Keep it in sync when data handling or external services change. Code comments marked `REVISAR` are points the owner still has to confirm.
  - `/invitacion/[token]` is a personal invite link (`components/invite/InviteScreen.tsx`).
- **Invitations:** people are added with a name and, optionally, a phone (normalized to `+56…` by `lib/phone.ts`) and/or email. The invite message is sent by WhatsApp straight to that phone. Opening the link calls `ver_invitacion` (also callable without a session) and then `aceptar_invitacion`, which sets `participants.user_id` to the session's account and its email.
  - **Link protection:** each participant's token lives in `participant_invites` (RLS on, no policies, so no direct access). The app gets it with `link_invitacion(participant_id)`, which only answers the trip creator, organizers (`es_organizador_viaje`) and whoever added that person (`participants.added_by`, set by the DB).
  - **Insert trigger:** `participante_nuevo_seguro` forces `added_by`, only allows `user_id = auth.uid()`, and only lets the creator add someone as Organizador. `crear_invitacion_participante` creates the token.
  - **Emails:** they must look like emails (`participants_email_valido`, `lib/email.ts`). Adding an email asks for confirmation, because that person will see the whole trip. If the user has to confirm their email first, `lib/invite.ts` keeps the token in localStorage and `AppProvider` brings them back to the link after login. There is no SMS login: people sign in with Google or email.
- **Attendance:** `participants.status` is Voy = `Confirmado` (the default), Tal vez = `Pendiente`, No voy = `Cancelado` (`ATTENDANCE_LABELS`/`isGoing` in `lib/types.ts`; "Tal vez" counts as going).
  - **Who:** changed only through `cambiar_asistencia`: your own card, or anyone's if you are the creator or an organizer. The invite screen asks it before joining, then calls it once the person is in (`lib/attendance.ts`).
  - **No voy:** the trigger `asistencia_no_voy` frees their seat and gear (unassigned, back to Pendiente) and refuses if they drive. The app warns and asks first. The car functions refuse them (`no_va`) and `material_sin_no_voy` blocks assigning them gear. They are left out of the gear suggestion count, the "sin auto" warning and the default checkboxes of a new expense; past expenses are untouched.
  - **Inicio:** their trips say "No vas" and skip gear and car to-dos; debts still show. Not shown at all in expense-only groups.
- **Duplicar:** anyone in the trip sees "⧉ Duplicar" in the header. It opens `TripFormModal` with `duplicateOf` (from `openDuplicateTrip` in `AppProvider`), prefilled with kind, name, destination and place, without dates, and with the original team as chips (everyone except you, pre-checked unless they said No voy). The RPC `duplicar_viaje` (invoker) does it all at once:
  - It calls `crear_viaje` with your name from the original (`mi_nombre_en_viaje`).
  - It copies the checked people with role, email and phone, all in Voy, unlinked and with new invite links.
  - In a trip (not a group) it copies the gear unpacked, keeping the assignee only if that person was copied.
  - Expenses, payments, cars, receipts and notes are never copied.
- **Expense-only groups:** `trips.kind` is `viaje` (the default) or `gastos`. Check it with `isExpenseGroup(trip)` from `lib/types.ts`.
  - **Form:** `TripFormModal` picks the kind. In a group, destination and dates are optional, and `destination`/`start_date`/`end_date` can be null.
  - **Trip screen:** `TripScreen` shows only Equipo and Gastos, and opens on Gastos. It has no weather or countdown. The WhatsApp invite talks about expenses only.
  - **Inicio:** groups appear in their own "Grupos de gastos" section (`summary.groups`). Their debts count in Tus pendientes. They are left out of the next trip, upcoming and past trips, and all stats.
  - **Converting:** the creator or an organizer can switch the kind when editing. Gear and carpools stay saved but hidden while it is a group.
- **Weather and place:**
  - **Picking the place:** "Destino" is still free text, but `components/PlaceSearch.tsx` suggests places as you type: towns, but also campings, parks and hot springs. The search uses Photon (`lib/places.ts`), which is OpenStreetMap, free and needs no key. Streets and shops are excluded, and Chilean results rank first.
  - **Storage:** the picked place is saved in `trips.latitude`/`longitude`/`place_label`. Any participant can save it through the RPC `guardar_ubicacion_viaje`. If the destination changes without picking a new place, the trigger `limpiar_ubicacion_viaje` clears it.
  - **Forecast:** `components/trip/WeatherCard.tsx` sits in the trip header. If the trip has no place, it searches the destination and lists the options under "¿Cuál es el lugar?". Nothing is saved and no forecast is shown until someone picks one, since the first result can be a different place with the same name. It shows Open-Meteo's daily forecast (`lib/weather.ts`: 16 days, °C, km/h, `America/Santiago`), cached for 3 h in localStorage per coordinate. Without internet it uses a cached copy up to a day old.
  - **Trip timing:** the card is hidden for past trips. For trips beyond the 16 days it shows when the forecast becomes available.
  - **Alerts:** rain ≥ 60 %, wind ≥ 40 km/h or gusts ≥ 60 km/h, and minimum below 0 °C. Each alert suggests gear, which is added to Material without repeating exact names (`withoutExisting(..., exact)` in `lib/packing.ts`).
  - **Cómo llegar:** with a saved place (not in expense groups), the trip header shows Waze and Google Maps links to those coordinates (`directionsLinks` in `lib/places.ts`). Nothing is shown for a destination that is only text.
- **Frequent contacts** (`components/FrequentContacts.tsx`, math in `lib/contacts.ts`) appear in two places. In the "Nuevo viaje" form (`TripFormModal`), the people checked there are added to the team when the trip is created. In "Sumar al equipo" (`ParticipantsSection`), tapping one only fills the form, so the usual checks (repeated name, email confirmation) and the invite still apply; people already in the trip or whose name is taken there are left out (`useFrequentContacts` merges the live team with the other trips' rows). They are derived from the participants of the user's other trips; there is no contacts table. The same person is merged across trips by account, email or phone. The user and anyone using the organizer's name are left out. Contacts are added with their name, email and phone (never `user_id`), so those with an email see the trip right away.
- **`components/app/AppProvider.tsx`** (mounted in `app/layout.tsx`, read with `useApp()`):
  - Owns the session, `displayName`, the `trips` list and `fetchTrips`.
  - Renders the shared modals: auth, new password, trip form, profile and install prompt.
  - Subscribes to `participants` inserts for the user's email, so new invitations show up live.
  - `displayName` comes from `user_metadata.nombre` (set in "Mi cuenta"), falling back to the Google name and then the email prefix. New trips add the creator as Organizador under that name.
- `components/app/AppHeader.tsx` holds the logo, or "← Inicio" inside a trip, plus the ⋯ account menu.
- **Data types** live in `lib/types.ts`. Enum-like unions (participant `role`/`status`, gear `priority`/`status`) must match the values stored in the DB.
- **Who am I inside a trip** is `myName`: the participant linked to the session's account (`user_id`) or whose email matches the session email (`isMe` in `lib/home.ts`). It drives "Yo lo llevo", "Me subo" and hiding the invite button for yourself.
- **Section components:** `components/*Section.tsx` write to Supabase directly and then call `onRefresh`. There is no optimistic state.
- **Realtime:** `TripScreen` subscribes to `postgres_changes` for its trip. It refetches with a 400 ms debounce, and also when the tab becomes visible again. DELETE events only carry the id, so they are matched against the loaded rows. Every trip table is in the `supabase_realtime` publication.
- **Access control is enforced by Supabase RLS policies, not by the app.** `trips` queries have no user filter and rely on RLS. Creating a trip sets `user_id` and automatically inserts the creator as an `Organizador` participant. `trips` policies allow the owner, or anyone who is in that trip's `participants` by `user_id` or by email. Organizers can also update it; delete stays owner-only.
  - **Creator:** `trips.user_id` changes only inside definer functions (trigger `proteger_creador_viaje`). `traspasar_viaje` hands the trip to a member with a linked account, and both end up as Organizador. `salir_del_viaje` (anyone but the creator) keeps the card's name for the accounts but clears its `user_id` and email, demotes an organizer, and rotates the invite link.
  - **Account deletion:** "Borrar mi cuenta" lives in Mi cuenta (`components/app/DeleteAccountModal.tsx`). It warns about debts (`Pending.debt` from `useHomeSummary`) and lists owned trips via `resumen_borrar_mi_cuenta`, removes the receipts of the trips that will be deleted, and then calls `borrar_mi_cuenta('BORRAR')`, which deletes the `auth.users` row; the DB checks the word too. The trigger `reasignar_viajes_al_borrar_cuenta` on `auth.users` also runs for deletions made from the dashboard:
    - Each owned trip goes to `sucesor_del_viaje`: an organizer with an account, else the oldest member with an account (linked, or whose email belongs to an account). Without one, the trip is deleted by the cascade.
    - The person's cards keep the name but lose `user_id`, email and phone. Organizers become Participante, and the invite links are rotated.
  - **Password:** Google-only users see "Crear contraseña" instead of "Cambiar contraseña" (`hasPassword` in `AppProvider`). Supabase doesn't report a password for them, so `NewPasswordModal` saves `user_metadata.tiene_clave`. The other four tables use the security-definer helper `public.puede_ver_viaje(trip_id)`.
- Participants are referenced **by name, not ID**: `Expense.paid_by`, `Expense.split_between`, `GearItem.assigned_to`, `Carpool.driver_name` and `Carpool.passengers` store participant names. Gear quantity is 1–999 (`gear_cantidad_valida`). A car departure time must be `HH:MM`, checked by the trigger `hora_salida_valida` only when it is written or changes, so old free-text times like "7:30 am" keep working. Creating a trip with past dates shows a warning but is allowed. Each person rides in at most one car, and drivers are never passengers; CarpoolSection enforces this. Because of that, names are unique per trip (unique index on `(trip_id, lower(btrim(name)))`). Always rename or delete participants through the RPCs `renombrar_participante`, which propagates the new name to gear, carpool drivers and passengers, and expenses, and `borrar_participante`, which refuses if the person appears in expenses or drives a car, and frees their gear and seats. Never update or delete the rows directly. The creator may edit or remove anyone; an organizer (`es_organizador_viaje`) may edit or remove the rest, but not other organizers or the creator (they may edit their own card). Only the creator gives or removes the Organizador role. Nobody can remove the creator's card (`es_tarjeta_del_creador`). Anyone in the trip can add people. Settlements are `expenses` rows with `is_settlement = true` (`paid_by` = payer, `split_between = [payee]`). They count in balances but not in the total spent. Trip notes live in `trips.description` and are saved through `guardar_notas_viaje`, which lets any participant edit them even though only the creator and organizers can update `trips`.
- The live DB has drifted from the TS interfaces in `lib/types.ts`. Ids are `bigint`, not strings. Tables also keep legacy columns: `trips.title`/`date` are kept in sync with `name`/`start_date` by triggers, and `carpools` has unused `driver`/`total_seats`. `carpools.car` is the optional vehicle label. In `gear`, the app uses `name`/`priority` (Imprescindible/Importante/Opcional)/`status`. Legacy `item` is nullable and the app no longer writes it. Check `supabase/estructura_actual.sql` before trusting the interfaces.
- Expenses work like Tricount. All the math is in `lib/expenses.ts`:
  - `sharesOf` handles the split modes: `split_mode` is `igual`, `partes` or `montos`, and `split_values` holds one number per person, aligned by position with `split_between`. A DB check enforces equal length, so `renombrar_participante` can keep using `array_replace`.
  - `summarize` and `computeTransfers` build the balances and the greedy settlement.
  - `guessCategory` assigns the category automatically from the description.
  - Partial payments are plain settlement rows with any amount.
  - **History:** `expense_date` (editable, defaults to today in Chile) plus who created, last modified and trashed each row (`created_by`/`_name`, `updated_*`, `deleted_*`). The trigger `gasto_historial` fills them from the session on direct app writes and ignores what the app sends. Writes made inside definer functions skip it (`current_user <> 'authenticated'`), so renaming a person doesn't count as a modification. Older rows have these empty: `expenseDate()` falls back to `created_at`, and no "Registrado por" is shown.
  - **Detail and note:** tapping an expense in the list opens `components/expenses/ExpenseDetail.tsx`. It shows each person's share, the optional `expenses.notes` (up to 500 characters in the app, 1000 in the DB), the receipt and the history. Editing and sending to the papelera start from there. A change to the note counts as a modification in `gasto_historial`.
  - **Exportar a Excel:** `lib/exportExpenses.ts` builds a formatted `.xlsx` in the browser, without a library: `lib/xlsx.ts` writes the XML parts and an uncompressed zip by hand (styles are fixed indexes `S`). One sheet with the expenses (one share column per person, SUM totals), a summary per person and the payments, never the papelera. Amounts are stored exact and shown as `$#,##0`, so totals match the app. Text is always written as inline strings, so it never runs as a formula. On iPhone it opens the share menu, because the installed app can't download.
  - **Limits:** an expense goes from $1 to $1.000.000 and a payment up to $100.000.000 (`expenses_monto_valido`; `MAX_EXPENSE`, `MAX_PAYMENT` in `lib/expenses.ts`). Above $300.000 (`CONFIRM_ABOVE`) the app asks to confirm, in case of an extra zero. `lib/errors.ts` translates these DB rule names into Spanish.
  - **Papelera:** deleting an expense or undoing a payment calls `mandar_gasto_a_papelera`, and anyone in the trip can call `restaurar_gasto`. Trashed rows (`deleted_at` set) count nowhere: `ExpensesSection` splits them out and `useHomeSummary` filters `deleted_at is null`. RLS blocks editing a trashed row and allows a permanent delete only to the trip creator, only from the papelera. A receipt still referenced by an expense, trashed or not, can only be deleted by the creator (`puede_borrar_boleta`). `borrar_participante` also counts trashed rows.
  - Each expense can have an optional receipt photo. `expenses.receipt_path` points into the private Storage bucket `boletas`, stored as `<trip_id>/<uuid>.jpg`. Storage policies use `puede_ver_boleta(name)` → `puede_ver_viaje`. `lib/receipts.ts` shrinks photos in the browser (1600 px JPEG), uploads them and creates 1-hour signed URLs. Supabase blocks deleting files with SQL, so the app removes them through the Storage API: when deleting the expense, replacing or removing the photo, and before deleting the trip (afterwards there is no permission on its folder). Shown with `next/image` `unoptimized` (`components/expenses/Receipt.tsx`). The UI is split into `components/expenses/` (the form and the charts, which are hidden behind a toggle).
