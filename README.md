# CPDL Enforcement Calculator

A separate Next.js 15 App Router portal for CPDL enforcement billing, built with
the same red theme and the same **Already charged**, **Net summary** and
**History** workflow as the CPDL Sundry Portal. The original Sundry Portal is
not modified.

## Working areas

- **To be charged** — consumer credentials plus the enforcement LDHF calculator.
  Enter load, days per month, hours per day, demand factor and one or more bill
  revision rows (date + months). The assessed units are billed with the tariff
  in force on each revision date, then EC, ED, MC, fixed charges and FPPCA are
  each doubled.
- **Already charged** — the same live charge entry sheet as the Sundry Portal.
- **Net summary** — compares the latest enforcement calculation with the
  already-charged entries, charge head by charge head, and prints an A4 portrait
  net statement. Page 1 has consumer credentials and the charge-wise net
  summary; the following page continues with the tariff calculation, already
  charged details, enforcement assessment and net calculation.
- **History** — automatically saved enforcement calculations with details,
  print/delete actions and bulk clear.

Everything is browser-only: consumer details, the charged ledger, drafts,
results and history are stored in `localStorage`. There is no backend, login or
database. Print or save a PDF for records you need to keep.

## Enforcement calculation

```text
Assessed units = Load (L) × Days per month (D) × Hours per day (H)
                 × Demand factor (F) × Total revision months
```

- **Load (L)** is in kW or kVA according to the selected tariff category.
- **Days per month (D)** is working days per month, e.g. 30 or 25.
- **Hours per day (H)** is supply hours per day, e.g. 8, 12, 20 or 24.
- **Demand factor (F)** is entered as a percentage. `40` means 40% and is used as
  `0.40` in the formula. The UI shows the effective factor beside the result.
- **Bill revision rows** each have a date and a number of months. The date picks
  the tariff period (`old`, `2025-26`, `2026-27`) and therefore the tariff
  schedule, ED and MC rates for that row.
- Total assessed units are rounded to whole units and allocated across rows in
  proportion to each row's months.
- Slab thresholds are multiplied by the row's months. Fixed charges are
  `tariff fixed rate × fixed load × months`, with the existing rule: full load
  for the old tariff, 85% of load from the 2025–26 tariff onward, and one
  connection for connection-based tariffs.
- FPPCA is `(base energy + base fixed charges) × FPPCA% ÷ 100`.
- **Enforcement × 2:** EC, ED, MC, fixed charges and FPPCA are each doubled.
  Units are not doubled. The doubled amounts are the "To be charged" values in
  the net summary and history.

All tariff rates, ED/MC rates, slab tables and tariff periods come from
`lib/tariff.ts`; the enforcement formula and row-wise engine live in
`lib/enforcement.ts`.

The consumer credentials card is kept unchanged from the Sundry Portal as
requested. The old **Multiplying factor (MF)** field in that card is not used by
the enforcement formula; use the **Demand factor (F)** field in the calculator
instead.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). If port 3000 is occupied,
run `npm run dev -- -p 3001`.

Production build:

```bash
npm run build
npm start
```

## Project structure

```text
app/
  to-be-charged/     Consumer credentials + enforcement calculator
  already-charged/   Charge entry sheet
  net-summary/       To be vs already-charged net statement
  history/           Locally stored calculation history
  guide/             Reference guide for this portal
  layout.tsx         Shared shell, metadata and fonts
  globals.css        Red theme, responsive and print styles
components/
  consumer-details.tsx
  enforcement-calculator.tsx
  bill-breakup.tsx
  charged-ledger.tsx
  net-summary.tsx
  net-summary-document.tsx
  calculation-history.tsx
  site-header.tsx
  site-footer.tsx
  page-header.tsx
lib/
  tariff.ts          Tariff periods, schedule, billing rules and rates
  enforcement.ts     LDHF formula, revision rows and × 2 engine
  ledger.ts          Charged-entry storage, totals and validation
  consumer.ts        Consumer credential storage
  net.ts             Charge-head-wise net comparison
  history.ts         Local enforcement history records and validation
  format.ts          INR, quantity, words and date helpers
```

## Browser storage keys

- `cpdl-consumer-details-v1`
- `cpdl-charged-ledger-v1`
- `cpdl-enforcement-calculation-history-v1`
- `cpdl-enforcement-draft-v1`
- `cpdl-enforcement-result-v1`
- `cpdl-theme`

## Deploy as a separate project

This folder is independent of `cpdl-sundry-portal` and has its own
`package.json`, build and browser storage.

- **Live URL:** https://cpdl-enforcement-calculator.vercel.app
- **GitHub repository:** https://github.com/oshowritescode/cpdl-enforcement-calculator
- **Vercel project:** `cpdl-enforcement-calculator` (separate from
  `calculate_sundry`)

The first production deployment was made with the Vercel CLI from this folder.
To redeploy from the command line:

```bash
npx vercel deploy --prod
```

Automatic deployments on every GitHub push can be enabled in the Vercel project
settings by connecting the GitHub repository through the Vercel GitHub
integration.

Do not connect this folder to the existing `calculate_sundry` Vercel project.

Figures remain indicative. Confirm the applicable tariff order and SOP before
using them for official billing.
