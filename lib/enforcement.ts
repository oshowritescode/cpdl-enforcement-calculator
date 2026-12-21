import {
  FIXED_LOAD_FACTOR,
  TARIFFS,
  billingDays,
  edRateFor,
  getBaseThresholds,
  getConsumptionUnit,
  getDefaultSubtype,
  getTariffPeriod,
  mcRateFor,
  resolveTariff,
  tariffPeriodFor,
  type ConsumptionUnit,
  type FixedBasis,
  type SlabRow,
  type TariffConfig,
  type TariffKey,
  type TariffPeriodId,
  type TariffSubtype,
} from "@/lib/tariff";

/**
 * CPDL enforcement assessment (LDHF method).
 *
 *   Assessed units = Load × Days per month × Hours per day × Factor × Months
 *
 * Each revision row carries its own date and month count. The date fixes the
 * tariff period, so rows that fall in different tariff periods are billed with
 * the schedule in force on that date. The resulting EC, ED, MC, FPPCA and fixed
 * charges are then doubled (× 2) charge head by charge head.
 */
export const ENFORCEMENT_MULTIPLIER = 2;
export const MAX_REVISION_ROWS = 24;

export interface RevisionRowInput {
  id: string;
  /** Bill revision date in YYYY-MM-DD form. Fixes the tariff period. */
  date: string;
  /** Bill revision time in months. */
  months: number;
}

export interface EnforcementInput {
  category: TariffKey;
  subtype?: TariffSubtype;
  /** Load (L) in kW or kVA, matching the tariff's fixed-charge basis. */
  load: number;
  /** Working days per month (D). */
  daysPerMonth: number;
  /** Supply hours per day (H). */
  hoursPerDay: number;
  /** Demand factor (F) as a percentage, e.g. 40 for 40%. */
  factorPercent: number;
  /** FPPCA as a percentage of energy plus fixed charges. */
  fppcaPercent?: number;
  rows: RevisionRowInput[];
}

export interface EnforcementCharges {
  energy: number;
  ed: number;
  mc: number;
  fixed: number;
  fppca: number;
  total: number;
}

export interface EnforcementSegment {
  id: string;
  date: string;
  months: number;
  period: TariffPeriodId;
  label: string;
  units: number;
  rows: SlabRow[];
  energy: number;
  edRate: number;
  ed: number;
  mcRate: number;
  mc: number;
  fixedRate: number;
  fixedBasis: FixedBasis;
  fixedLoad: number;
  fixedLoadLabel: string;
  fixed: number;
  /** Base tariff total for this row: energy + ED + MC + fixed. */
  total: number;
}

export interface EnforcementResult {
  category: TariffKey;
  subtype: TariffSubtype;
  unit: ConsumptionUnit;
  load: number;
  calculatedLoad: number;
  daysPerMonth: number;
  hoursPerDay: number;
  factorPercent: number;
  factor: number;
  totalMonths: number;
  fppcaPercent: number;
  multiplier: number;
  from: string;
  to: string;
  days: number;
  months: number;
  units: number;
  exactLimit: number;
  slabLimit: number;
  segments: EnforcementSegment[];
  rows: SlabRow[];
  /** Tariff charges before the × 2 enforcement multiplier. */
  base: EnforcementCharges;
  /** To-be-charged amounts after the × 2 enforcement multiplier. */
  energy: number;
  ed: number;
  mc: number;
  fixed: number;
  fppca: number;
  total: number;
}

function parseIsoDate(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const timestamp = Date.UTC(year, month - 1, day);
  const date = new Date(timestamp);

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return timestamp;
}

function pad2(value: number): string {
  return value.toString().padStart(2, "0");
}

/**
 * Advance a date by whole or fractional months. Whole months clamp to the last
 * day of the target month; any fractional month is converted at 30 days.
 */
export function addMonthsToIso(value: string, months: number): string {
  const timestamp = parseIsoDate(value);
  if (timestamp === null || !Number.isFinite(months)) return value;

  const source = new Date(timestamp);
  const whole = Math.trunc(months);
  const fraction = Math.abs(months - whole);
  const targetMonth = source.getUTCMonth() + whole;
  const targetYear = source.getUTCFullYear() + Math.floor(targetMonth / 12);
  const normalizedMonth = ((targetMonth % 12) + 12) % 12;
  const lastDay = new Date(
    Date.UTC(targetYear, normalizedMonth + 1, 0),
  ).getUTCDate();
  const targetDay = Math.min(source.getUTCDate(), lastDay);
  const advanced =
    Date.UTC(targetYear, normalizedMonth, targetDay) +
    Math.round(fraction * 30) * 86_400_000;
  const date = new Date(advanced);

  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(
    date.getUTCDate(),
  )}`;
}

function splitSlabRows(
  config: TariffConfig,
  units: number,
  months: number,
): { rows: SlabRow[]; exactLimit: number; slabLimit: number } {
  if (config.kind === "flat") {
    const rate = config.rates[0] ?? 0;
    return {
      rows: [
        {
          label: config.labels[0] ?? "All units",
          units,
          rate,
          amount: units * rate,
        },
      ],
      exactLimit: 0,
      slabLimit: 0,
    };
  }

  const baseThresholds = getBaseThresholds(config);
  const exactLimit = baseThresholds[0] * months;
  const thresholds = baseThresholds.map((threshold) =>
    Math.round(threshold * months),
  );

  let previous = 0;
  const quantities = thresholds.map((threshold) => {
    const limit = Math.max(0, threshold);
    const quantity = Math.max(0, Math.min(limit - previous, units - previous));
    previous = limit;
    return quantity;
  });
  quantities.push(Math.max(0, units - previous));

  const rows: SlabRow[] = quantities.map((quantity, index) => ({
    label: config.labels[index] ?? "Remaining units",
    units: quantity,
    rate: config.rates[index] ?? 0,
    amount: quantity * (config.rates[index] ?? 0),
  }));

  return { rows, exactLimit, slabLimit: thresholds[0] ?? 0 };
}

/**
 * Split total units across revision rows in proportion to their months using
 * the largest-remainder method, so the row units always add up to the rounded
 * total units exactly.
 */
function allocateUnits(totalUnits: number, rows: RevisionRowInput[]): number[] {
  const totalMonths = rows.reduce((sum, row) => sum + row.months, 0);
  if (totalUnits <= 0 || totalMonths <= 0) return rows.map(() => 0);

  const exact = rows.map((row) => (totalUnits * row.months) / totalMonths);
  const allocated = exact.map((value) => Math.floor(value));
  let remaining = totalUnits - allocated.reduce((sum, value) => sum + value, 0);

  const priority = exact
    .map((value, index) => ({ index, remainder: value - allocated[index] }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);

  for (let cursor = 0; remaining > 0; cursor += 1) {
    const entry = priority[cursor % priority.length];
    allocated[entry.index] += 1;
    remaining -= 1;
  }

  return allocated;
}

/**
 * Calculate the enforcement bill. Callers must supply valid positive inputs;
 * the calculator UI validates before calling this function.
 */
export function calculateEnforcement(input: EnforcementInput): EnforcementResult {
  const subtype = input.subtype ?? getDefaultSubtype(input.category);
  const unit = getConsumptionUnit(TARIFFS[input.category]);
  const factor = input.factorPercent / 100;
  const fppcaPercent = input.fppcaPercent ?? 0;
  const rows = input.rows.filter(
    (row) =>
      parseIsoDate(row.date) !== null &&
      Number.isFinite(row.months) &&
      row.months > 0,
  );

  const totalMonths = rows.reduce((sum, row) => sum + row.months, 0);
  const calculatedLoad = input.load * FIXED_LOAD_FACTOR;
  const totalUnits =
    rows.length > 0 && totalMonths > 0
      ? Math.round(
          input.load *
            input.daysPerMonth *
            input.hoursPerDay *
            factor *
            totalMonths,
        )
      : 0;
  const rowUnits = allocateUnits(totalUnits, rows);

  let exactLimit = 0;
  let slabLimit = 0;
  let firstSlabPeriod = true;

  const segments: EnforcementSegment[] = rows.map((row, index) => {
    const config = resolveTariff(input.category, row.date, subtype);
    const split = splitSlabRows(config, rowUnits[index] ?? 0, row.months);

    if (config.kind !== "flat" && firstSlabPeriod) {
      exactLimit = split.exactLimit;
      slabLimit = split.slabLimit;
      firstSlabPeriod = false;
    }

    const energy = split.rows.reduce((sum, slab) => sum + slab.amount, 0);
    const edRate = edRateFor(input.category);
    const ed = edRate * (rowUnits[index] ?? 0);
    const mcRate = mcRateFor(row.date);
    const mc = mcRate * (rowUnits[index] ?? 0);
    const isOldTariff = row.date < "2025-11-01";
    const fixedLoad =
      config.fixedBasis === "connection"
        ? 1
        : isOldTariff
          ? input.load
          : calculatedLoad;
    const fixed = config.fixed * fixedLoad * row.months;

    return {
      id: row.id,
      date: row.date,
      months: row.months,
      period: tariffPeriodFor(row.date),
      label: getTariffPeriod(tariffPeriodFor(row.date)).label,
      units: rowUnits[index] ?? 0,
      rows: split.rows,
      energy,
      edRate,
      ed,
      mcRate,
      mc,
      fixedRate: config.fixed,
      fixedBasis: config.fixedBasis,
      fixedLoad,
      fixedLoadLabel:
        config.fixedBasis === "connection"
          ? "Connection-based"
          : isOldTariff
            ? "Full sanctioned load"
            : "Sanctioned load × 0.85",
      fixed,
      total: energy + ed + mc + fixed,
    };
  });

  const baseEnergy = segments.reduce((sum, segment) => sum + segment.energy, 0);
  const baseEd = segments.reduce((sum, segment) => sum + segment.ed, 0);
  const baseMc = segments.reduce((sum, segment) => sum + segment.mc, 0);
  const baseFixed = segments.reduce((sum, segment) => sum + segment.fixed, 0);
  const baseFppca = ((baseEnergy + baseFixed) * fppcaPercent) / 100;
  const baseTotal = baseEnergy + baseEd + baseMc + baseFixed + baseFppca;

  const dates = rows.map((row) => row.date).sort();
  const ends = rows.map((row) => addMonthsToIso(row.date, row.months)).sort();
  const from = dates[0] ?? "";
  const to = ends[ends.length - 1] ?? "";
  const days = from && to ? (billingDays(from, to) ?? 0) : 0;

  const rowsOut = segments.flatMap((segment) =>
    segment.rows.map((row) => ({
      ...row,
      label: `${segment.label} · ${row.label}`,
    })),
  );

  const multiplier = ENFORCEMENT_MULTIPLIER;

  return {
    category: input.category,
    subtype,
    unit,
    load: input.load,
    calculatedLoad,
    daysPerMonth: input.daysPerMonth,
    hoursPerDay: input.hoursPerDay,
    factorPercent: input.factorPercent,
    factor,
    totalMonths,
    fppcaPercent,
    multiplier,
    from,
    to,
    days,
    months: totalMonths,
    units: totalUnits,
    exactLimit,
    slabLimit,
    segments,
    rows: rowsOut,
    base: {
      energy: baseEnergy,
      ed: baseEd,
      mc: baseMc,
      fixed: baseFixed,
      fppca: baseFppca,
      total: baseTotal,
    },
    energy: baseEnergy * multiplier,
    ed: baseEd * multiplier,
    mc: baseMc * multiplier,
    fixed: baseFixed * multiplier,
    fppca: baseFppca * multiplier,
    total: baseTotal * multiplier,
  };
}
