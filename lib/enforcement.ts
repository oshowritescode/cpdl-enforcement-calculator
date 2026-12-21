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
  segmentBillingPeriods,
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
 * The revision period is entered as a From date and To date. The number of
 * days between the two dates is shown, and revision months are taken as
 * days ÷ 30. The period is split at tariff-period cut-offs, so each part is
 * billed with the schedule in force on its dates. The resulting EC, ED, MC,
 * FPPCA and fixed charges are then doubled (× 2) charge head by charge head.
 */
export const ENFORCEMENT_MULTIPLIER = 2;
export const DAYS_PER_MONTH = 30;

export interface EnforcementInput {
  category: TariffKey;
  subtype?: TariffSubtype;
  /** First day of the revision period (YYYY-MM-DD). The from date is excluded. */
  from: string;
  /** Last day of the revision period (YYYY-MM-DD). */
  to: string;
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
  period: TariffPeriodId;
  label: string;
  from: string;
  to: string;
  days: number;
  months: number;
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
  /** Base tariff total for this segment: energy + ED + MC + fixed. */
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
 * Split total units across tariff segments in proportion to their days using
 * the largest-remainder method, so segment units always add up to the rounded
 * total units exactly.
 */
function allocateUnits(totalUnits: number, weights: number[]): number[] {
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  if (totalUnits <= 0 || totalWeight <= 0) return weights.map(() => 0);

  const exact = weights.map((weight) => (totalUnits * weight) / totalWeight);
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

function emptyResult(input: EnforcementInput): EnforcementResult {
  const subtype = input.subtype ?? getDefaultSubtype(input.category);
  const unit = getConsumptionUnit(TARIFFS[input.category]);

  return {
    category: input.category,
    subtype,
    unit,
    load: input.load,
    calculatedLoad: input.load * FIXED_LOAD_FACTOR,
    daysPerMonth: input.daysPerMonth,
    hoursPerDay: input.hoursPerDay,
    factorPercent: input.factorPercent,
    factor: input.factorPercent / 100,
    totalMonths: 0,
    fppcaPercent: input.fppcaPercent ?? 0,
    multiplier: ENFORCEMENT_MULTIPLIER,
    from: input.from,
    to: input.to,
    days: 0,
    months: 0,
    units: 0,
    exactLimit: 0,
    slabLimit: 0,
    segments: [],
    rows: [],
    base: { energy: 0, ed: 0, mc: 0, fixed: 0, fppca: 0, total: 0 },
    energy: 0,
    ed: 0,
    mc: 0,
    fixed: 0,
    fppca: 0,
    total: 0,
  };
}

/**
 * Calculate the enforcement bill for a revision period. Callers must supply
 * valid positive inputs; the calculator UI validates before calling this.
 */
export function calculateEnforcement(input: EnforcementInput): EnforcementResult {
  const subtype = input.subtype ?? getDefaultSubtype(input.category);
  const unit = getConsumptionUnit(TARIFFS[input.category]);
  const factor = input.factorPercent / 100;
  const fppcaPercent = input.fppcaPercent ?? 0;
  const billingDayCount = billingDays(input.from, input.to);
  const periodDates = segmentBillingPeriods(input.from, input.to);

  if (
    billingDayCount === null ||
    billingDayCount <= 0 ||
    periodDates.length === 0
  ) {
    return emptyResult(input);
  }

  const calculatedLoad = input.load * FIXED_LOAD_FACTOR;
  const revisionDays = billingDayCount;
  const totalMonths = revisionDays / DAYS_PER_MONTH;
  const totalUnits = Math.round(
    input.load *
      input.daysPerMonth *
      input.hoursPerDay *
      factor *
      totalMonths,
  );
  const segmentUnits = allocateUnits(
    totalUnits,
    periodDates.map((period) => period.days),
  );

  let exactLimit = 0;
  let slabLimit = 0;
  let firstSlabPeriod = true;

  const segments: EnforcementSegment[] = periodDates.map((period, index) => {
    const periodId = tariffPeriodFor(period.start);
    const config = resolveTariff(input.category, period.start, subtype);
    const months = period.days / DAYS_PER_MONTH;
    const units = segmentUnits[index] ?? 0;
    const split = splitSlabRows(config, units, months);

    if (config.kind !== "flat" && firstSlabPeriod) {
      exactLimit = split.exactLimit;
      slabLimit = split.slabLimit;
      firstSlabPeriod = false;
    }

    const energy = split.rows.reduce((sum, slab) => sum + slab.amount, 0);
    const edRate = edRateFor(input.category);
    const ed = edRate * units;
    const mcRate = mcRateFor(period.start);
    const mc = mcRate * units;
    const isOldTariff = period.start < "2025-11-01";
    const fixedLoad =
      config.fixedBasis === "connection"
        ? 1
        : isOldTariff
          ? input.load
          : calculatedLoad;
    const fixed = config.fixed * fixedLoad * months;

    return {
      id: `${periodId}-${period.start}`,
      period: periodId,
      label: getTariffPeriod(periodId).label,
      from: period.start,
      to: period.end,
      days: period.days,
      months,
      units,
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

  const rows = segments.flatMap((segment) =>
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
    from: input.from,
    to: input.to,
    days: revisionDays,
    months: totalMonths,
    units: totalUnits,
    exactLimit,
    slabLimit,
    segments,
    rows,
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
