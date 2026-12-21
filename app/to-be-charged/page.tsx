import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ConsumerDetailsCard } from "@/components/consumer-details";
import { EnforcementCalculator } from "@/components/enforcement-calculator";

export const metadata: Metadata = {
  title: "To be charged",
  description:
    "Prepare an enforcement estimate using load, days, hours, factor and bill revision months, with the applicable tariff doubled.",
};

export default function ToBeChargedPage() {
  return (
    <div className="container page-shell">
      <PageHeader
        section="Enforcement billing · 01"
        title="To be charged"
        description="Enter consumer credentials, load, days, hours, factor and bill revision months. Assessed units are billed with the applicable tariff period, then EC, ED, MC, fixed charges and FPPCA are doubled."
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
