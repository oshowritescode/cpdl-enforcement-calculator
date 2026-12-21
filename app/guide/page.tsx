import type { Metadata } from "next";
import Link from "next/link";
import {
  BadgeCheck,
  BookOpen,
  Calculator,
  History as HistoryIcon,
  IndianRupee,
  Scale,
  Table2,
} from "lucide-react";
import { PageHeader } from "@/components/page-header";
import {
  FIXED_LOAD_FACTOR,
  TARIFF_PERIODS,
} from "@/lib/tariff";

export const metadata: Metadata = {
  title: "Guide",
  description:
    "How the CPDL Enforcement Calculator works, how assessed units are billed at twice the tariff, and what to check before official billing.",
};

const sections = [
  {
    href: "#overview",
    label: "How the portal works",
    icon: BookOpen,
  },
  {
    href: "#calculation",
    label: "Enforcement calculation",
    icon: Calculator,
  },
  {
    href: "#ledger",
    label: "Already charged",
    icon: Table2,
  },
  {
    href: "#net",
    label: "Net summary",
    icon: Scale,
  },
  {
    href: "#history",
    label: "History & printing",
    icon: HistoryIcon,
  },
  {
    href: "#verify",
    label: "Before official billing",
    icon: BadgeCheck,
  },
] as const;

export default function GuidePage() {
  return (
    <div className="container page-shell guide-page">
      <PageHeader
        section="Reference · Guide"
        title="How this portal works"
        description="How the enforcement calculator assesses units, splits the revision period at tariff cut-offs, doubles the charge heads, and reconciles the result with already charged entries."
        facts={[
          { label: "Method", value: "L × D × H × F × months" },
          { label: "Enforcement", value: "Tariff × 2" },
        ]}
      />

      <nav className="guide-index" aria-label="Guide sections">
        {sections.map((section, index) => {
          const Icon = section.icon;

          return (
            <a className="guide-index-link" href={section.href} key={section.href}>
              <span className="guide-index-num">
                {String(index + 1).padStart(2, "0")}
              </span>
              <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
              <span>{section.label}</span>
            </a>
          );
        })}
      </nav>

      <div className="guide-stack">
        <section className="card guide-section" id="overview">
          <div className="card-head">
            <div className="card-heading">
              <span className="card-index">01</span>
              <div>
                <h2>How the portal works</h2>
                <p className="card-sub">
                  Four working areas, one enforcement calculation flow.
                </p>
              </div>
            </div>
          </div>

          <div className="guide-body">
            <p>
              <strong>To be charged</strong> captures consumer credentials and
              prepares the enforcement estimate. <strong>Already charged</strong>{" "}
              records charges that have already been applied.{" "}
              <strong>Net summary</strong> compares the latest enforcement
              estimate with the already charged entries, charge head by charge
              head, and prints a portrait net statement. <strong>History</strong>{" "}
              lists the enforcement estimates calculated in this browser.
            </p>
            <p>
              There is no login and no server-side database. Consumer details,
              the charged ledger, drafts and history stay in this browser on this
              device. Amounts are always in Indian rupees (INR).
            </p>

            <div className="guide-callout">
              <span className="guide-callout-title">Quick start</span>
              <ol>
                <li>
                  Open <Link href="/to-be-charged">To be charged</Link> and fill
                  the consumer credentials.
                </li>
                <li>
                  Select the revision period using <strong>From date</strong> and{" "}
                  <strong>To date</strong>. The days between the dates are shown
                  automatically.
                </li>
                <li>
                  Enter load, days per month, hours per day, demand factor and
                  any FPPCA percentage, then select{" "}
                  <strong>Calculate enforcement bill</strong>.
                </li>
                <li>
                  Record previous billing in{" "}
                  <Link href="/already-charged">Already charged</Link>, then open{" "}
                  <Link href="/net-summary">Net summary</Link> to compare and
                  print the net statement.
                </li>
                <li>
                  Use <strong>Print / save PDF</strong> for any copy you need to
                  keep. Local history is not permanent.
                </li>
              </ol>
            </div>
          </div>
        </section>

        <section className="card guide-section" id="calculation">
          <div className="card-head">
            <div className="card-heading">
              <span className="card-index">02</span>
              <div>
                <h2>Enforcement calculation</h2>
                <p className="card-sub">
                  How assessed units, tariff charges and the × 2 multiplier are
                  applied.
                </p>
              </div>
            </div>
          </div>

          <div className="guide-body">
            <h3>1. Assessed units</h3>
            <p>
              Assessed units use the enforcement LDHF method:
            </p>
            <p className="net-formula">
              Units = Load (L) × Days per month (D) × Hours per day (H) × Demand
              factor (F) × Revision months
            </p>
            <ul>
              <li>
                <strong>Load (L)</strong> is the sanctioned / contract demand in
                kW or kVA for the selected tariff category.
              </li>
              <li>
                <strong>Days per month (D)</strong> is the number of working days
                in a month, for example 30 for domestic or 25 for general
                non-residential supply.
              </li>
              <li>
                <strong>Hours per day (H)</strong> is the supply hours per day,
                for example 8, 12, 20 or 24.
              </li>
              <li>
                <strong>Demand factor (F)</strong> is entered as a percentage.
                Enter 40 for 40%, which is used as 0.40 in the formula.
              </li>
              <li>
                <strong>Revision months</strong> are the days between the from
                and to dates divided by 30. For example, 55 days = 1.83 months.
              </li>
            </ul>
            <p>
              Total assessed units are rounded to whole units. Units are then
              allocated across tariff periods in proportion to their days.
            </p>

            <h3>2. Revision period &amp; tariff periods</h3>
            <p>
              Enter the revision period as a <strong>From date</strong> and a{" "}
              <strong>To date</strong>. The from date is excluded and the to date
              is included, so the Days readout is the to date minus the from
              date. The period is split at tariff-period cut-offs, so parts that
              fall in different tariff periods are billed with the correct
              schedule:
            </p>
            <div className="guide-periods">
              {TARIFF_PERIODS.map((period) => (
                <div className="guide-period" key={period.id}>
                  <strong>{period.label}</strong>
                  <span>{period.range}</span>
                </div>
              ))}
            </div>
            <p>
              For each part of the revision period, slab limits and fixed charges
              are applied for that part&apos;s months (days ÷ 30).
            </p>

            <h3>3. Tariff charges</h3>
            <ul>
              <li>
                <strong>Energy charges (EC)</strong> use the slab or flat rates
                of the tariff category for the part&apos;s tariff period.
              </li>
              <li>
                <strong>Electricity duty (ED)</strong> uses the category ED rate:
                0.09 for LTDS-II and HTS-I, 0 for agricultural categories, and
                0.11 by default.
              </li>
              <li>
                <strong>MC</strong> is ₹0.12 per unit before 01-04-2026 and ₹0.16
                per unit from 01-04-2026.
              </li>
              <li>
                <strong>Fixed charges</strong> use the tariff fixed rate × load ×
                85% calculated load ({FIXED_LOAD_FACTOR * 100}%) from the
                2025–26 tariff onward. The old tariff uses the full load. A
                connection-based tariff uses one connection.
              </li>
              <li>
                <strong>FPPCA</strong> is the entered percentage of base energy
                plus base fixed charges. The default is 0%.
              </li>
            </ul>

            <h3>4. Double the amount (× 2)</h3>
            <p>
              After the base tariff calculation, <strong>each charge head</strong>{" "}
              is doubled: energy charges, electricity duty, MC, fixed charges and
              FPPCA. The assessed units themselves are not doubled. The doubled
              amounts are the To be charged amounts carried into the net summary
              and history.
            </p>
          </div>
        </section>

        <section className="card guide-section" id="ledger">
          <div className="card-head">
            <div className="card-heading">
              <span className="card-index">03</span>
              <div>
                <h2>Already charged</h2>
              </div>
            </div>
          </div>

          <div className="guide-body">
            <p>
              <Link href="/already-charged">Already charged</Link> works exactly
              like a live charge entry sheet. Add one row for each billed period
              and enter units, energy charges, fixed charges, MC, ED, solar user
              charges, FPPCA, others, delay payment charges and allowance.
            </p>
            <p>
              Row totals and the consolidated summary update as you type. The
              entries are saved in this browser and feed the net summary.
            </p>
          </div>
        </section>

        <section className="card guide-section" id="net">
          <div className="card-head">
            <div className="card-heading">
              <span className="card-index">04</span>
              <div>
                <h2>Net summary</h2>
              </div>
            </div>
          </div>

          <div className="guide-body">
            <p>
              The net summary compares the latest saved enforcement calculation
              with all entries on the Already charged sheet. Every row is{" "}
              <strong>To be charged − Already charged</strong>, charge head by
              charge head.
            </p>
            <p>
              The portrait print layout keeps consumer credentials and the
              charge-wise net summary on page 1. The following page continues
              with the to-be-charged tariff calculation, already charged entry
              details, the enforcement assessment and the net calculation.
              Negative charge-wise rows carry a minus sign; only the final net
              amount shows <strong>(Credit)</strong> or <strong>(Debit)</strong>.
            </p>
          </div>
        </section>

        <section className="card guide-section" id="history">
          <div className="card-head">
            <div className="card-heading">
              <span className="card-index">05</span>
              <div>
                <h2>History &amp; printing</h2>
              </div>
            </div>
          </div>

          <div className="guide-body">
            <p>
              Every enforcement calculation is saved automatically to browser
              history. The newest record appears first, up to 100 records.
              Expand <strong>View calculation details</strong> to see the
              formula, revision period, base tariff and × 2 amounts.
            </p>
            <p>
              Use <strong>Print / save PDF</strong> on a history card to print
              that saved calculation with the net summary layout. Because history
              lives only in this browser, print or save a PDF for any record you
              need to keep before clearing site data or switching devices.
            </p>
          </div>
        </section>

        <section className="card guide-section" id="verify">
          <div className="card-head">
            <div className="card-heading">
              <span className="card-index">06</span>
              <div>
                <h2>Before official billing</h2>
              </div>
            </div>
          </div>

          <div className="guide-body">
            <p>
              Figures from this portal are indicative estimates. Confirm the
              applicable tariff order, enforcement assessment method, demand
              factor, working days, supply hours and standard operating procedure
              before using the amounts for official billing.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
