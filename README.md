# Home — extension budget & cashflow

A mobile-first tracker for a home extension budget, invoices, payments and cashflow through to
**31 December 2026**. One user, one iPhone. Hosted on GitHub Pages, backed by Supabase.

Everything is GBP and VAT-inclusive. There is no VAT split anywhere in the app.

> **No financial data lives in this repository.** The schema, seed and reference CSVs sit in a
> local `seed/` directory that is gitignored, along with the fixture generated from them and the
> reconciliation test suite that asserts on the real figures. The published bundle is application
> code only — every number comes from Supabase at runtime, behind auth. See
> [Seed data and tests](#seed-data-and-tests).

---

## Setup

### 1. Supabase

1. Create a free project at [supabase.com](https://supabase.com).
2. Open the SQL editor and run `seed/08_supabase_schema_and_seed.sql` as-is. It creates every
   table, enables RLS with an `authenticated`-only policy on each, and loads the seeded position.
3. Do **not** import the CSVs in `seed/`. They are reference copies of the same data, kept so the
   reconciliation tests can assert against them.

### 2. The single user

There is no sign-up flow in the app. Create the one account by hand:

**Authentication → Users → Add user → Create new user**, with your email address. Leave
"Auto Confirm User" on so the first magic link works.

Then **Authentication → URL Configuration** and add your Pages URL
(`https://<user>.github.io/<repo>/`) plus `http://localhost:5173/<repo>/` to **Redirect URLs**,
otherwise the magic link will bounce.

### 3. Keys

From **Project Settings → API**, take the project URL and the `anon` public key.

```bash
cp .env.example .env.local
```

Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. `.env.local` is gitignored and must stay
that way.

The anon key ships inside the client bundle — that is expected and safe here. RLS is the real
protection: every table allows `authenticated` only, so an unauthenticated visitor can reach the API
and read nothing.

### 4. Local dev

```bash
npm install
npm run dev
```

Vite serves at `http://localhost:5173/extension-budget-app/` — the base path matches the deployed
one, so magic-link redirects behave the same locally as in production.

### 5. Deploy

In the GitHub repository:

- **Settings → Secrets and variables → Actions**: add `VITE_SUPABASE_URL` and
  `VITE_SUPABASE_ANON_KEY`.
- **Settings → Pages**: set Source to **GitHub Actions**.

Pushing to `main` runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), which builds
and publishes. The workflow sets the bundle's base path from the repository name, so renaming the
repo needs no code change. For a custom domain, set `VITE_BASE_PATH=/`.

---

## How the numbers work

All of it lives in [`src/lib/calculations.ts`](src/lib/calculations.ts) as pure functions — no
Supabase, no React, no DOM. That file is the specification; the screens only display it.

**Budget totals.** Every line except `DESCOPED` counts. `TBC` lines carry £0 and are flagged as
unpriced rather than treated as free.

**Contracts.** `remaining = contract_value − invoices raised`. Never typed in.

**Contract remainder lines.** Some budget lines *are* a contract's remaining balance rather than a
commitment of their own — the main build line against the main build contract, and five others.
Raising an invoice against such a contract does two things at once: the remainder line drops by the
invoice amount, and the invoice is added to the budget as a committed cost in its place. The two net
to zero, so the project total does not move just because an invoice was raised. Where a contract is
split into specific priced items instead, no line carries the balance and all of them stay editable
by hand.

**Invoice status** is derived on write, never chosen: nothing paid → `OPEN`, part → `PART_PAID`, at
or above the invoice amount → `PAID`. `DISPUTED` is the one status set by hand, and it is preserved.

**Cash vs card is a timing rule.** A `CASH` payment hits the bank on its payment date. A `CC`
payment does not — it accrues to a card balance cleared by the card settlement events later in the
year. The dashboard shows accrued card spend as its own figure so it is never double-counted
against cash.

**Bank balance.**

```
current = opening balance
        + IN events − OUT events   (in scope, after the opening date, up to today)
        − CASH payments            (after the opening date, up to today)
```

The **Restate balance** control in Settings writes a new opening balance and date whenever the
derived figure drifts from the real account, and everything after it re-derives from there. Derived
and last-restated figures sit side by side on both the dashboard and Settings, so drift is always
visible rather than silently absorbed.

**Forward projection.** Runs from today's derived balance to 31/12/2026:

```
closing = opening + inflows − scheduled outflows − phased build spend
```

Outstanding **cash** spend is spread across the remaining months by the `build_phasing`
percentages. Months now in the past are dropped and their weight re-spread pro-rata across the
months still to come, so nothing is lost. Percentages are editable in Settings and are always shown
against 100%.

The first month counts only what has not happened yet: events dated on or before today are already
inside the derived balance, and counting them again would double them.

**Post-2026 items.** `cashflow_events` with `in_scope_2026 = false` appear greyed out under "Beyond
the horizon" on the Cashflow screen and are excluded from every total, chart and alert.

**Expected dates.** `budget_lines` has no date column, so the expected dates that drive the six-week
amber alert are held in `settings` under `expected_dates` as `{ [budget_line_id]: 'YYYY-MM-DD' }`,
editable per line on the Budget screen. A line with no explicit date falls back to the first month
still carrying build spend.

### Alerts

| Rule | Severity |
|---|---|
| Projected month-end balance below the buffer floor (editable in Settings) | Red |
| Scheduled outflows in a month exceed the cash available that month | Red |
| Payments overrun an invoice, or an invoice marked paid is short | Red |
| Invoices raised against a contract exceed its value | Red |
| Contingency drawn to zero or below | Red |
| A line still `ESTIMATE` or `TBC` within six weeks of its expected date | Amber |
| An invoice past its due date with no payment recorded | Amber |

A partly-paid invoice is a legitimate state and does not raise an alert on its own; the red
reconciliation rule fires on overpayment, or on a `PAID` invoice whose payments fall short. The
panel shows a green all-clear rather than an empty box when nothing is wrong.

---

## Saving

There are no save buttons. Text and numeric fields autosave 600ms after you stop typing; selects,
toggles and dates commit immediately. Writes are optimistic and roll the row back with an inline
error if Supabase rejects them. A small "Saving… → Saved 09:41" indicator sits in each screen header.

Nothing is cached in localStorage beyond the Supabase auth session.

## Cold starts

Supabase pauses free projects after seven days of inactivity, so the first request after a quiet
week fails while the database wakes. The app retries with backoff behind a "Waking the database"
screen instead of showing a blank page.

---

## Seed data and tests

`seed/` holds the schema and seed SQL, the seven reference CSVs and the original brief. It is
gitignored, because it contains the real position — bank balance, income, share vesting and supplier
contract values. Keep a copy somewhere safe; it is not backed up by this repository.

Two generated artefacts are gitignored for the same reason:

- `src/lib/seed.fixture.ts` — the seeded position as a typed `Dataset`, regenerated with:

  ```bash
  python3 scripts/gen-fixture.py
  ```

  It reads the CSVs and lifts the settings straight out of the seed SQL, so no figure is ever
  restated in a file that is under version control.

- `src/lib/calculations.test.ts` — 57 Vitest tests over the financial logic: the totals
  reconciliation, contract remaining and remainder-line drawdown, invoice status derivation, balance
  derivation, card position, phasing re-weighting, the forward projection, and every alert rule.
  They assert on the real seeded figures, which is exactly why they stay local.

  ```bash
  npm test
  ```

  The date is pinned inside the tests so they describe one fixed position rather than drifting with
  the clock.

CI skips the suite when the file is absent and says so in the log. If you ever move to a private
repo, dropping the last three entries from `.gitignore` puts the data, the fixture and the tests
back under version control and CI runs them on every push.

---

## Layout

```
src/
  types.ts                    shapes mirroring the SQL schema
  lib/
    calculations.ts           every financial rule, as pure functions
    supabase.ts               client, magic link, cold-start retry
    format.ts                 currency, dates, month labels
  hooks/
    useDataset.tsx            loads every table, optimistic writes, derived-status sync
  components/                 fields, sheets, pills, charts, alerts panel
  screens/                    Dashboard, Budget, Contracts, Invoices, Cashflow, Settings
```

Manual inputs are white fields on the beige surface with a visible border, an inset shadow, a pencil
glyph and a one-line helper. Derived values are plain text with a dotted underline that explain
their formula on tap. That distinction is deliberate and load-bearing: you should never have to
wonder whether a number can be edited.
