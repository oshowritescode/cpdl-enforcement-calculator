import Link from "next/link";
import type { ConsumerDetails } from "@/lib/consumer";
import type { HistoryEntry } from "@/lib/history";
import {
  isBlankLedgerEntry,
  numericValue,
  type LedgerEntry,
} from "@/lib/ledger";
import { buildNetSummary, NET_ROWS } from "@/lib/net";
import {
  amountInWords,
  formatCurrency,
  formatDate,
  formatFullDate,
  formatNetAmount,
  formatNetAmountWithDirection,
  formatQuantity,
} from "@/lib/format";
import {
  TARIFFS,
  getLoadLabel,
  getLoadUnit,
  getSubtypeLabel,
} from "@/lib/tariff";

function valueOrDash(value: string): string {
  const trimmed = value.trim();
  return trimmed === "" ? "—" : trimmed;
}

function formatMoneyValue(value: string): string {
  const trimmed = value.trim();
  if (trimmed === "") return "—";

  const numeric = Number(trimmed.replace(/,/g, ""));
  return Number.isFinite(numeric) ? formatCurrency(numeric) : `₹${trimmed}`;
}

function enforcementLabel(multiplier: number): string {
  return `Enforcement (tariff × ${formatQuantity(multiplier)})`;
}

export function displayConsumer(
  consumer: ConsumerDetails,
  latest: HistoryEntry | null,
) {
  const load =
    consumer.load.trim() !== ""
      ? consumer.load.trim()
      : latest
        ? formatQuantity(latest.load)
        : "—";

  return {
    name: valueOrDash(consumer.name),
    caNumber: valueOrDash(consumer.caNumber),
    address: valueOrDash(consumer.address),
    load,
    division: valueOrDash(consumer.division),
    subDivision: valueOrDash(consumer.subDivision),
    currentBalance: valueOrDash(consumer.currentBalance),
    netPayable: valueOrDash(consumer.netPayable),
    premisesType: valueOrDash(consumer.premisesType),
    rateCategory: valueOrDash(consumer.rateCategory),
    meterNumber: valueOrDash(consumer.meterNumber),
    description: valueOrDash(consumer.description),
  };
}

interface NetSummaryDocumentProps {
  latest: HistoryEntry | null;
  ledger: LedgerEntry[];
  consumer: ConsumerDetails;
  generatedOn: string;
  id?: string;
}

export function NetSummaryDocument({
  latest,
  ledger,
  consumer,
  generatedOn,
  id,
}: NetSummaryDocumentProps) {
  const visibleLedger = ledger.filter((entry) => !isBlankLedgerEntry(entry));
  const net = buildNetSummary(latest, visibleLedger);
  const details = displayConsumer(consumer, latest);
  const enforcement = latest?.enforcement ?? null;
  const config = latest ? TARIFFS[latest.category] : null;
  const loadUnit = config ? getLoadUnit(config) : "kW";
  const multiplier = enforcement?.multiplier ?? 2;

  return (
    <section className="card net-card" id={id}>
      <div className="net-hero">
        <div>
          <p className="net-brand">CPDL · Consumer bill summary</p>
          <h2>Chandigarh Power Distribution Limited</h2>
          <p className="net-sub">Net amount = To be charged − Already charged</p>
          {latest ? (
            <p className="net-case">
              Sundry type: <strong>{enforcementLabel(multiplier)}</strong>
            </p>
          ) : null}
        </div>
        <div className="net-generated">
          <span>Generated</span>
          <strong>{generatedOn}</strong>
        </div>
      </div>

      <div className="net-body">
        <section className="net-section">
          <h3>Consumer credentials</h3>
          <table className="data-table net-credentials">
            <tbody>
              <tr>
                <th scope="row">Consumer name</th>
                <td>{details.name}</td>
                <th scope="row">CA number</th>
                <td>{details.caNumber}</td>
              </tr>
              <tr>
                <th scope="row">Meter number</th>
                <td>{details.meterNumber}</td>
                <th scope="row">Rate category</th>
                <td>{details.rateCategory}</td>
              </tr>
              <tr>
                <th scope="row">Premises type</th>
                <td>{details.premisesType}</td>
                <th scope="row">Contract Demand</th>
                <td>{details.load}</td>
              </tr>
              <tr>
                <th scope="row">Address</th>
                <td colSpan={3}>{details.address}</td>
              </tr>
              <tr>
                <th scope="row">Brief description</th>
                <td colSpan={3}>{details.description}</td>
              </tr>
              <tr>
                <th scope="row">Division</th>
                <td>{details.division}</td>
                <th scope="row">Sub division</th>
                <td>{details.subDivision}</td>
              </tr>
              <tr>
                <th scope="row">Current balance as per FPL9</th>
                <td>{formatMoneyValue(details.currentBalance)}</td>
                <th scope="row">Net payable after adjustment</th>
                <td>{details.netPayable}</td>
              </tr>
              <tr>
                <th scope="row">Net units</th>
                <td>{formatQuantity(net.net.units)}</td>
                <th scope="row">Net amount</th>
                <td>
                  <strong className="net-credit">
                    {formatNetAmountWithDirection(net.netTotal)}
                  </strong>
                </td>
              </tr>
              <tr>
                <th scope="row">Net amount in words</th>
                <td colSpan={3}>{amountInWords(net.netTotal)}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className="net-section">
          <div className="net-section-head">
            <h3>Charge-wise net summary</h3>
            <span>Difference between to be charged and already charged</span>
          </div>
          <div className="table-wrap">
            <table className="data-table net-compare net-charges">
              <thead>
                <tr>
                  <th scope="col">Particulars</th>
                  <th scope="col" className="num">
                    To be charged
                  </th>
                  <th scope="col" className="num">
                    Already charged
                  </th>
                  <th scope="col" className="num">
                    Net amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {NET_ROWS.map((row) => (
                  <tr key={row.key}>
                    <td>{row.label}</td>
                    <td className="num">
                      {row.isUnits
                        ? formatQuantity(net.toBe[row.key])
                        : formatCurrency(net.toBe[row.key])}
                    </td>
                    <td className="num">
                      {row.isUnits
                        ? formatQuantity(net.already[row.key])
                        : formatCurrency(net.already[row.key])}
                    </td>
                    <td className="num">
                      {row.isUnits
                        ? formatQuantity(net.net[row.key])
                        : formatNetAmount(net.net[row.key])}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Subtotal</td>
                  <td className="num">{formatCurrency(net.toBeTotal)}</td>
                  <td className="num">{formatCurrency(net.alreadyTotal)}</td>
                  <td className="num">{formatNetAmount(net.netTotal)}</td>
                </tr>
                <tr className="grand">
                  <td colSpan={3}>Grand total net amount</td>
                  <td className="num">
                    {formatNetAmountWithDirection(net.netTotal)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        <section
          className={`net-section${latest ? " net-to-be-section" : ""}`}
        >
          <h3>1. To be charged — tariff calculation</h3>
          {latest && enforcement ? (
            <>
              <dl className="net-params">
                <div>
                  <dt>Tariff category</dt>
                  <dd>
                    {latest.category}
                    {latest.subtype && latest.subtype !== "default"
                      ? ` · ${getSubtypeLabel(latest.category, latest.subtype)}`
                      : ""}
                  </dd>
                </div>
                <div>
                  <dt>Revision dates</dt>
                  <dd>
                    {formatDate(latest.from)} – {formatDate(latest.to)}
                  </dd>
                </div>
                <div>
                  <dt>Revision months</dt>
                  <dd>{formatQuantity(enforcement.totalMonths)}</dd>
                </div>
                <div>
                  <dt>{config ? getLoadLabel(config) : "Load"} (L)</dt>
                  <dd>
                    {formatQuantity(enforcement.load)} {loadUnit}
                  </dd>
                </div>
                <div>
                  <dt>Days per month (D)</dt>
                  <dd>{formatQuantity(enforcement.days)}</dd>
                </div>
                <div>
                  <dt>Hours per day (H)</dt>
                  <dd>{formatQuantity(enforcement.hours)}</dd>
                </div>
                <div>
                  <dt>Factor (F)</dt>
                  <dd>
                    {formatQuantity(enforcement.factorPercent)}% (
                    {formatQuantity(enforcement.factor)}×)
                  </dd>
                </div>
                <div>
                  <dt>Assessed units</dt>
                  <dd>
                    {formatQuantity(latest.units)} {latest.unit}
                  </dd>
                </div>
                <div>
                  <dt>Base tariff amount</dt>
                  <dd>{formatCurrency(enforcement.base.total)}</dd>
                </div>
                <div>
                  <dt>Enforcement multiplier</dt>
                  <dd>× {formatQuantity(multiplier)}</dd>
                </div>
                <div>
                  <dt>Total to be charged</dt>
                  <dd>{formatCurrency(latest.total)}</dd>
                </div>
              </dl>
            </>
          ) : (
            <p className="net-empty">
              Calculate a bill on{" "}
              <Link href="/to-be-charged">To be charged</Link> to populate this
              section.
            </p>
          )}
        </section>

        <section className="net-section">
          <h3>2. Already charged — entry-wise details</h3>
          {visibleLedger.length > 0 ? (
            <div className="table-wrap">
              <table className="data-table net-ledger">
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">From</th>
                    <th scope="col">To</th>
                    <th scope="col" className="num">
                      Units
                    </th>
                    <th scope="col" className="num">
                      Energy
                    </th>
                    <th scope="col" className="num">
                      Fixed
                    </th>
                    <th scope="col" className="num">
                      MC
                    </th>
                    <th scope="col" className="num">
                      ED
                    </th>
                    <th scope="col" className="num">
                      Solar
                    </th>
                    <th scope="col" className="num">
                      FPPCA
                    </th>
                    <th scope="col" className="num">
                      Others
                    </th>
                    <th scope="col" className="num">
                      Delay payment charges
                    </th>
                    <th scope="col" className="num">
                      Allowance
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLedger.map((entry, index) => (
                    <tr key={entry.id}>
                      <td>{index + 1}</td>
                      <td>{entry.from ? formatDate(entry.from) : "—"}</td>
                      <td>{entry.to ? formatDate(entry.to) : "—"}</td>
                      <td className="num">
                        {formatQuantity(numericValue(entry.units))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.energy))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.fixed))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.mc))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.ed))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.solar))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.fppca))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.others))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.late))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.allowance))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="net-empty">
              Add entries on <Link href="/already-charged">Already charged</Link>{" "}
              to populate this section.
            </p>
          )}
        </section>

        {latest && enforcement ? (
          <section className="net-section net-enforcement-section">
            <h3>3. Enforcement assessment</h3>
            <dl className="net-params">
              <div>
                <dt>Assessment period</dt>
                <dd>
                  {formatFullDate(latest.from)} – {formatFullDate(latest.to)}
                </dd>
              </div>
              <div>
                <dt>Revision months</dt>
                <dd>{formatQuantity(enforcement.totalMonths)}</dd>
              </div>
              <div>
                <dt>Load (L)</dt>
                <dd>
                  {formatQuantity(enforcement.load)} {loadUnit}
                </dd>
              </div>
              <div>
                <dt>Days per month (D)</dt>
                <dd>{formatQuantity(enforcement.days)}</dd>
              </div>
              <div>
                <dt>Hours per day (H)</dt>
                <dd>{formatQuantity(enforcement.hours)}</dd>
              </div>
              <div>
                <dt>Demand factor (F)</dt>
                <dd>
                  {formatQuantity(enforcement.factorPercent)}% ={" "}
                  {formatQuantity(enforcement.factor)}
                </dd>
              </div>
              <div>
                <dt>Assessed units</dt>
                <dd>
                  {formatQuantity(latest.units)} {latest.unit}
                </dd>
              </div>
              <div>
                <dt>Base tariff amount</dt>
                <dd>{formatCurrency(enforcement.base.total)}</dd>
              </div>
              <div>
                <dt>Enforcement amount</dt>
                <dd>
                  {formatCurrency(enforcement.base.total)} ×{" "}
                  {formatQuantity(multiplier)} ={" "}
                  {formatCurrency(latest.total)}
                </dd>
              </div>
            </dl>

            <div className="net-formula">
              {formatQuantity(enforcement.load)} {loadUnit} ×{" "}
              {formatQuantity(enforcement.days)} days/month ×{" "}
              {formatQuantity(enforcement.hours)} hrs/day ×{" "}
              {formatQuantity(enforcement.factor)} ({formatQuantity(enforcement.factorPercent)}%) ×{" "}
              {formatQuantity(enforcement.totalMonths)}{" "}
              {enforcement.totalMonths === 1 ? "month" : "months"} ={" "}
              <strong>
                {formatQuantity(latest.units)} {latest.unit}
              </strong>
            </div>

            {latest.segments.length > 0 ? (
              <div className="table-wrap">
                <table className="data-table net-compare net-enforcement">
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
                        Energy
                      </th>
                      <th scope="col" className="num">
                        ED
                      </th>
                      <th scope="col" className="num">
                        MC
                      </th>
                      <th scope="col" className="num">
                        Fixed
                      </th>
                      <th scope="col" className="num">
                        Base total
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {latest.segments.map((segment, index) => (
                      <tr key={segment.id}>
                        <td>{index + 1}</td>
                        <td>{formatDate(segment.date)}</td>
                        <td className="num">
                          {formatQuantity(segment.months)}
                        </td>
                        <td>{segment.label}</td>
                        <td className="num">
                          {formatQuantity(segment.units)}
                        </td>
                        <td className="num">
                          {formatCurrency(segment.energy)}
                        </td>
                        <td className="num">{formatCurrency(segment.ed)}</td>
                        <td className="num">{formatCurrency(segment.mc)}</td>
                        <td className="num">
                          {formatCurrency(segment.fixed)}
                        </td>
                        <td className="num">
                          {formatCurrency(segment.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={4}>Base tariff totals</td>
                      <td className="num">
                        {formatQuantity(latest.units)}
                      </td>
                      <td className="num">
                        {formatCurrency(enforcement.base.energy)}
                      </td>
                      <td className="num">
                        {formatCurrency(enforcement.base.ed)}
                      </td>
                      <td className="num">
                        {formatCurrency(enforcement.base.mc)}
                      </td>
                      <td className="num">
                        {formatCurrency(enforcement.base.fixed)}
                      </td>
                      <td className="num">
                        {formatCurrency(
                          enforcement.base.energy +
                            enforcement.base.ed +
                            enforcement.base.mc +
                            enforcement.base.fixed,
                        )}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : null}

            <div className="net-calculation">
              <p>
                L × D × H × F × months ={" "}
                <strong>
                  {formatQuantity(latest.units)} {latest.unit}
                </strong>{" "}
                assessed units.
              </p>
              <p>
                Base tariff: EC {formatCurrency(enforcement.base.energy)} + ED{" "}
                {formatCurrency(enforcement.base.ed)} + MC{" "}
                {formatCurrency(enforcement.base.mc)} + Fixed{" "}
                {formatCurrency(enforcement.base.fixed)} + FPPCA (
                {formatQuantity(latest.fppcaPercent ?? 0)}%){" "}
                {formatCurrency(enforcement.base.fppca)} ={" "}
                <strong>{formatCurrency(enforcement.base.total)}</strong>.
              </p>
              <p>
                Enforcement: {formatCurrency(enforcement.base.total)} ×{" "}
                {formatQuantity(multiplier)} ={" "}
                <strong>{formatCurrency(latest.total)}</strong>. Each charge
                head (EC, ED, MC, fixed charges and FPPCA) is doubled.
              </p>
            </div>

            <p className="net-empty">
              The tariff period for each revision row is selected from its bill
              revision date. Slab limits and fixed charges are applied for the
              revision months entered on that row.
            </p>
          </section>
        ) : null}

        <section className="net-section">
          <h3>{latest?.enforcement ? "4" : "3"}. Net calculation</h3>
          <div className="net-result">
            <div>
              <span>To be charged</span>
              <strong>{formatCurrency(net.toBeTotal)}</strong>
            </div>
            <div>
              <span>Already charged</span>
              <strong>{formatCurrency(net.alreadyTotal)}</strong>
            </div>
            <div className="is-net">
              <span>Net amount</span>
              <strong>{formatNetAmountWithDirection(net.netTotal)}</strong>
            </div>
          </div>
        </section>
      </div>
    </section>
  );
}
