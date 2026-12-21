import type { Metadata } from "next";
import Link from "next/link";
import { CircleAlert, Download } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { CalculationHistory } from "@/components/calculation-history";

export const metadata: Metadata = {
  title: "Calculation history",
  description:
    "Review enforcement estimates saved in this browser and download PDF copies for your records.",
};

export default function HistoryPage() {
  return (
    <div className="container page-shell history-page">
      <PageHeader
        section="Enforcement billing · 04"
        title="Calculation history"
        description="Review enforcement estimates calculated in this browser. The newest records appear first; print or save a PDF of any calculation you need to keep."
        facts={[
          { label: "Storage", value: "This browser" },
          { label: "Retention", value: "Local only" },
        ]}
      />

      <aside className="history-warning" aria-label="Local history notice">
        <div className="history-warning-icon">
          <Download size={19} strokeWidth={1.8} aria-hidden="true" />
        </div>
        <div className="history-warning-copy">
          <h2>Download a PDF copy for records you need to keep</h2>
          <p>
            Saved calculations live only in this browser. Clearing site data,
            resetting the browser or switching devices removes them.{" "}
            <Link href="/guide#history">Read the guide</Link> for storage,
            printing and retention details.
          </p>
        </div>
      </aside>

      <CalculationHistory />
    </div>
  );
}
