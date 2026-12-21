const currencyFormatter = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const quantityFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 2,
});

export function formatCurrency(value: number): string {
  return `₹${currencyFormatter.format(Number.isFinite(value) ? value : 0)}`;
}

export function formatQuantity(value: number): string {
  return quantityFormatter.format(Number.isFinite(value) ? value : 0);
}

export function formatNetAmount(value: number): string {
  const rounded = Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
  if (rounded < 0) return `-${formatCurrency(Math.abs(rounded))}`;

  return formatCurrency(rounded);
}

export function formatNetAmountWithDirection(value: number): string {
  const rounded = Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
  if (rounded === 0) return formatCurrency(0);

  return `${formatCurrency(Math.abs(rounded))} (${
    rounded < 0 ? "Credit" : "Debit"
  })`;
}

export function formatMonths(value: number): string {
  return Number.isFinite(value) ? value.toFixed(4) : "—";
}

export function formatDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;

  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatFullDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;

  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigitWords(value: number): string {
  if (value < 20) return ONES[value];

  const tens = Math.floor(value / 10);
  const ones = value % 10;

  return `${TENS[tens]}${ones ? ` ${ONES[ones]}` : ""}`;
}

function threeDigitWords(value: number): string {
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const parts: string[] = [];

  if (hundreds > 0) parts.push(`${ONES[hundreds]} Hundred`);
  if (rest > 0) parts.push(twoDigitWords(rest));

  return parts.join(" ");
}

export function amountInWords(value: number): string {
  const rounded = Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
  const absolute = Math.abs(rounded);
  const rupees = Math.floor(absolute);
  const paise = Math.round((absolute - rupees) * 100);

  const groups: string[] = [];
  const crore = Math.floor(rupees / 10000000);
  const lakh = Math.floor((rupees % 10000000) / 100000);
  const thousand = Math.floor((rupees % 100000) / 1000);
  const remainder = rupees % 1000;

  if (crore > 0) groups.push(`${threeDigitWords(crore)} Crore`);
  if (lakh > 0) groups.push(`${threeDigitWords(lakh)} Lakh`);
  if (thousand > 0) groups.push(`${threeDigitWords(thousand)} Thousand`);
  if (remainder > 0) groups.push(threeDigitWords(remainder));

  const rupeesInWords = groups.join(" ") || "Zero";
  const paiseInWords =
    paise > 0 ? ` and ${twoDigitWords(paise)} Paise` : "";
  const direction =
    rounded === 0 ? "" : rounded < 0 ? " (Credit)" : " (Debit)";

  return `Rupees ${rupeesInWords}${paiseInWords} Only${direction}`;
}

export function formatTimestamp(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

