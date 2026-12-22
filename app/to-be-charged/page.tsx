import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ConsumerDetailsCard } from "@/components/consumer-details";
import { EnforcementCalculator } from "@/components/enforcement-calculator";

export const metadata: Metadata = {
  title: { absolute: "Enforcement Calculator · CPDL" },
  description:
    "Prepare an enforcement estimate using a revision period, load, days, hours and factor, with the applicable tariff doubled.",
};

export default function ToBeChargedPage() {
  return (
    <div className="container page-shell">
      <PageHeader
        section="CPDL · Enforcement billing · 01"
        title="Enforcement Calculator"
        description="Enter consumer credentials, the revision period and load, days, hours and factor. Assessed units are billed with the applicable tariff period, then EC, ED, MC, fixed charges and FPPCA are doubled."
        facts={[
          { label: "Method", value: "L × D × H × F × months" },
          { label: "Enforcement", value: "Tariff × 2" },
        ]}
      />
      <div className="workspace-stack">
        <ConsumerDetailsCard />
        <EnforcementCalculator />
      </div>
    </div>
  );
}
