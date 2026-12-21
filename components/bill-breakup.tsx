import { Calculator } from "lucide-react";
import { formatCurrency, formatDate, formatQuantity } from "@/lib/format";
import type {
  EnforcementResult,
  EnforcementSegment,
} from "@/lib/enforcement";

function segmentNote(segment: EnforcementSegment): string {
  if (segment.fixedBasis === "connection") {
    return segment.fixedLoadLabel;
  }

  return `${segment.fixedLoadLabel} · ${formatQuantity(segment.fixedLoad)} ${segment.fixedBasis}`;
}

interface BillBreakupProps {
  estimate: EnforcementResult | null;
}

export function BillBreakup({ estimate }: BillBreakupProps) {
  const hasEstimate = estimate !== null;

  return (
    <section className="card breakup-card">
      <div className="card-head">
        <div className="card-heading">
          <span className="card-index">02</span>
          <div>
            <h2>Energy charge breakup</h2>
            <p className="card-sub">
              Base tariff by tariff period, then the enforcement multiplier
              applied to every charge head.
            </p>
          </div>
        </div>
        {estimate ? (
          <span className="card-tag">
            {estimate.category} · {estimate.unit} · {estimate.segments.length}{" "}
            {estimate.segments.length === 1 ? "period" : "periods"}
          </span>
        ) : null}
      </div>

      {estimate ? (
        <>
          <div className="period-cards">
            {estimate.segments.map((segment) => (
              <article className="period-card" key={segment.id}>
                <div className="period-card-head">
                  <h3>{segment.label}</h3>
                  <span>
                    {formatDate(segment.from)} – {formatDate(segment.to)}
                  </span>
                </div>
                <p className="period-card-meta">
                  {segment.days} billing days ·{" "}
                  {formatQuantity(segment.months)}{" "}
                  {segment.months === 1 ? "month" : "months"} ·{" "}
                  {formatQuantity(segment.units)} {estimate.unit} allocated
                </p>
                <div className="table-wrap">
                  <table className="data-table period-table">
                    <thead>
                      <tr>
                        <th scope="col">Slab</th>
                        <th scope="col" className="num">
                          Units
                        </th>
                        <th scope="col" className="num">
                          Rate
                        </th>
                        <th scope="col" className="num">
                          Energy (base)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {segment.rows.map((row, index) => (
                        <tr key={`${row.label}-${index}`}>
                          <td>{row.label}</td>
                          <td className="num">{formatQuantity(row.units)}</td>
                          <td className="num">{formatCurrency(row.rate)}</td>
                          <td className="num amount">
                            {formatCurrency(row.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={3}>Energy subtotal (base)</td>
                        <td className="num">
                          {formatCurrency(segment.energy)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                <p className="period-card-basis">
                  <strong>Fixed-charge basis:</strong> {segmentNote(segment)} ·{" "}
                  {formatCurrency(segment.fixedRate)} /{" "}
                  {segment.fixedBasis === "connection"
                    ? "connection"
                    : segment.fixedBasis}{" "}
                  / month × {formatQuantity(segment.months)}{" "}
                  {segment.months === 1 ? "month" : "months"}
                </p>
                <div className="period-card-totals">
                  <span>
                    Base fixed <b>{formatCurrency(segment.fixed)}</b>
                  </span>
                  <span>
                    ED ({formatCurrency(segment.edRate)} / {estimate.unit}){" "}
                    <b>{formatCurrency(segment.ed)}</b>
                  </span>
                  <span>
                    MC ({formatCurrency(segment.mcRate)} / {estimate.unit}){" "}
                    <b>{formatCurrency(segment.mc)}</b>
                  </span>
                  <span>
                    Base total <b>{formatCurrency(segment.total)}</b>
                  </span>
                </div>
              </article>
            ))}
          </div>

          <div className="table-wrap">
            <table className="data-table slab-table">
              <thead>
                <tr>
                  <th scope="col">Tariff period · consumption slab</th>
                  <th scope="col" className="num">
                    Units
                  </th>
                  <th scope="col" className="num">
                    Rate (₹ / unit)
                  </th>
                  <th scope="col" className="num">
                    Base amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {estimate.rows.map((row, index) => (
                  <tr key={`${row.label}-${index}`}>
                    <td>{row.label}</td>
                    <td className="num">{formatQuantity(row.units)}</td>
                    <td className="num">{formatCurrency(row.rate)}</td>
                    <td className="num amount">{formatCurrency(row.amount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3}>Total energy charges (base)</td>
                  <td className="num">{formatCurrency(estimate.base.energy)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="table-wrap">
            <table className="data-table slab-table enforcement-compare-table">
              <thead>
                <tr>
                  <th scope="col">Charge head</th>
                  <th scope="col" className="num">
                    Base tariff
                  </th>
                  <th scope="col" className="num">
                    Multiplier
                  </th>
                  <th scope="col" className="num">
                    To be charged
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Energy charges (EC)</td>
                  <td className="num">{formatCurrency(estimate.base.energy)}</td>
                  <td className="num">× {estimate.multiplier}</td>
                  <td className="num amount">{formatCurrency(estimate.energy)}</td>
                </tr>
                <tr>
                  <td>Electricity duty (ED)</td>
                  <td className="num">{formatCurrency(estimate.base.ed)}</td>
                  <td className="num">× {estimate.multiplier}</td>
                  <td className="num amount">{formatCurrency(estimate.ed)}</td>
                </tr>
                <tr>
                  <td>MC</td>
                  <td className="num">{formatCurrency(estimate.base.mc)}</td>
                  <td className="num">× {estimate.multiplier}</td>
                  <td className="num amount">{formatCurrency(estimate.mc)}</td>
                </tr>
                <tr>
                  <td>Fixed charges</td>
                  <td className="num">{formatCurrency(estimate.base.fixed)}</td>
                  <td className="num">× {estimate.multiplier}</td>
                  <td className="num amount">{formatCurrency(estimate.fixed)}</td>
                </tr>
                <tr>
                  <td>
                    FPPCA ({formatQuantity(estimate.fppcaPercent)}% of energy +
                    fixed)
                  </td>
                  <td className="num">{formatCurrency(estimate.base.fppca)}</td>
                  <td className="num">× {estimate.multiplier}</td>
                  <td className="num amount">{formatCurrency(estimate.fppca)}</td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td className="num">{formatCurrency(estimate.base.total)}</td>
                  <td className="num">× {estimate.multiplier}</td>
                  <td className="num">{formatCurrency(estimate.total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <p className="enforcement-breakup-note">
            All amounts in the right-hand column are the amounts carried to the
            charge-wise net summary. Units are not doubled.
          </p>
        </>
      ) : (
        <div className="empty-state">
          <div className="empty-icon">
            <Calculator size={18} strokeWidth={1.8} aria-hidden="true" />
          </div>
          <p className="empty-title">No breakup available</p>
        </div>
      )}
    </section>
  );
}
