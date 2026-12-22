"use client";

import { useEffect, useState } from "react";
import { IdCard } from "lucide-react";
import {
  CONSUMER_UPDATED_EVENT,
  DIVISIONS,
  EMPTY_CONSUMER,
  PREMISES_TYPES,
  SUB_DIVISIONS,
  readConsumer,
  writeConsumer,
  type ConsumerDetails,
} from "@/lib/consumer";
import { TARIFF_GROUPS } from "@/lib/tariff";

export function ConsumerDetailsCard() {
  const [details, setDetails] = useState<ConsumerDetails>(EMPTY_CONSUMER);

  useEffect(() => {
    function refresh() {
      setDetails(readConsumer());
    }

    refresh();
    window.addEventListener(CONSUMER_UPDATED_EVENT, refresh);

    return () => {
      window.removeEventListener(CONSUMER_UPDATED_EVENT, refresh);
    };
  }, []);

  function update(field: keyof ConsumerDetails, value: string) {
    const next = { ...details, [field]: value };
    if (field === "division") next.subDivision = "";
    setDetails(next);
    writeConsumer(next);
  }

  return (
    <section className="card consumer-card" aria-labelledby="consumer-heading">
      <div className="card-head">
        <div className="card-heading">
          <span className="card-index">00</span>
          <div>
            <h2 id="consumer-heading">Consumer credentials &amp; FPL9</h2>
          </div>
        </div>
        <span className="entry-count">
          <IdCard size={13} strokeWidth={1.8} aria-hidden="true" />
          Optional
        </span>
      </div>

      <div className="consumer-grid">
        <div className="field">
          <label className="field-label" htmlFor="consumer-name">
            Consumer name
          </label>
          <input
            id="consumer-name"
            className="control"
            type="text"
            autoComplete="name"
            value={details.name}
            onChange={(event) => update("name", event.target.value)}
            placeholder="Enter consumer name"
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="consumer-ca">
            CA number
          </label>
          <input
            id="consumer-ca"
            className="control"
            type="text"
            value={details.caNumber}
            onChange={(event) => update("caNumber", event.target.value)}
            placeholder="Enter CA number"
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="consumer-meter">
            Meter number
          </label>
          <input
            id="consumer-meter"
            className="control"
            type="text"
            value={details.meterNumber}
            onChange={(event) => update("meterNumber", event.target.value)}
            placeholder="Enter meter number"
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="consumer-premises">
            Premises type
          </label>
          <select
            id="consumer-premises"
            className="control"
            value={details.premisesType}
            onChange={(event) => update("premisesType", event.target.value)}
          >
            <option value="">Select premises type</option>
            {PREMISES_TYPES.map((premisesType) => (
              <option key={premisesType} value={premisesType}>
                {premisesType}
              </option>
            ))}
          </select>
        </div>

        <div className="field consumer-address">
          <label className="field-label" htmlFor="consumer-address">
            Address
          </label>
          <textarea
            id="consumer-address"
            className="control consumer-textarea"
            value={details.address}
            onChange={(event) => update("address", event.target.value)}
            placeholder="Enter complete consumer address"
            rows={2}
          />
        </div>

        <div className="field consumer-wide">
          <label className="field-label" htmlFor="consumer-description">
            Brief description
          </label>
          <textarea
            id="consumer-description"
            className="control consumer-textarea"
            value={details.description}
            onChange={(event) => update("description", event.target.value)}
            placeholder="Enter a brief description"
            rows={2}
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="consumer-rate-category">
            Rate category
          </label>
          <select
            id="consumer-rate-category"
            className="control"
            value={details.rateCategory}
            onChange={(event) => update("rateCategory", event.target.value)}
          >
            <option value="">Select rate category</option>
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
        </div>

        <div className="field">
          <label className="field-label" htmlFor="consumer-load">
            Contract Demand
          </label>
          <input
            id="consumer-load"
            className="control"
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={details.load}
            onChange={(event) => update("load", event.target.value)}
            placeholder="Enter load"
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="consumer-mf">
            Multiplying factor (MF)
          </label>
          <input
            id="consumer-mf"
            className="control"
            type="number"
            min="0.01"
            step="0.01"
            inputMode="decimal"
            value={details.mf}
            onChange={(event) => update("mf", event.target.value)}
            onBlur={(event) => {
              if (event.target.value.trim() !== "" && Number(event.target.value) <= 0) {
                update("mf", "");
              }
            }}
            placeholder="Optional"
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="consumer-division">
            Division
          </label>
          <select
            id="consumer-division"
            className="control"
            value={details.division}
            onChange={(event) => update("division", event.target.value)}
          >
            <option value="">Select division</option>
            {DIVISIONS.map((division) => (
              <option key={division} value={division}>
                {division}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="consumer-subdivision">
            Sub division
          </label>
          <select
            id="consumer-subdivision"
            className="control"
            value={details.subDivision}
            disabled={!details.division}
            onChange={(event) => update("subDivision", event.target.value)}
          >
            <option value="">
              {details.division ? "Select sub division" : "Select division first"}
            </option>
            {SUB_DIVISIONS.map((subDivision) => (
              <option key={subDivision} value={subDivision}>
                {subDivision}
              </option>
            ))}
          </select>
        </div>
      </div>
    </section>
  );
}
