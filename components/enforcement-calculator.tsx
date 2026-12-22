"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  AlertTriangle,
  Calculator,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Copy,
  Info,
  Printer,
  RotateCcw,
} from "lucide-react";
import {
  TARIFFS,
  TARIFF_GROUPS,
  billingDays,
  getConsumptionUnit,
  getDefaultSubtype,
  getLoadLabel,
  getLoadUnit,
  getSubtypeLabel,
  getSubtypeOptions,
  type TariffKey,
  type TariffSubtype,
} from "@/lib/tariff";
import {
  DAYS_PER_MONTH,
  ENFORCEMENT_MULTIPLIER,
  calculateEnforcement,
  type EnforcementResult,
} from "@/lib/enforcement";
import {
  formatCurrency,
  formatDate,
  formatQuantity,
} from "@/lib/format";
import {
  saveCalculation,
  type SaveCalculationStatus,
} from "@/lib/history";
import {
  CONSUMER_UPDATED_EVENT,
  EMPTY_CONSUMER,
  readConsumer,
  writeConsumer,
} from "@/lib/consumer";
import { BillBreakup } from "@/components/bill-breakup";

interface FormState {
  from: string;
  to: string;
  category: TariffKey;
  subtype: TariffSubtype;
  load: string;
  daysPerMonth: string;
  hoursPerDay: string;
  factorPercent: string;
  fppcaPercent: string;
}

interface FormErrors {
  period?: string;
  load?: string;
  daysPerMonth?: string;
  hoursPerDay?: string;
  factorPercent?: string;
  fppcaPercent?: string;
}

type ScalarField =
  | "from"
  | "to"
  | "load"
  | "daysPerMonth"
  | "hoursPerDay"
  | "factorPercent"
  | "fppcaPercent";

interface StoredResult {
  estimate: EnforcementResult;
  report: string;
  status: StatusState;
  historyStatus: SaveCalculationStatus | null;
}

type StatusTone = "idle" | "success" | "error";
type CopyState = "idle" | "copied" | "error";

interface StatusState {
  tone: StatusTone;
  message: string;
}

const INITIAL_FORM: FormState = {
  from: "",
  to: "",
  category: "LTDS-II",
  subtype: getDefaultSubtype("LTDS-II"),
  load: "5",
  daysPerMonth: "30",
  hoursPerDay: "8",
  factorPercent: "40",
  fppcaPercent: "0",
};

const INITIAL_STATUS: StatusState = {
  tone: "idle",
  message:
    "Enter the revision period, load, days, hours and factor, then calculate the enforcement bill.",
};

const DRAFT_KEY = "cpdl-enforcement-draft-v2";
const RESULT_KEY = "cpdl-enforcement-result-v2";

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function isTariffKey(value: string): value is TariffKey {
  return Object.prototype.hasOwnProperty.call(TARIFFS, value);
}

function parseNumber(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function readDraft(): FormState | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;

    const data = parsed as Record<string, unknown>;
    const category = data.category;

    if (typeof category !== "string" || !isTariffKey(category)) return null;

    return {
      from: asString(data.from),
      to: asString(data.to),
      category,
      subtype: asString(
        data.subtype,
        getDefaultSubtype(category),
      ) as TariffSubtype,
      load: asString(data.load, INITIAL_FORM.load),
      daysPerMonth: asString(
        data.daysPerMonth,
        INITIAL_FORM.daysPerMonth,
      ),
      hoursPerDay: asString(data.hoursPerDay, INITIAL_FORM.hoursPerDay),
      factorPercent: asString(
        data.factorPercent,
        INITIAL_FORM.factorPercent,
      ),
      fppcaPercent: asString(
        data.fppcaPercent,
        INITIAL_FORM.fppcaPercent,
      ),
    };
  } catch {
    return null;
  }
}

function isStoredResult(value: unknown): value is StoredResult {
  if (!value || typeof value !== "object") return false;

  const data = value as Record<string, unknown>;
  const estimate = data.estimate as Record<string, unknown> | undefined;
  const base = estimate?.base as Record<string, unknown> | undefined;
  const status = data.status as Record<string, unknown> | undefined;

  return (
    !!estimate &&
    typeof estimate === "object" &&
    typeof estimate.category === "string" &&
    isTariffKey(estimate.category) &&
    typeof estimate.total === "number" &&
    typeof estimate.units === "number" &&
    typeof estimate.load === "number" &&
    typeof estimate.calculatedLoad === "number" &&
    estimate.calculatedLoad === estimate.load &&
    typeof estimate.totalMonths === "number" &&
    typeof estimate.from === "string" &&
    typeof estimate.to === "string" &&
    (estimate.unit === "kWh" || estimate.unit === "kVAh") &&
    Array.isArray(estimate.rows) &&
    Array.isArray(estimate.segments) &&
    !!base &&
    typeof base === "object" &&
    typeof base.total === "number" &&
    !!status &&
    typeof status === "object" &&
    typeof status.message === "string" &&
    (status.tone === "idle" ||
      status.tone === "success" ||
      status.tone === "error") &&
    typeof data.report === "string"
  );
}

function readStoredResult(): StoredResult | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(RESULT_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    return isStoredResult(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredResult(result: StoredResult | null): void {
  if (typeof window === "undefined") return;

  try {
    if (result) {
      window.localStorage.setItem(RESULT_KEY, JSON.stringify(result));
    } else {
      window.localStorage.removeItem(RESULT_KEY);
    }
  } catch {
    // Result persistence is best effort.
  }
}

function buildReport(estimate: EnforcementResult): string {
  const config = TARIFFS[estimate.category];
  const loadUnit = getLoadUnit(config);
  const base = estimate.base;
  const multiplier = estimate.multiplier;

  const lines = [
    "CPDL — ENFORCEMENT ASSESSMENT (2× TARIFF)",
    `Sundry type: Enforcement (tariff × ${formatQuantity(multiplier)})`,
    `Tariff category: ${estimate.category}`,
    `Tariff subtype: ${getSubtypeLabel(estimate.category, estimate.subtype)}`,
    "",
    "REVISION PERIOD",
    `${formatDate(estimate.from)} to ${formatDate(estimate.to)}`,
    `Revision days: ${formatQuantity(estimate.days)}`,
    `Revision months: ${formatQuantity(estimate.totalMonths)} (${formatQuantity(
      estimate.days,
    )} days ÷ ${DAYS_PER_MONTH})`,
    "",
    "ASSESSED UNITS",
    `Load (L): ${formatQuantity(estimate.load)} ${loadUnit}`,
    `Days per month (D): ${formatQuantity(estimate.daysPerMonth)}`,
    `Hours per day (H): ${formatQuantity(estimate.hoursPerDay)}`,
    `Factor (F): ${formatQuantity(estimate.factorPercent)}% = ${formatQuantity(
      estimate.factor,
    )}`,
    `Revision months: ${formatQuantity(estimate.totalMonths)}`,
    `${formatQuantity(estimate.load)} ${loadUnit} × ${formatQuantity(
      estimate.daysPerMonth,
    )} days × ${formatQuantity(estimate.hoursPerDay)} hrs × ${formatQuantity(
      estimate.factorPercent,
    )}% × ${formatQuantity(estimate.totalMonths)} months = ${formatQuantity(
      estimate.units,
    )} ${estimate.unit}`,
    "",
    "BASE TARIFF CHARGES (BEFORE × 2)",
    ...estimate.segments.map(
      (segment) =>
        `${segment.label} (${formatDate(segment.from)} – ${formatDate(
          segment.to,
        )}, ${formatQuantity(segment.days)} days): ${formatQuantity(
          segment.units,
        )} ${estimate.unit} · base ${formatCurrency(segment.total)}`,
    ),
    ...estimate.rows.map(
      (row) =>
        `${row.label}: ${formatQuantity(row.units)} × ${formatCurrency(
          row.rate,
        )} = ${formatCurrency(row.amount)}`,
    ),
    `Energy charges (EC): ${formatCurrency(base.energy)}`,
    `Electricity duty (ED): ${formatCurrency(base.ed)}`,
    `MC: ${formatCurrency(base.mc)}`,
    `Fixed charges: ${formatCurrency(base.fixed)}`,
    `FPPCA (${formatQuantity(estimate.fppcaPercent)}% of energy + fixed): ${formatCurrency(
      base.fppca,
    )}`,
    `Base total: ${formatCurrency(base.total)}`,
    "",
    `ENFORCEMENT CHARGES (× ${formatQuantity(multiplier)})`,
    `Energy charges (EC): ${formatCurrency(estimate.energy)}`,
    `Electricity duty (ED): ${formatCurrency(estimate.ed)}`,
    `MC: ${formatCurrency(estimate.mc)}`,
    `Fixed charges: ${formatCurrency(estimate.fixed)}`,
    `FPPCA: ${formatCurrency(estimate.fppca)}`,
    "",
    `TOTAL TO BE CHARGED (2×): ${formatCurrency(estimate.total)}`,
    "",
    "Each charge head (EC, ED, MC, fixed charges and FPPCA) is doubled. Units are not doubled.",
    "Estimate only. Verify the applicable tariff order and SOP before official billing.",
  ];

  return lines.join("\n");
}

export function EnforcementCalculator() {
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [errors, setErrors] = useState<FormErrors>({});
  const [estimate, setEstimate] = useState<EnforcementResult | null>(null);
  const [status, setStatus] = useState<StatusState>(INITIAL_STATUS);
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const [historyStatus, setHistoryStatus] =
    useState<SaveCalculationStatus | null>(null);

  const reportRef = useRef("");
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formRef = useRef<FormState>(INITIAL_FORM);
  const hadDraft = useRef(false);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  useEffect(() => {
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

  useEffect(() => {
    const draft = readDraft();

    if (draft) {
      hadDraft.current = true;
      formRef.current = draft;
      setForm(draft);
      setStatus({
        tone: "idle",
        message:
          "Restored the values from your last case. Use Reset page to clear them.",
      });
    }

    setRestored(true);
  }, []);

  useEffect(() => {
    const stored = readStoredResult();
    if (!stored) return;

    setEstimate(stored.estimate);
    setStatus(stored.status);
    setHistoryStatus(stored.historyStatus);
    reportRef.current = stored.report;
  }, []);

  useEffect(() => {
    if (!restored) return;

    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
    } catch {
      // Draft persistence is best effort.
    }
  }, [form, restored]);

  useEffect(() => {
    const initialConsumer = readConsumer();
    let nextForm = formRef.current;
    let changed = false;

    if (!hadDraft.current && initialConsumer.load.trim() !== "") {
      nextForm = { ...nextForm, load: initialConsumer.load };
      changed = true;
    }

    if (
      isTariffKey(initialConsumer.rateCategory) &&
      nextForm.category !== initialConsumer.rateCategory
    ) {
      nextForm = {
        ...nextForm,
        category: initialConsumer.rateCategory,
        subtype: getDefaultSubtype(initialConsumer.rateCategory),
      };
      changed = true;
    }

    if (changed) {
      formRef.current = nextForm;
      setForm(nextForm);
    }

    function syncConsumer() {
      const consumer = readConsumer();
      let synced = formRef.current;
      let didChange = false;

      if (consumer.load.trim() !== "" && synced.load !== consumer.load) {
        synced = { ...synced, load: consumer.load };
        didChange = true;
      }

      if (
        isTariffKey(consumer.rateCategory) &&
        synced.category !== consumer.rateCategory
      ) {
        synced = {
          ...synced,
          category: consumer.rateCategory,
          subtype: getDefaultSubtype(consumer.rateCategory),
        };
        didChange = true;
      }

      if (!didChange) return;

      formRef.current = synced;
      setForm(synced);
      clearCalculatedState();
    }

    window.addEventListener(CONSUMER_UPDATED_EVENT, syncConsumer);

    return () => {
      window.removeEventListener(CONSUMER_UPDATED_EVENT, syncConsumer);
    };
  }, []);

  const config = TARIFFS[form.category];
  const unit = getConsumptionUnit(config);
  const loadUnit = getLoadUnit(config);
  const loadLabel = getLoadLabel(config);
  const subtypeOptions = getSubtypeOptions(form.category);

  const livePeriodDays = billingDays(form.from, form.to);
  const periodValid = livePeriodDays !== null && livePeriodDays > 0;
  const liveMonths = periodValid
    ? (livePeriodDays as number) / DAYS_PER_MONTH
    : 0;

  const liveLoad = parseNumber(form.load);
  const liveDaysPerMonth = parseNumber(form.daysPerMonth);
  const liveHoursPerDay = parseNumber(form.hoursPerDay);
  const liveFactorPercent = parseNumber(form.factorPercent);
  const liveFppcaPercent = parseNumber(form.fppcaPercent);

  const validLoad = liveLoad !== null && liveLoad > 0;
  const validDaysPerMonth =
    liveDaysPerMonth !== null &&
    liveDaysPerMonth > 0 &&
    liveDaysPerMonth <= 31;
  const validHoursPerDay =
    liveHoursPerDay !== null && liveHoursPerDay > 0 && liveHoursPerDay <= 24;
  const validFactor =
    liveFactorPercent !== null &&
    liveFactorPercent > 0 &&
    liveFactorPercent <= 100;

  const liveUnits =
    periodValid &&
    validLoad &&
    validDaysPerMonth &&
    validHoursPerDay &&
    validFactor
      ? Math.round(
          (liveLoad as number) *
            (liveDaysPerMonth as number) *
            (liveHoursPerDay as number) *
            ((liveFactorPercent as number) / 100) *
            liveMonths,
        )
      : null;

  const visibleCalculatedLoad =
    liveLoad !== null && Number.isFinite(liveLoad) && liveLoad >= 0
      ? liveLoad
      : null;

  function clearCopyTimer() {
    if (copyTimer.current) {
      clearTimeout(copyTimer.current);
      copyTimer.current = null;
    }
  }

  function markCopyState(next: CopyState) {
    clearCopyTimer();
    setCopyState(next);

    if (next !== "idle") {
      copyTimer.current = setTimeout(() => setCopyState("idle"), 1800);
    }
  }

  function clearCalculatedState() {
    setEstimate(null);
    setErrors({});
    setStatus(INITIAL_STATUS);
    setCopyState("idle");
    setHistoryStatus(null);
    reportRef.current = "";
    clearCopyTimer();
    writeStoredResult(null);
  }

  function updateField(field: ScalarField, value: string) {
    setForm({ ...form, [field]: value });
    clearCalculatedState();
  }

  function handleCategoryChange(category: TariffKey) {
    setForm({
      ...form,
      category,
      subtype: getDefaultSubtype(category),
    });

    const consumer = readConsumer();
    if (consumer.rateCategory !== category) {
      writeConsumer({ ...consumer, rateCategory: category });
    }

    clearCalculatedState();
  }

  function handleSubtypeChange(subtype: TariffSubtype) {
    setForm({ ...form, subtype });
    clearCalculatedState();
  }

  function handleReset() {
    hadDraft.current = false;
    setForm(INITIAL_FORM);
    writeConsumer(EMPTY_CONSUMER);
    clearCalculatedState();
    setStatus(INITIAL_STATUS);

    try {
      window.localStorage.removeItem(DRAFT_KEY);
    } catch {
      // Draft cleanup is best effort.
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors: FormErrors = {};
    const periodDays = billingDays(form.from, form.to);
    const load = parseNumber(form.load);
    const daysPerMonth = parseNumber(form.daysPerMonth);
    const hoursPerDay = parseNumber(form.hoursPerDay);
    const factorPercent = parseNumber(form.factorPercent);
    const fppcaPercent = parseNumber(form.fppcaPercent);

    if (!form.from || !form.to) {
      nextErrors.period = "Select both the from date and to date.";
    } else if (periodDays === null) {
      nextErrors.period = "Enter valid revision dates.";
    } else if (periodDays <= 0) {
      nextErrors.period = "The to date must be after the from date.";
    }

    if (load === null || load <= 0) {
      nextErrors.load = "Enter a load greater than zero.";
    }

    if (daysPerMonth === null || daysPerMonth <= 0 || daysPerMonth > 31) {
      nextErrors.daysPerMonth =
        "Enter working days per month greater than zero and up to 31.";
    }

    if (hoursPerDay === null || hoursPerDay <= 0 || hoursPerDay > 24) {
      nextErrors.hoursPerDay =
        "Enter supply hours per day greater than zero and up to 24.";
    }

    if (factorPercent === null || factorPercent <= 0 || factorPercent > 100) {
      nextErrors.factorPercent =
        "Enter a demand factor greater than zero and up to 100%.";
    }

    if (fppcaPercent === null) {
      nextErrors.fppcaPercent =
        "Enter a valid FPPCA percentage (negative values are allowed).";
    }

    if (
      Object.keys(nextErrors).length > 0 ||
      periodDays === null ||
      periodDays <= 0 ||
      load === null ||
      daysPerMonth === null ||
      hoursPerDay === null ||
      factorPercent === null ||
      fppcaPercent === null
    ) {
      setErrors(nextErrors);
      setEstimate(null);
      setCopyState("idle");
      reportRef.current = "";
      setStatus({
        tone: "error",
        message: nextErrors.period
          ? "Check the highlighted revision period and try again."
          : "Check the highlighted fields and try again.",
      });
      return;
    }

    const calculated = calculateEnforcement({
      category: form.category,
      subtype: form.subtype,
      from: form.from,
      to: form.to,
      load,
      daysPerMonth,
      hoursPerDay,
      factorPercent,
      fppcaPercent,
    });

    const effectiveEdRate =
      calculated.units > 0 ? calculated.ed / calculated.units : 0;
    const monthWord = calculated.totalMonths === 1 ? "month" : "months";

    const saveStatus = saveCalculation({
      category: calculated.category,
      subtype: calculated.subtype,
      from: calculated.from,
      to: calculated.to,
      days: calculated.days,
      units: calculated.units,
      load: calculated.load,
      fppca: calculated.fppca,
      fppcaPercent: calculated.fppcaPercent,
      edRate: effectiveEdRate,
      unit: calculated.unit,
      months: calculated.totalMonths,
      exactLimit: calculated.exactLimit,
      slabLimit: calculated.slabLimit,
      rows: calculated.rows,
      energy: calculated.energy,
      ed: calculated.ed,
      mc: calculated.mc,
      fixed: calculated.fixed,
      total: calculated.total,
      calculatedLoad: calculated.calculatedLoad,
      segments: calculated.segments,
      enforcement: {
        load: calculated.load,
        daysPerMonth: calculated.daysPerMonth,
        hoursPerDay: calculated.hoursPerDay,
        factorPercent: calculated.factorPercent,
        factor: calculated.factor,
        totalMonths: calculated.totalMonths,
        multiplier: calculated.multiplier,
        base: calculated.base,
      },
      note: `Enforcement (tariff × ${formatQuantity(
        calculated.multiplier,
      )}) · ${formatQuantity(calculated.load)} ${loadUnit} × ${formatQuantity(
        calculated.daysPerMonth,
      )} days × ${formatQuantity(calculated.hoursPerDay)} hrs × ${formatQuantity(
        calculated.factorPercent,
      )}% × ${formatQuantity(calculated.totalMonths)} ${monthWord} (${formatQuantity(
        calculated.days,
      )} days)`,
    });

    const nextStatus: StatusState = {
      tone: "success",
      message:
        saveStatus === "unavailable"
          ? `Assessed ${formatQuantity(
              calculated.units,
            )} ${calculated.unit} over ${formatQuantity(
              calculated.days,
            )} days. To be charged ${formatCurrency(
              calculated.base.total,
            )} × ${calculated.multiplier} = ${formatCurrency(
              calculated.total,
            )}. The result could not be saved to browser history.`
          : saveStatus === "duplicate"
            ? `Assessed ${formatQuantity(
                calculated.units,
              )} ${calculated.unit} over ${formatQuantity(
                calculated.days,
              )} days. To be charged ${formatCurrency(
                calculated.base.total,
              )} × ${calculated.multiplier} = ${formatCurrency(
                calculated.total,
              )}. This calculation is already in history.`
            : `Assessed ${formatQuantity(
                calculated.units,
              )} ${calculated.unit} over ${formatQuantity(
                calculated.days,
              )} days. To be charged ${formatCurrency(
                calculated.base.total,
              )} × ${calculated.multiplier} = ${formatCurrency(
                calculated.total,
              )} and saved to history.`,
    };

    setEstimate(calculated);
    setErrors({});
    setCopyState("idle");
    setHistoryStatus(saveStatus);
    setStatus(nextStatus);
    reportRef.current = buildReport(calculated);
    writeStoredResult({
      estimate: calculated,
      report: reportRef.current,
      status: nextStatus,
      historyStatus: saveStatus,
    });
  }

  async function handleCopy() {
    if (!estimate || !reportRef.current) return;

    try {
      await navigator.clipboard.writeText(reportRef.current);
      markCopyState("copied");
    } catch {
      markCopyState("error");
    }
  }

  const hasEstimate = estimate !== null;
  const shownUnit = hasEstimate ? estimate.unit : unit;
  const copyLabel =
    copyState === "copied"
      ? "Copied"
      : copyState === "error"
        ? "Copy failed"
        : "Copy report";

  const statusIcon =
    status.tone === "success" ? (
      <CircleCheck size={14} strokeWidth={1.8} aria-hidden="true" />
    ) : status.tone === "error" ? (
      <CircleAlert size={14} strokeWidth={1.8} aria-hidden="true" />
    ) : (
      <Info size={14} strokeWidth={1.8} aria-hidden="true" />
    );

  const previewMonths =
    liveMonths > 0
      ? `${formatQuantity(liveMonths)} ${
          liveMonths === 1 ? "month" : "months"
        }`
      : "—";

  const previewFormula =
    liveUnits !== null
      ? `${formatQuantity(liveLoad as number)} ${loadUnit} × ${formatQuantity(
          liveDaysPerMonth as number,
        )} days/month × ${formatQuantity(
          liveHoursPerDay as number,
        )} hrs/day × ${formatQuantity(
          liveFactorPercent as number,
        )}% × ${formatQuantity(liveMonths)} ${
          liveMonths === 1 ? "month" : "months"
        } (${formatQuantity(livePeriodDays as number)} days) = ${formatQuantity(
          liveUnits,
        )} ${shownUnit}`
      : "Select the revision period and enter load, days, hours and factor to preview the assessed units.";

  const liveFactorReadout = validFactor
    ? formatQuantity((liveFactorPercent as number) / 100)
    : "—";

  return (
    <div className="calc-grid">
      <form className="card form-card" onSubmit={handleSubmit} noValidate>
        <div className="card-head">
          <div className="card-heading">
            <span className="card-index">01</span>
            <div>
              <h2>Enforcement assessment inputs</h2>
            </div>
          </div>
        </div>

        <div className="card-body">
          <fieldset className="form-section">
            <legend className="sr-only">Revision period</legend>

            <div className="period-grid">
              <div className="field">
                <label className="field-label" htmlFor="enforcement-from">
                  From date
                </label>
                <input
                  id="enforcement-from"
                  className="control"
                  type="date"
                  value={form.from}
                  onChange={(event) =>
                    updateField("from", event.target.value)
                  }
                  aria-invalid={errors.period ? true : undefined}
                  aria-describedby={
                    errors.period ? "enforcement-period-error" : undefined
                  }
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="enforcement-to">
                  To date
                </label>
                <input
                  id="enforcement-to"
                  className="control"
                  type="date"
                  value={form.to}
                  onChange={(event) => updateField("to", event.target.value)}
                  aria-invalid={errors.period ? true : undefined}
                  aria-describedby={
                    errors.period ? "enforcement-period-error" : undefined
                  }
                />
              </div>

              <div className="field">
                <span className="field-label">Days</span>
                <div
                  className={`readout${!periodValid ? " is-empty" : ""}`}
                >
                  <strong>
                    {periodValid
                      ? formatQuantity(livePeriodDays as number)
                      : "—"}
                  </strong>
                  <span className="readout-unit">days</span>
                </div>
              </div>
            </div>

            {errors.period ? (
              <p className="field-error" id="enforcement-period-error">
                <CircleAlert size={12} strokeWidth={2} aria-hidden="true" />
                {errors.period}
              </p>
            ) : null}

            <div className="assessment-summary" aria-live="polite">
              <div className="assessment-summary-head">
                <div>
                  <span className="assessment-summary-kicker">
                    Assessed units preview
                  </span>
                  <strong>
                    {liveUnits !== null
                      ? `${formatQuantity(liveUnits)} ${shownUnit}`
                      : "Waiting for complete inputs"}
                  </strong>
                </div>
                <span className="basis-badge">
                  Tariff × {ENFORCEMENT_MULTIPLIER}
                </span>
              </div>

              <p>{previewFormula}</p>

              <div className="assessment-summary-meta">
                <div>
                  <span>Revision days</span>
                  <strong>
                    {periodValid
                      ? formatQuantity(livePeriodDays as number)
                      : "—"}
                  </strong>
                </div>
                <div>
                  <span>Revision months</span>
                  <strong>{previewMonths}</strong>
                </div>
                <div>
                  <span>Enforcement multiplier</span>
                  <strong>× {ENFORCEMENT_MULTIPLIER}</strong>
                </div>
              </div>
            </div>
          </fieldset>
        </div>

        <div className="card-body assessment-billing">
          <fieldset className="form-section">
            <legend className="form-section-title">Tariff &amp; inputs</legend>
            <p className="form-section-note">
              Enter the load, days per month, hours per day and demand factor.
              The assessed units are billed with the tariff in force for each
              part of the revision period, then EC, ED, MC, fixed charges and
              FPPCA are each doubled.
            </p>

            <div className="field">
              <label className="field-label" htmlFor="enforcement-category">
                Tariff category
              </label>
              <div className="select-wrap">
                <select
                  id="enforcement-category"
                  className="control"
                  value={form.category}
                  onChange={(event) =>
                    handleCategoryChange(event.target.value as TariffKey)
                  }
                >
                  {TARIFF_GROUPS.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.keys.map((key) => (
                        <option key={key} value={key}>
                          {key}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <ChevronDown size={16} strokeWidth={1.8} aria-hidden="true" />
              </div>
            </div>

            {subtypeOptions.length > 0 ? (
              <div className="field subtype-field">
                <label className="field-label" htmlFor="enforcement-subtype">
                  Tariff subtype
                </label>
                <div className="select-wrap">
                  <select
                    id="enforcement-subtype"
                    className="control"
                    value={form.subtype}
                    onChange={(event) =>
                      handleSubtypeChange(event.target.value as TariffSubtype)
                    }
                  >
                    {subtypeOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={16} strokeWidth={1.8} aria-hidden="true" />
                </div>
              </div>
            ) : null}

            <div className="form-grid">
              <div className="field">
                <label className="field-label" htmlFor="enforcement-load">
                  {loadLabel}
                </label>
                <div className="input-group">
                  <input
                    id="enforcement-load"
                    className="control control-suffix"
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    value={form.load}
                    onChange={(event) =>
                      updateField("load", event.target.value)
                    }
                    aria-invalid={errors.load ? true : undefined}
                    aria-describedby={
                      errors.load ? "enforcement-load-error" : undefined
                    }
                  />
                  <span className="affix affix-suffix">{loadUnit}</span>
                </div>
                {errors.load ? (
                  <p className="field-error" id="enforcement-load-error">
                    <CircleAlert
                      size={12}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    {errors.load}
                  </p>
                ) : (
                  <p className="form-section-note field-helper">
                    Load (L) used in the enforcement formula.
                  </p>
                )}
              </div>

              <div className="field">
                <label className="field-label" htmlFor="enforcement-days">
                  Days per month (D)
                </label>
                <div className="input-group">
                  <input
                    id="enforcement-days"
                    className="control control-suffix"
                    type="number"
                    min="0.01"
                    max="31"
                    step="0.01"
                    inputMode="decimal"
                    value={form.daysPerMonth}
                    onChange={(event) =>
                      updateField("daysPerMonth", event.target.value)
                    }
                    aria-invalid={errors.daysPerMonth ? true : undefined}
                    aria-describedby={
                      errors.daysPerMonth
                        ? "enforcement-daysPerMonth-error"
                        : undefined
                    }
                  />
                  <span className="affix affix-suffix">days</span>
                </div>
                {errors.daysPerMonth ? (
                  <p
                    className="field-error"
                    id="enforcement-daysPerMonth-error"
                  >
                    <CircleAlert
                      size={12}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    {errors.daysPerMonth}
                  </p>
                ) : (
                  <p className="form-section-note field-helper">
                    Working days per month, e.g. 30 for domestic or 25 for
                    general non-residential.
                  </p>
                )}
              </div>

              <div className="field">
                <label className="field-label" htmlFor="enforcement-hours">
                  Hours per day (H)
                </label>
                <div className="input-group">
                  <input
                    id="enforcement-hours"
                    className="control control-suffix"
                    type="number"
                    min="0.01"
                    max="24"
                    step="0.01"
                    inputMode="decimal"
                    value={form.hoursPerDay}
                    onChange={(event) =>
                      updateField("hoursPerDay", event.target.value)
                    }
                    aria-invalid={errors.hoursPerDay ? true : undefined}
                    aria-describedby={
                      errors.hoursPerDay
                        ? "enforcement-hoursPerDay-error"
                        : undefined
                    }
                  />
                  <span className="affix affix-suffix">hrs</span>
                </div>
                {errors.hoursPerDay ? (
                  <p
                    className="field-error"
                    id="enforcement-hoursPerDay-error"
                  >
                    <CircleAlert
                      size={12}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    {errors.hoursPerDay}
                  </p>
                ) : (
                  <p className="form-section-note field-helper">
                    Supply hours per day, e.g. 8, 12, 20 or 24.
                  </p>
                )}
              </div>

              <div className="field">
                <label
                  className="field-label"
                  htmlFor="enforcement-factor"
                >
                  Demand factor (F)
                </label>
                <div className="input-group">
                  <input
                    id="enforcement-factor"
                    className="control control-suffix"
                    type="number"
                    min="0.01"
                    max="100"
                    step="0.01"
                    inputMode="decimal"
                    value={form.factorPercent}
                    onChange={(event) =>
                      updateField("factorPercent", event.target.value)
                    }
                    aria-invalid={errors.factorPercent ? true : undefined}
                    aria-describedby={
                      errors.factorPercent
                        ? "enforcement-factor-error"
                        : undefined
                    }
                  />
                  <span className="affix affix-suffix">%</span>
                </div>
                {errors.factorPercent ? (
                  <p className="field-error" id="enforcement-factor-error">
                    <CircleAlert
                      size={12}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    {errors.factorPercent}
                  </p>
                ) : (
                  <p className="form-section-note field-helper">
                    Enter as a percentage: 40 means 40% (0.40 in the formula).
                  </p>
                )}
              </div>

              <div className="field">
                <label className="field-label" htmlFor="enforcement-fppca">
                  FPPCA percentage
                </label>
                <div className="input-group">
                  <input
                    id="enforcement-fppca"
                    className="control control-suffix"
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    value={form.fppcaPercent}
                    onChange={(event) =>
                      updateField("fppcaPercent", event.target.value)
                    }
                    aria-invalid={errors.fppcaPercent ? true : undefined}
                    aria-describedby={
                      errors.fppcaPercent
                        ? "enforcement-fppca-error"
                        : undefined
                    }
                  />
                  <span className="affix affix-suffix">%</span>
                </div>
                {errors.fppcaPercent ? (
                  <p className="field-error" id="enforcement-fppca-error">
                    <CircleAlert
                      size={12}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    {errors.fppcaPercent}
                  </p>
                ) : (
                  <p className="form-section-note field-helper">
                    Applied to base energy + fixed charges, then doubled.
                  </p>
                )}
              </div>

              <div className="field">
                <span className="field-label">
                  Fixed-charge load (100%)
                </span>
                <div
                  className={`readout${
                    visibleCalculatedLoad === null ? " is-empty" : ""
                  }`}
                >
                  <strong>
                    {visibleCalculatedLoad !== null
                      ? formatQuantity(visibleCalculatedLoad)
                      : "—"}
                  </strong>
                  <span className="readout-unit">{loadUnit}</span>
                </div>
              </div>

              <div className="field">
                <span className="field-label">Factor used in formula</span>
                <div className={`readout${validFactor ? "" : " is-empty"}`}>
                  <strong>{liveFactorReadout}</strong>
                  <span className="readout-unit">×</span>
                </div>
              </div>

              <div className="field">
                <span className="field-label">Assessed consumption</span>
                <div className={`readout${liveUnits === null ? " is-empty" : ""}`}>
                  <strong>
                    {liveUnits !== null ? formatQuantity(liveUnits) : "—"}
                  </strong>
                  <span className="readout-unit">{unit}</span>
                </div>
                <p className="form-section-note field-helper">
                  {periodValid
                    ? `Revision months: ${previewMonths} (${formatQuantity(
                        livePeriodDays as number,
                      )} days ÷ ${DAYS_PER_MONTH})`
                    : "Select the revision period to derive revision months."}
                </p>
              </div>
            </div>
          </fieldset>
        </div>

        <div className="form-actions">
          <button
            className="btn btn-ghost"
            type="button"
            onClick={handleReset}
            title="Clear credentials, inputs and result for a new case"
          >
            <RotateCcw size={15} strokeWidth={1.8} aria-hidden="true" />
            Reset page
          </button>
          <button className="btn btn-primary" type="submit">
            <Calculator size={15} strokeWidth={1.8} aria-hidden="true" />
            Calculate enforcement bill
          </button>
        </div>
      </form>

      <aside className="result-column" aria-label="Enforcement estimate">
        <div className="print-only print-case">
          <span>CPDL enforcement billing</span>
          <strong>
            Sundry type: Enforcement (tariff × {ENFORCEMENT_MULTIPLIER})
          </strong>
        </div>

        <section className="card estimate-card">
          <div className="estimate-total">
            <div className="estimate-total-top">
              <span className="estimate-kicker">
                Enforcement total (× {ENFORCEMENT_MULTIPLIER})
              </span>
              <span className="approx-badge">Approx.</span>
            </div>

            <div
              className={`estimate-amount${hasEstimate ? "" : " is-empty"}`}
            >
              {hasEstimate ? formatCurrency(estimate.total) : "₹ —"}
            </div>

            <p className="estimate-caption">
              {hasEstimate
                ? `${formatQuantity(estimate.units)} ${
                    estimate.unit
                  } assessed over ${formatQuantity(
                    estimate.days,
                  )} days (${formatQuantity(
                    estimate.totalMonths,
                  )} months) · base ${formatCurrency(
                    estimate.base.total,
                  )} × ${estimate.multiplier} = ${formatCurrency(
                    estimate.total,
                  )}.`
                : "Enter the revision period, load, days, hours and factor to generate the enforcement bill."}
            </p>

            <div className="estimate-meta">
              <div>
                <span>Days</span>
                <strong>
                  {hasEstimate
                    ? formatQuantity(estimate.days)
                    : periodValid
                      ? formatQuantity(livePeriodDays as number)
                      : "—"}
                </strong>
              </div>
              <div>
                <span>Revision months</span>
                <strong>
                  {hasEstimate
                    ? formatQuantity(estimate.totalMonths)
                    : liveMonths > 0
                      ? formatQuantity(liveMonths)
                      : "—"}
                </strong>
              </div>
              <div>
                <span>Multiplier</span>
                <strong>× {ENFORCEMENT_MULTIPLIER}</strong>
              </div>
            </div>
          </div>

          <div className="estimate-body">
            <div className="estimate-basis">
              <span>Assessment formula</span>
              <strong>
                {hasEstimate
                  ? `${formatQuantity(estimate.load)} ${loadUnit} × ${formatQuantity(
                      estimate.daysPerMonth,
                    )} days/month × ${formatQuantity(
                      estimate.hoursPerDay,
                    )} hrs/day × ${formatQuantity(
                      estimate.factorPercent,
                    )}% × ${formatQuantity(estimate.totalMonths)} ${
                      estimate.totalMonths === 1 ? "month" : "months"
                    }`
                  : "No assessment yet"}
              </strong>
              <p>
                {hasEstimate
                  ? `= ${formatQuantity(estimate.units)} ${
                      estimate.unit
                    } assessed over ${formatQuantity(
                      estimate.days,
                    )} days. EC, ED, MC, fixed charges and FPPCA are each doubled (× ${
                      estimate.multiplier
                    }).`
                  : "The assessed units use load × days per month × hours per day × factor × revision months, then the tariff is doubled."}
              </p>
            </div>

            <div className="line-items">
              <div className="line-item">
                <div>
                  <span className="line-item-label">
                    Energy charges (EC) × {ENFORCEMENT_MULTIPLIER}
                  </span>
                  <span className="line-item-meta">
                    {hasEstimate
                      ? `Base ${formatCurrency(
                          estimate.base.energy,
                        )} × ${estimate.multiplier}`
                      : "Slab/flat energy rates × 2"}
                  </span>
                </div>
                <span
                  className={`line-item-value${
                    hasEstimate ? "" : " is-empty"
                  }`}
                >
                  {hasEstimate ? formatCurrency(estimate.energy) : "—"}
                </span>
              </div>

              <div className="line-item">
                <div>
                  <span className="line-item-label">
                    Electricity duty (ED) × {ENFORCEMENT_MULTIPLIER}
                  </span>
                  <span className="line-item-meta">
                    {hasEstimate
                      ? `Base ${formatCurrency(
                          estimate.base.ed,
                        )} × ${estimate.multiplier}`
                      : "By tariff category"}
                  </span>
                </div>
                <span
                  className={`line-item-value${
                    hasEstimate ? "" : " is-empty"
                  }`}
                >
                  {hasEstimate ? formatCurrency(estimate.ed) : "—"}
                </span>
              </div>

              <div className="line-item">
                <div>
                  <span className="line-item-label">
                    MC × {ENFORCEMENT_MULTIPLIER}
                  </span>
                  <span className="line-item-meta">
                    {hasEstimate
                      ? `Base ${formatCurrency(
                          estimate.base.mc,
                        )} × ${estimate.multiplier}`
                      : "Per unit by tariff period"}
                  </span>
                </div>
                <span
                  className={`line-item-value${
                    hasEstimate ? "" : " is-empty"
                  }`}
                >
                  {hasEstimate ? formatCurrency(estimate.mc) : "—"}
                </span>
              </div>

              <div className="line-item">
                <div>
                  <span className="line-item-label">
                    Fixed charges × {ENFORCEMENT_MULTIPLIER}
                  </span>
                  <span className="line-item-meta">
                    {hasEstimate
                      ? `Base ${formatCurrency(
                          estimate.base.fixed,
                        )} × ${estimate.multiplier}`
                      : "Monthly fixed charge × months × 2"}
                  </span>
                </div>
                <span
                  className={`line-item-value${
                    hasEstimate ? "" : " is-empty"
                  }`}
                >
                  {hasEstimate ? formatCurrency(estimate.fixed) : "—"}
                </span>
              </div>

              <div className="line-item">
                <div>
                  <span className="line-item-label">
                    FPPCA × {ENFORCEMENT_MULTIPLIER}
                  </span>
                  <span className="line-item-meta">
                    {hasEstimate
                      ? `Base ${formatCurrency(
                          estimate.base.fppca,
                        )} · ${formatQuantity(
                          estimate.fppcaPercent,
                        )}% of energy + fixed`
                      : "Percentage of energy + fixed charges"}
                  </span>
                </div>
                <span
                  className={`line-item-value${
                    hasEstimate ? "" : " is-empty"
                  }`}
                >
                  {hasEstimate ? formatCurrency(estimate.fppca) : "—"}
                </span>
              </div>
            </div>

            <div className={`estimate-status ${status.tone}`} aria-live="polite">
              {statusIcon}
              <p>{status.message}</p>
            </div>

            {historyStatus === "unavailable" ? (
              <p className="history-save-note">
                <AlertTriangle size={13} strokeWidth={1.8} aria-hidden="true" />
                Browser storage is unavailable; print or copy this result.
              </p>
            ) : null}

            <div className="estimate-actions">
              <button
                className="btn btn-secondary btn-print"
                type="button"
                onClick={() => window.print()}
                disabled={!hasEstimate}
              >
                <Printer size={16} strokeWidth={1.8} aria-hidden="true" />
                Print / save PDF
              </button>
              <button
                className="btn btn-secondary btn-sm btn-copy"
                type="button"
                onClick={handleCopy}
                disabled={!hasEstimate}
              >
                {copyState === "copied" ? (
                  <Check size={14} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Copy size={14} strokeWidth={1.8} aria-hidden="true" />
                )}
                {copyLabel}
              </button>
            </div>
          </div>

          {hasEstimate ? (
            <div className="print-only print-parameters">
              <div>
                <span>Revision period</span>
                <strong>
                  {formatDate(estimate.from)} – {formatDate(estimate.to)}
                </strong>
              </div>
              <div>
                <span>Revision days / months</span>
                <strong>
                  {formatQuantity(estimate.days)} days ·{" "}
                  {formatQuantity(estimate.totalMonths)} months
                </strong>
              </div>
              <div>
                <span>Load (L)</span>
                <strong>
                  {formatQuantity(estimate.load)} {loadUnit}
                </strong>
              </div>
              <div>
                <span>Days / month (D)</span>
                <strong>{formatQuantity(estimate.daysPerMonth)}</strong>
              </div>
              <div>
                <span>Hours / day (H)</span>
                <strong>{formatQuantity(estimate.hoursPerDay)}</strong>
              </div>
              <div>
                <span>Factor (F)</span>
                <strong>
                  {formatQuantity(estimate.factorPercent)}% (
                  {formatQuantity(estimate.factor)})
                </strong>
              </div>
              <div>
                <span>Assessed units</span>
                <strong>
                  {formatQuantity(estimate.units)} {estimate.unit}
                </strong>
              </div>
              <div>
                <span>Tariff category</span>
                <strong>
                  {estimate.category} ·{" "}
                  {getSubtypeLabel(estimate.category, estimate.subtype)}
                </strong>
              </div>
            </div>
          ) : null}
        </section>
      </aside>

      <BillBreakup estimate={estimate} />

      <section className="card assessment-card">
        <div className="card-head">
          <div className="card-heading">
            <span className="card-index">03</span>
            <div>
              <h2>Enforcement assessment</h2>
              <p className="card-sub">
                How the assessed units and the doubled tariff amount were
                built.
              </p>
            </div>
          </div>
        </div>

        {hasEstimate ? (
          <div className="assessment-card-body">
            <div className="table-wrap">
              <table className="data-table assessment-table">
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">Tariff period</th>
                    <th scope="col">From</th>
                    <th scope="col">To</th>
                    <th scope="col" className="num">
                      Days
                    </th>
                    <th scope="col" className="num">
                      Months
                    </th>
                    <th scope="col" className="num">
                      Units
                    </th>
                    <th scope="col" className="num">
                      Base tariff
                    </th>
                    <th scope="col" className="num">
                      Enforcement (× {estimate.multiplier})
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {estimate.segments.map((segment, index) => (
                    <tr key={segment.id}>
                      <td className="reading-index">{index + 1}</td>
                      <td>{segment.label}</td>
                      <td>{formatDate(segment.from)}</td>
                      <td>{formatDate(segment.to)}</td>
                      <td className="num">{formatQuantity(segment.days)}</td>
                      <td className="num">
                        {formatQuantity(segment.months)}
                      </td>
                      <td className="num">
                        {formatQuantity(segment.units)} {estimate.unit}
                      </td>
                      <td className="num">
                        {formatCurrency(segment.total)}
                      </td>
                      <td className="num amount">
                        {formatCurrency(segment.total * estimate.multiplier)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="assessment-outcome">
              <div>
                <span>Load (L)</span>
                <strong>
                  {formatQuantity(estimate.load)} {loadUnit}
                </strong>
              </div>
              <div>
                <span>Days per month (D)</span>
                <strong>{formatQuantity(estimate.daysPerMonth)}</strong>
              </div>
              <div>
                <span>Hours per day (H)</span>
                <strong>{formatQuantity(estimate.hoursPerDay)}</strong>
              </div>
              <div>
                <span>Demand factor (F)</span>
                <strong>
                  {formatQuantity(estimate.factorPercent)}% ={" "}
                  {formatQuantity(estimate.factor)}
                </strong>
              </div>
              <div>
                <span>Revision days</span>
                <strong>{formatQuantity(estimate.days)}</strong>
              </div>
              <div>
                <span>Revision months</span>
                <strong>{formatQuantity(estimate.totalMonths)}</strong>
              </div>
              <div>
                <span>Assessed units</span>
                <strong>
                  {formatQuantity(estimate.units)} {estimate.unit}
                </strong>
              </div>
              <div>
                <span>Base tariff total</span>
                <strong>{formatCurrency(estimate.base.total)}</strong>
              </div>
              <div>
                <span>Total to be charged (× {estimate.multiplier})</span>
                <strong>{formatCurrency(estimate.total)}</strong>
              </div>
            </div>

            <p className="assessment-footnote">
              Assessed units = load × days per month × hours per day × demand
              factor × revision months. Revision months are the revision days ÷{" "}
              {DAYS_PER_MONTH}. The period is split at tariff-period cut-offs;
              each part is billed with the tariff in force on its dates, and
              slab limits and fixed charges are applied for that part&apos;s
              months. Energy charges, electricity duty, MC, fixed charges and
              FPPCA are then doubled. Segment amounts exclude FPPCA, which is
              calculated on total base energy + fixed charges.
            </p>
          </div>
        ) : (
          <div className="card-body">
            <p className="assessment-placeholder">
              Complete the calculation to see the tariff-period units and
              base-versus-enforcement amounts.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
