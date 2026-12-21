"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  Plus,
  Printer,
  RotateCcw,
  Trash2,
} from "lucide-react";
import {
  FIXED_LOAD_FACTOR,
  TARIFFS,
  TARIFF_GROUPS,
  getConsumptionUnit,
  getDefaultSubtype,
  getLoadLabel,
  getLoadUnit,
  getSubtypeLabel,
  getSubtypeOptions,
  getTariffPeriod,
  tariffPeriodFor,
  type TariffKey,
  type TariffSubtype,
} from "@/lib/tariff";
import {
  ENFORCEMENT_MULTIPLIER,
  MAX_REVISION_ROWS,
  addMonthsToIso,
  calculateEnforcement,
  type EnforcementResult,
  type RevisionRowInput,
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

interface RevisionRow {
  id: string;
  date: string;
  months: string;
}

interface FormState {
  rows: RevisionRow[];
  category: TariffKey;
  subtype: TariffSubtype;
  load: string;
  days: string;
  hours: string;
  factorPercent: string;
  fppcaPercent: string;
}

interface FormErrors {
  rows?: string;
  rowErrors?: Record<string, string>;
  load?: string;
  days?: string;
  hours?: string;
  factorPercent?: string;
  fppcaPercent?: string;
}

type ScalarField =
  | "load"
  | "days"
  | "hours"
  | "factorPercent"
  | "fppcaPercent";
type RevisionField = "date" | "months";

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

function emptyRow(id: string): RevisionRow {
  return { id, date: "", months: "" };
}

const INITIAL_FORM: FormState = {
  rows: [{ id: "revision-1", date: "", months: "1" }],
  category: "LTDS-II",
  subtype: getDefaultSubtype("LTDS-II"),
  load: "5",
  days: "30",
  hours: "8",
  factorPercent: "40",
  fppcaPercent: "0",
};

const INITIAL_STATUS: StatusState = {
  tone: "idle",
  message:
    "Enter the load, days, hours, factor and bill revision rows, then calculate the enforcement bill.",
};

const DRAFT_KEY = "cpdl-enforcement-draft-v1";
const RESULT_KEY = "cpdl-enforcement-result-v1";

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

function isValidIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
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
    if (!Array.isArray(data.rows) || data.rows.length === 0) return null;

    const rows = data.rows.slice(0, MAX_REVISION_ROWS).map((value, index) => {
      const row =
        typeof value === "object" && value !== null
          ? (value as Record<string, unknown>)
          : {};

      return {
        id: asString(row.id, `revision-${index + 1}`),
        date: asString(row.date),
        months: asString(row.months),
      };
    });

    return {
      rows,
      category,
      subtype: asString(
        data.subtype,
        getDefaultSubtype(category),
      ) as TariffSubtype,
      load: asString(data.load, INITIAL_FORM.load),
      days: asString(data.days, INITIAL_FORM.days),
      hours: asString(data.hours, INITIAL_FORM.hours),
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
  const enforcement = estimate?.enforcement as
    | Record<string, unknown>
    | undefined;
  const status = data.status as Record<string, unknown> | undefined;

  return (
    !!estimate &&
    typeof estimate === "object" &&
    typeof estimate.category === "string" &&
    isTariffKey(estimate.category) &&
    typeof estimate.total === "number" &&
    typeof estimate.units === "number" &&
    (estimate.unit === "kWh" || estimate.unit === "kVAh") &&
    Array.isArray(estimate.rows) &&
    Array.isArray(estimate.segments) &&
    !!enforcement &&
    typeof enforcement === "object" &&
    typeof enforcement.totalMonths === "number" &&
    Array.isArray(enforcement.rows) &&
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

function nextRowNumber(rows: RevisionRow[]): number {
  let max = rows.length;

  for (const row of rows) {
    const match = /^revision-(\d+)$/.exec(row.id);
    if (match) max = Math.max(max, Number(match[1]));
  }

  return max + 1;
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
    "BILL REVISION ROWS",
    ...estimate.segments.map(
      (segment) =>
        `${formatDate(segment.date)} · ${formatQuantity(segment.months)} ${
          segment.months === 1 ? "month" : "months"
        } · ${segment.label} · ${formatQuantity(segment.units)} ${estimate.unit} · base ${formatCurrency(
          segment.total,
        )}`,
    ),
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
    )}% × ${formatQuantity(estimate.totalMonths)} ${
      estimate.totalMonths === 1 ? "month" : "months"
    } = ${formatQuantity(estimate.units)} ${estimate.unit}`,
    "",
    "BASE TARIFF CHARGES (BEFORE × 2)",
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

function rowPeriodLabel(date: string): string {
  if (!isValidIsoDate(date)) return "—";
  return getTariffPeriod(tariffPeriodFor(date)).label;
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
  const nextRowId = useRef(2);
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
      nextRowId.current = nextRowNumber(draft.rows);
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

      if (
        consumer.load.trim() !== "" &&
        synced.load !== consumer.load
      ) {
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

  const liveLoad = parseNumber(form.load);
  const liveDays = parseNumber(form.days);
  const liveHours = parseNumber(form.hours);
  const liveFactorPercent = parseNumber(form.factorPercent);
  const liveFppcaPercent = parseNumber(form.fppcaPercent);

  const validLoad = liveLoad !== null && liveLoad > 0;
  const validDays = liveDays !== null && liveDays > 0 && liveDays <= 31;
  const validHours = liveHours !== null && liveHours > 0 && liveHours <= 24;
  const validFactor =
    liveFactorPercent !== null &&
    liveFactorPercent > 0 &&
    liveFactorPercent <= 100;

  const rowPreviews = useMemo(
    () =>
      form.rows.map((row) => {
        const monthsValue = parseNumber(row.months);
        const dateValid = isValidIsoDate(row.date);
        const monthsValid = monthsValue !== null && monthsValue > 0;

        return {
          row,
          monthsValue,
          dateValid,
          monthsValid,
          periodLabel: rowPeriodLabel(row.date),
        };
      }),
    [form.rows],
  );

  const totalMonths = rowPreviews.reduce(
    (sum, preview) =>
      preview.monthsValid && preview.monthsValue !== null
        ? sum + preview.monthsValue
        : sum,
    0,
  );
  const liveEndDate =
    rowPreviews.length > 0 && totalMonths > 0
      ? rowPreviews
          .filter(
            (preview) =>
              preview.dateValid &&
              preview.monthsValid &&
              preview.monthsValue !== null,
          )
          .map((preview) =>
            addMonthsToIso(preview.row.date, preview.monthsValue ?? 0),
          )
          .sort()
          .at(-1) ?? ""
      : "";

  const liveUnits =
    validLoad &&
    validDays &&
    validHours &&
    validFactor &&
    totalMonths > 0 &&
    rowPreviews.every((preview) => preview.dateValid && preview.monthsValid)
      ? Math.round(
          (liveLoad as number) *
            (liveDays as number) *
            (liveHours as number) *
            ((liveFactorPercent as number) / 100) *
            totalMonths,
        )
      : null;

  const visibleCalculatedLoad =
    liveLoad !== null && Number.isFinite(liveLoad) && liveLoad >= 0
      ? liveLoad * FIXED_LOAD_FACTOR
      : null;

  const invalidRowPreviews = rowPreviews.filter(
    (preview) => !preview.dateValid || !preview.monthsValid,
  );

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

  function updateRow(id: string, field: RevisionField, value: string) {
    setForm({
      ...form,
      rows: form.rows.map((row) =>
        row.id === id ? { ...row, [field]: value } : row,
      ),
    });
    clearCalculatedState();
  }

  function addRow() {
    if (form.rows.length >= MAX_REVISION_ROWS) return;

    setForm({
      ...form,
      rows: [...form.rows, emptyRow(`revision-${nextRowId.current++}`)],
    });
    clearCalculatedState();
  }

  function removeRow(id: string) {
    if (form.rows.length <= 1) return;

    setForm({
      ...form,
      rows: form.rows.filter((row) => row.id !== id),
    });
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
    nextRowId.current = 2;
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
    const rowErrors: Record<string, string> = {};
    const validRows: RevisionRowInput[] = [];

    form.rows.forEach((row) => {
      const monthsValue = parseNumber(row.months);
      const dateValid = isValidIsoDate(row.date);
      const monthsValid = monthsValue !== null && monthsValue > 0;

      if (!dateValid && !monthsValid) {
        rowErrors[row.id] = "Select a bill revision date and enter months greater than zero.";
      } else if (!dateValid) {
        rowErrors[row.id] = "Select a valid bill revision date.";
      } else if (!monthsValid) {
        rowErrors[row.id] = "Enter the bill revision time in months (greater than zero).";
      } else {
        validRows.push({
          id: row.id,
          date: row.date,
          months: monthsValue as number,
        });
      }
    });

    if (Object.keys(rowErrors).length > 0) {
      nextErrors.rowErrors = rowErrors;
      nextErrors.rows =
        "Fix the highlighted revision rows, or remove the rows that are not needed.";
    }

    const load = parseNumber(form.load);
    const days = parseNumber(form.days);
    const hours = parseNumber(form.hours);
    const factorPercent = parseNumber(form.factorPercent);
    const fppcaPercent = parseNumber(form.fppcaPercent);

    if (load === null || load <= 0) {
      nextErrors.load = "Enter a load greater than zero.";
    }

    if (days === null || days <= 0 || days > 31) {
      nextErrors.days = "Enter working days per month greater than zero and up to 31.";
    }

    if (hours === null || hours <= 0 || hours > 24) {
      nextErrors.hours = "Enter supply hours per day greater than zero and up to 24.";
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
      validRows.length === 0 ||
      load === null ||
      days === null ||
      hours === null ||
      factorPercent === null ||
      fppcaPercent === null
    ) {
      setErrors(nextErrors);
      setEstimate(null);
      setCopyState("idle");
      reportRef.current = "";
      setStatus({
        tone: "error",
        message: nextErrors.rows
          ? "Check the highlighted revision rows and try again."
          : "Check the highlighted fields and try again.",
      });
      return;
    }

    const calculated = calculateEnforcement({
      category: form.category,
      subtype: form.subtype,
      load,
      daysPerMonth: days,
      hoursPerDay: hours,
      factorPercent,
      fppcaPercent,
      rows: validRows,
    });

    const effectiveEdRate =
      calculated.units > 0 ? calculated.ed / calculated.units : 0;
    const revisionWord =
      calculated.totalMonths === 1 ? "month" : "months";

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
        days: calculated.daysPerMonth,
        hours: calculated.hoursPerDay,
        factorPercent: calculated.factorPercent,
        factor: calculated.factor,
        totalMonths: calculated.totalMonths,
        multiplier: calculated.multiplier,
        rows: calculated.segments.map((segment) => ({
          date: segment.date,
          months: segment.months,
          period: segment.period,
          periodLabel: segment.label,
          units: segment.units,
        })),
        base: calculated.base,
      },
      note: `Enforcement (tariff × ${formatQuantity(
        calculated.multiplier,
      )}) · ${formatQuantity(calculated.load)} ${loadUnit} × ${formatQuantity(
        calculated.daysPerMonth,
      )} days × ${formatQuantity(calculated.hoursPerDay)} hrs × ${formatQuantity(
        calculated.factorPercent,
      )}% × ${formatQuantity(calculated.totalMonths)} ${revisionWord}`,
    });

    const nextStatus: StatusState = {
      tone: "success",
      message:
        saveStatus === "unavailable"
          ? `Assessed ${formatQuantity(
              calculated.units,
            )} ${calculated.unit}. To be charged ${formatCurrency(
              calculated.base.total,
            )} × ${calculated.multiplier} = ${formatCurrency(
              calculated.total,
            )}. The result could not be saved to browser history.`
          : saveStatus === "duplicate"
            ? `Assessed ${formatQuantity(
                calculated.units,
              )} ${calculated.unit}. To be charged ${formatCurrency(
                calculated.base.total,
              )} × ${calculated.multiplier} = ${formatCurrency(
                calculated.total,
              )}. This calculation is already in history.`
            : `Assessed ${formatQuantity(
                calculated.units,
              )} ${calculated.unit}. To be charged ${formatCurrency(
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

  const previewFormula =
    liveUnits !== null
      ? `${formatQuantity(liveLoad as number)} ${loadUnit} × ${formatQuantity(
          liveDays as number,
        )} days × ${formatQuantity(liveHours as number)} hrs × ${formatQuantity(
          liveFactorPercent as number,
        )}% × ${formatQuantity(totalMonths)} ${
          totalMonths === 1 ? "month" : "months"
        } = ${formatQuantity(liveUnits)} ${shownUnit}`
      : "Enter the load, days per month, hours per day, factor and at least one complete revision row.";

  const liveFactorReadout = validFactor
    ? formatQuantity((liveFactorPercent as number) / 100)
    : "—";

  const validDateRows = rowPreviews.filter((preview) => preview.dateValid);
  const liveRevisionDates =
    validDateRows.length > 0 && liveEndDate
      ? `${formatDate(
          validDateRows.map((preview) => preview.row.date).sort()[0],
        )} – ${formatDate(liveEndDate)}`
      : "—";

  return (
    <div className="calc-grid">
      <form className="card form-card" onSubmit={handleSubmit} noValidate>
        <div className="card-head">
          <div className="card-heading">
            <span className="card-index">01</span>
            <div>
              <h2>Enforcement assessment inputs</h2>
              <p className="card-sub">
                Assessed units = load × days × hours × factor × months, then
                tariff × {ENFORCEMENT_MULTIPLIER}.
              </p>
            </div>
          </div>
        </div>

        <div className="card-body">
          <fieldset className="form-section">
            <legend className="form-section-title">
              Bill revision period
            </legend>
            <p className="form-section-note">
              Enter each bill revision date and its revision time in months.
              Every date selects the tariff period in force on that date; the
              months across all rows are multiplied into the assessed units.
            </p>

            <div className="table-wrap">
              <table className="data-table reading-table revision-table">
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">Bill revision date</th>
                    <th scope="col" className="num">
                      Months
                    </th>
                    <th scope="col">Tariff period</th>
                    <th scope="col">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rowPreviews.map((preview, index) => {
                    const { row } = preview;
                    const rowError = errors.rowErrors?.[row.id];

                    return (
                      <tr key={row.id}>
                        <td className="reading-index">{index + 1}</td>
                        <td>
                          <input
                            className="control"
                            type="date"
                            value={row.date}
                            onChange={(event) =>
                              updateRow(row.id, "date", event.target.value)
                            }
                            aria-label={`Revision row ${index + 1} bill revision date`}
                            aria-invalid={
                              rowError && !preview.dateValid ? true : undefined
                            }
                          />
                        </td>
                        <td className="num">
                          <input
                            className="control control-num"
                            type="number"
                            min="0.01"
                            step="0.01"
                            inputMode="decimal"
                            value={row.months}
                            onChange={(event) =>
                              updateRow(row.id, "months", event.target.value)
                            }
                            placeholder="Months"
                            aria-label={`Revision row ${index + 1} months`}
                            aria-invalid={
                              rowError && !preview.monthsValid
                                ? true
                                : undefined
                            }
                          />
                        </td>
                        <td className="revision-period">
                          {preview.periodLabel}
                        </td>
                        <td>
                          <button
                            className="reading-remove"
                            type="button"
                            onClick={() => removeRow(row.id)}
                            disabled={form.rows.length <= 1}
                            aria-label={`Remove revision row ${index + 1}`}
                          >
                            <Trash2
                              size={14}
                              strokeWidth={1.8}
                              aria-hidden="true"
                            />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="reading-table-actions">
              <button
                className="btn btn-ghost btn-sm"
                type="button"
                onClick={addRow}
                disabled={form.rows.length >= MAX_REVISION_ROWS}
              >
                <Plus size={14} strokeWidth={1.8} aria-hidden="true" />
                Add revision row
              </button>
              <span className="reading-table-hint">
                {form.rows.length} of {MAX_REVISION_ROWS} rows ·{" "}
                {formatQuantity(totalMonths)}{" "}
                {totalMonths === 1 ? "month" : "months"} total
              </span>
            </div>

            {Object.entries(errors.rowErrors ?? {}).map(([rowId, message]) => {
              const index = form.rows.findIndex((row) => row.id === rowId);
              return (
                <p className="field-error" key={rowId}>
                  <CircleAlert size={12} strokeWidth={2} aria-hidden="true" />
                  {index >= 0 ? `Row ${index + 1}: ` : ""}
                  {message}
                </p>
              );
            })}

            {invalidRowPreviews.length > 0 && !errors.rowErrors ? (
              <p className="form-section-note revision-hint">
                {invalidRowPreviews.length} row
                {invalidRowPreviews.length === 1 ? " needs" : "s need"} a bill
                revision date and months before calculating.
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
                  <span>Revision months</span>
                  <strong>
                    {totalMonths > 0 ? formatQuantity(totalMonths) : "—"}
                  </strong>
                </div>
                <div>
                  <span>Revision rows</span>
                  <strong>{form.rows.length}</strong>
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
              revision date, then EC, ED, MC, fixed charges and FPPCA are each
              doubled.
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
                    value={form.days}
                    onChange={(event) =>
                      updateField("days", event.target.value)
                    }
                    aria-invalid={errors.days ? true : undefined}
                    aria-describedby={
                      errors.days ? "enforcement-days-error" : undefined
                    }
                  />
                  <span className="affix affix-suffix">days</span>
                </div>
                {errors.days ? (
                  <p className="field-error" id="enforcement-days-error">
                    <CircleAlert
                      size={12}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    {errors.days}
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
                    value={form.hours}
                    onChange={(event) =>
                      updateField("hours", event.target.value)
                    }
                    aria-invalid={errors.hours ? true : undefined}
                    aria-describedby={
                      errors.hours ? "enforcement-hours-error" : undefined
                    }
                  />
                  <span className="affix affix-suffix">hrs</span>
                </div>
                {errors.hours ? (
                  <p className="field-error" id="enforcement-hours-error">
                    <CircleAlert
                      size={12}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    {errors.hours}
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
                  Calculated load ({FIXED_LOAD_FACTOR * 100}%)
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
                  {liveRevisionDates !== "—"
                    ? `Revision span: ${liveRevisionDates}`
                    : "Add a bill revision date to select the tariff period."}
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
                  } assessed · base tariff ${formatCurrency(
                    estimate.base.total,
                  )} × ${estimate.multiplier} = ${formatCurrency(
                    estimate.total,
                  )}.`
                : "Enter load, days, hours, factor and bill revision months to generate the enforcement bill."}
            </p>

            <div className="estimate-meta">
              <div>
                <span>Months</span>
                <strong>
                  {hasEstimate
                    ? formatQuantity(estimate.totalMonths)
                    : totalMonths > 0
                      ? formatQuantity(totalMonths)
                      : "—"}
                </strong>
              </div>
              <div>
                <span>Assessed units</span>
                <strong>
                  {hasEstimate
                    ? formatQuantity(estimate.units)
                    : liveUnits !== null
                      ? formatQuantity(liveUnits)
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
                    )} days × ${formatQuantity(estimate.hoursPerDay)} hrs × ${formatQuantity(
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
                    } assessed. EC, ED, MC, fixed charges and FPPCA are each doubled (× ${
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
                      : "Per unit by revision date"}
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
                <span>Tariff category</span>
                <strong>
                  {estimate.category} ·{" "}
                  {getSubtypeLabel(estimate.category, estimate.subtype)}
                </strong>
              </div>
              <div>
                <span>Enforcement</span>
                <strong>
                  Base {formatCurrency(estimate.base.total)} ×{" "}
                  {estimate.multiplier}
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
                    <th scope="col">Bill revision date</th>
                    <th scope="col" className="num">
                      Months
                    </th>
                    <th scope="col">Tariff period</th>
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
                      <td>{formatDate(segment.date)}</td>
                      <td className="num">
                        {formatQuantity(segment.months)}
                      </td>
                      <td>{segment.label}</td>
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
                <span>Enforcement multiplier</span>
                <strong>× {estimate.multiplier}</strong>
              </div>
              <div>
                <span>Total to be charged</span>
                <strong>{formatCurrency(estimate.total)}</strong>
              </div>
            </div>

            <p className="assessment-footnote">
              Assessed units = load × days per month × hours per day × demand
              factor × total revision months. Each revision row is billed with
              the tariff period of its bill revision date; its slab limits and
              fixed charges are applied for that row&apos;s months. Energy
              charges, electricity duty, MC, fixed charges and FPPCA are then
              doubled. Per-row amounts exclude FPPCA, which is calculated on
              total base energy + fixed charges.
            </p>
          </div>
        ) : (
          <div className="card-body">
            <p className="assessment-placeholder">
              Complete the calculation to see the row-wise units, tariff period
              and base-versus-enforcement amounts.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
