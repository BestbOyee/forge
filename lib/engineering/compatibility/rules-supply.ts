import type {
  CatalogComponent,
  CatalogVerificationStatus,
  SpecNumber,
} from "@/types/catalog";
import type { ProjectComponent } from "@/types/engineering";
import type { ResolvedComponent, VerificationOrUnknown, VoltageFit } from "./context";
import {
  componentEvidence,
  finalizeResult,
  fitVoltage,
  formatCurrentMa,
  formatVoltageRange,
  missingSpecRef,
  specRef,
  toMilliamps,
  worstEvidence,
} from "./context";
import { addProvider, type EngineState, type PowerProvider } from "./state";
import { formatSpecNumber, specBounds } from "@/lib/catalog/format";

export function specVerification(
  component: ResolvedComponent,
  spec: SpecNumber | undefined | null,
): VerificationOrUnknown {
  if (!component.catalog) return "unknown";
  return spec?.verification ?? component.catalog.verificationStatus;
}

function providerEvidence(
  component: ResolvedComponent,
  specs: Array<SpecNumber | undefined>,
): VerificationOrUnknown {
  const statuses: VerificationOrUnknown[] = [componentEvidence(component)];
  for (const spec of specs) {
    if (spec?.verification) statuses.push(spec.verification);
  }
  return worstEvidence(statuses);
}

function describeProviderCurrent(continuousMa: number | null, peakMa: number | null): string {
  if (continuousMa == null && peakMa == null) return "Not specified";
  const parts: string[] = [];
  parts.push(continuousMa != null ? `${formatCurrentMa(continuousMa)} continuous` : "continuous rating unknown");
  if (peakMa != null) parts.push(`${formatCurrentMa(peakMa)} peak`);
  return parts.join(", ");
}

export function buildProviders(state: EngineState): void {
  for (const resolved of state.resolved) {
    const catalog = resolved.catalog;
    if (!catalog) continue;

    if (resolved.role === "power-source") {
      if (catalog.category === "battery" || catalog.specs.power) {
        const power = catalog.specs.power;
        const nominal =
          power?.nominalVoltage?.value ??
          specBounds(power?.nominalVoltage).nominal ??
          specBounds(power?.voltageRange).nominal;
        const rangeBounds = specBounds(power?.voltageRange);
        const chargeMax = specBounds(power?.chargeVoltageMax).max;
        const min = rangeBounds.min ?? nominal ?? null;
        let max = rangeBounds.max;
        if (max == null) {
          if (nominal != null) {
            max = chargeMax != null ? Math.max(nominal, chargeMax) : nominal;
          } else {
            max = null;
          }
        }
        const voltageText = power?.voltageRange
          ? formatSpecNumber(power.voltageRange)
          : nominal != null
            ? `${nominal} V nominal${chargeMax != null && chargeMax > nominal ? ` (up to ${chargeMax} V when charged)` : ""}`
            : "Not specified";
        const continuousMa = toMilliamps(power?.continuousDischargeCurrent);
        const peakMa = toMilliamps(power?.peakDischargeCurrent);
        addProvider(state, {
          key: `${resolved.project.id}:source`,
          component: resolved,
          kind: "source",
          ownerRole: resolved.role,
          label: resolved.project.name,
          roleLabel: "battery output",
          min,
          max,
          nominal: nominal ?? null,
          continuousMa,
          peakMa,
          voltageText,
          currentText: describeProviderCurrent(continuousMa, peakMa),
          evidence: providerEvidence(resolved, [
            power?.nominalVoltage,
            power?.voltageRange,
            power?.chargeVoltageMax,
            power?.continuousDischargeCurrent,
            power?.peakDischargeCurrent,
          ]),
        });
      } else {
        const output = catalog.specs.electrical?.outputVoltage;
        const bounds = specBounds(output);
        const continuousMa = toMilliamps(catalog.specs.electrical?.outputCurrentMax);
        const peakMa = toMilliamps(catalog.specs.electrical?.outputCurrentPeak);
        addProvider(state, {
          key: `${resolved.project.id}:source`,
          component: resolved,
          kind: "source",
          ownerRole: resolved.role,
          label: resolved.project.name,
          roleLabel: "power supply output",
          min: bounds.min,
          max: bounds.max,
          nominal: bounds.nominal,
          continuousMa,
          peakMa,
          voltageText: formatSpecNumber(output),
          currentText: describeProviderCurrent(continuousMa, peakMa),
          evidence: providerEvidence(resolved, [
            output,
            catalog.specs.electrical?.outputCurrentMax,
            catalog.specs.electrical?.outputCurrentPeak,
          ]),
        });
      }
    }

    if (resolved.role === "regulator") {
      const output = catalog.specs.electrical?.outputVoltage;
      const bounds = specBounds(output);
      const continuousMa = toMilliamps(catalog.specs.electrical?.outputCurrentMax);
      const peakMa = toMilliamps(catalog.specs.electrical?.outputCurrentPeak);
      addProvider(state, {
        key: `${resolved.project.id}:regulator`,
        component: resolved,
        kind: "regulator",
        ownerRole: resolved.role,
        label: resolved.project.name,
        roleLabel: "regulated output",
        min: bounds.min,
        max: bounds.max,
        nominal: bounds.nominal,
        continuousMa,
        peakMa,
        voltageText: formatSpecNumber(output),
        currentText: describeProviderCurrent(continuousMa, peakMa),
        evidence: providerEvidence(resolved, [
          output,
          catalog.specs.electrical?.outputCurrentMax,
          catalog.specs.electrical?.outputCurrentPeak,
        ]),
      });
    }

    const regulatedOutputs = catalog.specs.electrical?.regulatedOutputs ?? [];
    regulatedOutputs.forEach((output, index) => {
      addProvider(state, {
        key: `${resolved.project.id}:out:${index}`,
        component: resolved,
        kind: "regulated-output",
        ownerRole: resolved.role,
        label: `${resolved.project.name} — ${output.name}`,
        roleLabel: "onboard regulated output",
        min: output.voltage,
        max: output.voltage,
        nominal: output.voltage,
        continuousMa: output.maxCurrentMa,
        peakMa: null,
        voltageText: `${output.voltage} V`,
        currentText: `${formatCurrentMa(output.maxCurrentMa)} recommended maximum`,
        evidence: providerEvidence(resolved, []),
        outputIndex: index,
      });
    });
  }
}

const SUPPLY_ROLES = new Set(["controller", "sensor", "communication", "motor-driver", "servo"]);

interface SupplyOption {
  spec: SpecNumber;
  label: string;
  fit: VoltageFit;
  isAlternate: boolean;
}

function bestSupplyOption(
  provider: PowerProvider,
  supplySpec: SpecNumber | undefined,
  alternateSpec: SpecNumber | undefined,
): SupplyOption | null {
  const options: SupplyOption[] = [];
  if (supplySpec) {
    options.push({
      spec: supplySpec,
      label: "Supply voltage",
      fit: fitVoltage(provider.min, provider.max, provider.nominal, supplySpec),
      isAlternate: false,
    });
  }
  if (alternateSpec) {
    options.push({
      spec: alternateSpec,
      label: "Alternate input voltage",
      fit: fitVoltage(provider.min, provider.max, provider.nominal, alternateSpec),
      isAlternate: true,
    });
  }
  if (options.length === 0) return null;
  options.sort((a, b) => fitRank(a.fit) - fitRank(b.fit));
  return options[0];
}

const KIND_ORDER: Record<PowerProvider["kind"], number> = {
  source: 0,
  regulator: 1,
  "regulated-output": 2,
};

function fitRank(fit: VoltageFit): number {
  return fit.fit === "compatible"
    ? 0
    : fit.fit === "conditional"
      ? 1
      : fit.fit === "incompatible"
        ? 2
        : 3;
}

function fitStatus(fit: VoltageFit): "compatible" | "compatible-with-conditions" | "incompatible" | "unknown" {
  return fit.fit === "compatible"
    ? "compatible"
    : fit.fit === "conditional"
      ? "compatible-with-conditions"
      : fit.fit === "incompatible"
        ? "incompatible"
        : "unknown";
}

function createSupplyResult(
  state: EngineState,
  args: {
    id: string;
    ruleId: string;
    title: string;
    consumer: ResolvedComponent;
    provider: PowerProvider;
    option: SupplyOption;
    dimension?: "electrical";
  },
): void {
  const { consumer, provider, option } = args;
  const status = fitStatus(option.fit);
  const targetText = formatSpecNumber(option.spec);
  const providerRange = formatVoltageRange(provider.min, provider.max);
  const providerPart =
    status === "unknown"
      ? `${provider.label} (${provider.roleLabel}) does not have a verified voltage range in the catalog, so its supply voltage cannot be checked against the required ${option.label.toLowerCase()} of ${targetText}.`
      : option.fit.fit === "compatible"
        ? `${provider.label} (${provider.roleLabel}) delivers ${providerRange}, which stays within the required ${option.label.toLowerCase()} of ${targetText}.`
        : option.fit.fit === "conditional"
          ? `${provider.label} (${provider.roleLabel}) delivers ${providerRange}. Its nominal voltage is inside the required ${targetText}, but the extremes can move outside that range.`
          : `${provider.label} (${provider.roleLabel}) delivers ${providerRange}, which does not meet the required ${option.label.toLowerCase()} of ${targetText}.`;

  const explanationParts: string[] = [providerPart];
  if (option.isAlternate) {
    explanationParts.push("This rule uses the component's alternate power input rather than its main supply pin.");
  }
  if (consumer.catalog?.specs.electrical?.externalInputVoltage && !option.isAlternate) {
    explanationParts.push(
      `The component also has an alternate input rated ${formatSpecNumber(consumer.catalog.specs.electrical.externalInputVoltage)}.`,
    );
  }
  if (status === "incompatible") {
    explanationParts.push(
      "Applying a voltage outside the specified input range can stop the component from working or permanently damage it. Do not connect this supply directly.",
    );
  } else if (status === "compatible-with-conditions") {
    explanationParts.push(
      "Keep the supply within the required range at all times, or add a regulator that holds it inside the range.",
    );
  } else if (status === "unknown") {
    explanationParts.push(
      "Missing voltage information is treated as unknown, not incompatible. Do not assume the supply is safe until its voltage range is confirmed.",
    );
  }

  const nextSteps =
    status === "compatible"
      ? ["Verify polarity and connector wiring before applying power."]
      : status === "compatible-with-conditions"
        ? [
            `Use a supply or regulator whose output always stays within ${targetText}, or verify the supply extremes are safe.`,
            "Check the voltage with a multimeter before connecting the load.",
          ]
        : status === "unknown"
          ? [
              "Find the supply's output voltage range in its datasheet or measure it before connecting the load.",
              `Confirm the voltage stays within ${targetText}.`,
            ]
          : [
              `Use a power source or regulator whose output stays within ${targetText}.`,
              "Check whether another catalog power source or regulator meets this voltage requirement.",
              "Do not power the component from this supply without a suitable voltage conversion stage.",
            ];

  const evidence = worstEvidence([
    componentEvidence(consumer),
    specVerification(consumer, option.spec),
    provider.evidence,
  ]);

  const result = finalizeResult({
    id: args.id,
    dimension: "electrical",
    ruleId: args.ruleId,
    title: args.title,
    rawStatus: status,
    summary:
      status === "compatible"
        ? `${provider.label} supplies a voltage within the required ${targetText} for ${consumer.project.name}.`
        : status === "compatible-with-conditions"
          ? `${provider.label} fits the nominal ${targetText} needed by ${consumer.project.name}, but its voltage range can swing outside it.`
          : status === "unknown"
            ? `${provider.label}'s output voltage is not specified, so compatibility with ${consumer.project.name} (${targetText}) is unknown.`
            : `${provider.label} does not supply a voltage ${consumer.project.name} can accept (${targetText}).`,
    explanation: explanationParts.join(" "),
    nextSteps,
    components: [consumer, provider.component],
    relevantSpecs: [
      specRef(consumer.project.name, option.label, targetText, specVerification(consumer, option.spec)),
      specRef(provider.component.project.name, `${provider.roleLabel} voltage`, provider.voltageText, provider.evidence),
    ],
    evidenceStatus: evidence,
  });
  state.addResult(result);

  state.addConnection({
    fromComponentId: provider.component.project.id,
    toComponentId: consumer.project.id,
    relationship: "powers",
    label: "powers",
    explanation: `${provider.component.project.name} (${provider.roleLabel}) supplies ${provider.voltageText} to ${consumer.project.name}.`,
    status: result.status,
    relatedResultIds: [result.id],
  });

  if (status === "compatible" || status === "compatible-with-conditions") {
    state.assignments.push({
      consumerId: consumer.project.id,
      providerKey: provider.key,
      resultId: result.id,
      status: result.status,
      kind: "supply",
    });
  }
}

export function evaluateSupplyRules(state: EngineState): void {
  /* ------------------------- Consumer supply voltage ------------------------ */
  for (const consumer of state.resolved) {
    if (!consumer.catalog) continue;
    if (consumer.role === "power-source" || consumer.role === "regulator" || consumer.role === "charger") {
      continue;
    }
    if (!SUPPLY_ROLES.has(consumer.role)) continue;

    const electrical = consumer.catalog.specs.electrical;
    const supplySpec = electrical?.supplyVoltage;
    const alternateSpec = electrical?.externalInputVoltage;
    const resultId = `el-supply-${consumer.project.id}`;

    if (!supplySpec && !alternateSpec) {
      const result = finalizeResult({
        id: resultId,
        dimension: "electrical",
        ruleId: "electrical.supply-voltage",
        title: `Power supply for ${consumer.project.name}`,
        rawStatus: "unknown",
        summary: `The catalog record for ${consumer.project.name} does not list a supply voltage range.`,
        explanation:
          "Without a supply voltage range, FORGE cannot tell whether the selected power source is safe. Missing data is treated as unknown, not compatible.",
        nextSteps: [
          "Find the supply voltage range in the manufacturer datasheet and select a verified catalog part.",
          "Measure the supply voltage before connecting the component.",
        ],
        components: [consumer],
        relevantSpecs: [missingSpecRef(consumer.project.name, "Supply voltage")],
        evidenceStatus: "unknown",
      });
      state.addResult(result);
      continue;
    }

    const candidates = state.providers.filter(
      (provider) => provider.component.project.id !== consumer.project.id,
    );
    if (candidates.length === 0) {
      const result = finalizeResult({
        id: resultId,
        dimension: "electrical",
        ruleId: "electrical.supply-voltage",
        title: `Power supply for ${consumer.project.name}`,
        rawStatus: "unknown",
        summary: `${consumer.project.name} needs ${formatSpecNumber(supplySpec ?? alternateSpec)} but the project has no power source or regulator.`,
        explanation:
          "No structured power source is selected, so the supply voltage cannot be checked. A sensor or board cannot run without a correctly rated supply.",
        nextSteps: [
          "Add a battery, power supply, or voltage regulator whose output meets the supply requirement.",
          "Check the required current as well as the voltage.",
        ],
        components: [consumer],
        relevantSpecs: [
          specRef(consumer.project.name, "Supply voltage", formatSpecNumber(supplySpec ?? alternateSpec), specVerification(consumer, supplySpec ?? alternateSpec)),
        ],
        evidenceStatus: componentEvidence(consumer),
      });
      state.addResult(result);
      continue;
    }

    const ranked = candidates
      .map((provider) => {
        const option = bestSupplyOption(provider, supplySpec, alternateSpec);
        if (!option) return null;
        return { provider, option, rank: fitRank(option.fit) * 10 + KIND_ORDER[provider.kind] };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .sort((a, b) => a.rank - b.rank || a.provider.key.localeCompare(b.provider.key));

    const best = ranked[0];
    if (!best) continue;
    createSupplyResult(state, {
      id: resultId,
      ruleId: "electrical.supply-voltage",
      title: `Power supply for ${consumer.project.name}`,
      consumer,
      provider: best.provider,
      option: best.option,
    });
  }

  /* --------------------------- Regulator input ----------------------------- */
  for (const regulator of state.resolved) {
    if (regulator.role !== "regulator" || !regulator.catalog) continue;
    const electrical = regulator.catalog.specs.electrical;
    const resultId = `el-reg-input-${regulator.project.id}`;

    if (!electrical?.inputVoltage || !electrical?.outputVoltage) {
      const missing: string[] = [];
      if (!electrical?.inputVoltage) missing.push("input voltage range");
      if (!electrical?.outputVoltage) missing.push("output voltage");
      const result = finalizeResult({
        id: resultId,
        dimension: "electrical",
        ruleId: "electrical.regulator-input",
        title: `Regulator specifications for ${regulator.project.name}`,
        rawStatus: "unknown",
        summary: `The catalog record for ${regulator.project.name} is missing its ${missing.join(" and ")}.`,
        explanation:
          "Without input and output voltage specifications, FORGE cannot check whether this regulator works with your power source or loads. Unknown is not treated as compatible.",
        nextSteps: ["Verify the regulator input and output ratings from its datasheet and update the catalog selection."],
        components: [regulator],
        relevantSpecs: [
          missingSpecRef(regulator.project.name, "Input voltage range"),
          missingSpecRef(regulator.project.name, "Output voltage"),
        ],
        evidenceStatus: "unknown",
      });
      state.addResult(result);
      continue;
    }

    const candidates = state.providers.filter(
      (provider) =>
        provider.component.project.id !== regulator.project.id &&
        provider.kind !== "regulated-output" &&
        provider.ownerRole !== "regulator",
    );
    if (candidates.length === 0) {
      const result = finalizeResult({
        id: resultId,
        dimension: "electrical",
        ruleId: "electrical.regulator-input",
        title: `Input supply for ${regulator.project.name}`,
        rawStatus: "unknown",
        summary: `${regulator.project.name} accepts ${formatSpecNumber(electrical.inputVoltage)} on its input, but no battery or power supply is selected to feed it.`,
        explanation:
          "A regulator needs a higher-voltage source it can convert. With no power source in the project, its input cannot be checked.",
        nextSteps: ["Add a battery or power supply whose voltage stays inside the regulator input range."],
        components: [regulator],
        relevantSpecs: [
          specRef(
            regulator.project.name,
            "Input voltage range",
            formatSpecNumber(electrical.inputVoltage),
            specVerification(regulator, electrical.inputVoltage),
          ),
        ],
        evidenceStatus: componentEvidence(regulator),
      });
      state.addResult(result);
      continue;
    }

    const ranked = candidates
      .map((provider) => {
        const fit = fitVoltage(provider.min, provider.max, provider.nominal, electrical.inputVoltage);
        const rank = fitRank(fit) * 10 + KIND_ORDER[provider.kind];
        return { provider, option: { spec: electrical.inputVoltage as SpecNumber, label: "Input voltage range", fit, isAlternate: false }, rank };
      })
      .sort((a, b) => a.rank - b.rank || a.provider.key.localeCompare(b.provider.key));
    const best = ranked[0];
    createSupplyResult(state, {
      id: resultId,
      ruleId: "electrical.regulator-input",
      title: `Input supply for ${regulator.project.name}`,
      consumer: regulator,
      provider: best.provider,
      option: best.option,
    });
    const created = state.results.find((result) => result.id === resultId);
    if (created && (created.status === "compatible" || created.status === "compatible-with-conditions")) {
      const last = state.assignments[state.assignments.length - 1];
      if (last && last.resultId === resultId) last.kind = "regulator-input";
      // The connection label should say power input rather than generic supply.
      const connection = state.connections.find(
        (item) =>
          item.fromComponentId === best.provider.component.project.id &&
          item.toComponentId === regulator.project.id &&
          item.relationship === "powers",
      );
      if (connection) {
        connection.label = "regulator input";
        connection.explanation = `${best.provider.component.project.name} (${best.provider.roleLabel}) feeds ${regulator.project.name}'s input (${formatSpecNumber(electrical.inputVoltage)}).`;
      }
    }
  }

  /* ------------------------------ Chargers --------------------------------- */
  const batteries = state.resolved.filter(
    (component) => component.role === "power-source" && component.catalog?.category === "battery",
  );

  for (const charger of state.resolved) {
    if (charger.role !== "charger" || !charger.catalog) continue;
    const electrical = charger.catalog.specs.electrical;
    const power = charger.catalog.specs.power;
    const inputSpec = electrical?.inputVoltage ?? electrical?.supplyVoltage;
    const inputResultId = `el-charger-input-${charger.project.id}`;

    if (!inputSpec) {
      state.addResult(
        finalizeResult({
          id: inputResultId,
          dimension: "electrical",
          ruleId: "electrical.charger-input",
          title: `Charger input for ${charger.project.name}`,
          rawStatus: "unknown",
          summary: `The catalog record for ${charger.project.name} does not specify an input supply voltage.`,
          explanation: "Without an input voltage range, the charger supply cannot be checked.",
          nextSteps: ["Verify the charger input voltage range from its datasheet."],
          components: [charger],
          relevantSpecs: [missingSpecRef(charger.project.name, "Charger input voltage")],
          evidenceStatus: "unknown",
        }),
      );
    } else {
      const candidates = state.providers.filter(
        (provider) =>
          provider.component.project.id !== charger.project.id &&
          ((provider.ownerRole === "power-source" && provider.component.catalog?.category !== "battery") ||
            provider.kind === "regulator"),
      );
      if (candidates.length === 0) {
        state.addResult(
          finalizeResult({
            id: inputResultId,
            dimension: "electrical",
            ruleId: "electrical.charger-input",
            title: `Charger input for ${charger.project.name}`,
            rawStatus: "unknown",
            summary: `${charger.project.name} needs an input supply (${formatSpecNumber(inputSpec)}), but no suitable power supply or regulator is selected.`,
            explanation:
              "The charger input usually comes from a 5 V USB supply or a regulated source. No such source is in the project yet, so the input is unknown.",
            nextSteps: ["Add a power supply or regulator whose output fits the charger input range."],
            components: [charger],
            relevantSpecs: [
              specRef(charger.project.name, "Charger input voltage", formatSpecNumber(inputSpec), specVerification(charger, inputSpec)),
            ],
            evidenceStatus: componentEvidence(charger),
          }),
        );
      } else {
        const ranked = candidates
          .map((provider) => {
            const fit = fitVoltage(provider.min, provider.max, provider.nominal, inputSpec);
            const rank =
              fitRank(fit) * 10 +
              (provider.kind === "source" ? 0 : 1);
            return {
              provider,
              option: { spec: inputSpec, label: "Charger input voltage", fit, isAlternate: false },
              rank,
            };
          })
          .sort((a, b) => a.rank - b.rank || a.provider.key.localeCompare(b.provider.key));
        const best = ranked[0];
        createSupplyResult(state, {
          id: inputResultId,
          ruleId: "electrical.charger-input",
          title: `Charger input for ${charger.project.name}`,
          consumer: charger,
          provider: best.provider,
          option: best.option,
        });
        const last = state.assignments[state.assignments.length - 1];
        if (last && last.resultId === inputResultId) last.kind = "charger-input";
      }
    }

    /* Charger output vs battery maximum charge voltage. */
    const chargerOutputSpec = electrical?.outputVoltage ?? power?.chargeVoltageMax;
    if (batteries.length === 0) {
      state.addMissingRelationship({
        componentId: charger.project.id,
        componentName: charger.project.name,
        expectedRole: "Battery",
        description: `${charger.project.name} needs a compatible single-cell battery to charge. Add a battery or remove the charger.`,
      });
      state.addResult(
        finalizeResult({
          id: `el-charge-${charger.project.id}`,
          dimension: "electrical",
          ruleId: "electrical.charge-voltage",
          title: `Charger ↔ battery for ${charger.project.name}`,
          rawStatus: "unknown",
          summary: `${charger.project.name} has no battery selected to charge.`,
          explanation:
            "A charger must be matched to a specific battery chemistry and cell count. No battery is selected, so the charge voltage cannot be checked.",
          nextSteps: ["Add the battery you plan to charge and re-run the compatibility check."],
          components: [charger],
          relevantSpecs: [
            chargerOutputSpec
              ? specRef(charger.project.name, "Charge output voltage", formatSpecNumber(chargerOutputSpec), specVerification(charger, chargerOutputSpec))
              : missingSpecRef(charger.project.name, "Charge output voltage"),
            missingSpecRef("Battery", "Maximum charge voltage"),
          ],
          evidenceStatus: componentEvidence(charger),
        }),
      );
      continue;
    }

    for (const battery of batteries) {
      const batteryPower = battery.catalog?.specs.power;
      const batteryMaxSpec = batteryPower?.chargeVoltageMax;
      const chargerBounds = specBounds(chargerOutputSpec);
      const batteryBounds = specBounds(batteryMaxSpec);
      const chargerV = chargerBounds.nominal ?? chargerBounds.max;
      const batteryV = batteryBounds.nominal ?? batteryBounds.max;
      const resultId = `el-charge-${charger.project.id}-${battery.project.id}`;

      let rawStatus: "compatible" | "incompatible" | "unknown" = "unknown";
      let summary = `The charger output voltage or the battery's maximum charge voltage is not specified.`;
      let explanation =
        "Without both values, FORGE cannot confirm that the charger will stop at the battery's safe voltage. Unknown is not treated as compatible.";
      let nextSteps = ["Find the charger output voltage and the battery's maximum charge voltage in their datasheets."];

      if (chargerV != null && batteryV != null) {
        if (Math.abs(chargerV - batteryV) <= 0.05) {
          rawStatus = "compatible";
          summary = `${charger.project.name} charges to ${chargerV} V, matching ${battery.project.name}'s ${batteryV} V maximum charge voltage.`;
          explanation =
            "The charger's final voltage matches the battery's maximum safe charge voltage. The charger also needs enough current capability and correct polarity; check wiring before charging.";
          nextSteps = [
            "Verify battery polarity and connector pinout before connecting the charger.",
            "Do not leave lithium batteries charging unattended.",
          ];
        } else {
          rawStatus = "incompatible";
          summary = `${charger.project.name} charges to ${chargerV} V, but ${battery.project.name} allows at most ${batteryV} V.`;
          explanation =
            "Charging a lithium battery above its maximum voltage can cause overheating, fire, or permanent damage. Do not connect this charger to this battery.";
          nextSteps = [
            "Use a charger designed for this battery's cell count and chemistry.",
            "Do not attempt to charge this battery with the selected charger.",
          ];
        }
      }

      const result = finalizeResult({
        id: resultId,
        dimension: "electrical",
        ruleId: "electrical.charge-voltage",
        title: `Charger ↔ battery`,
        rawStatus,
        summary,
        explanation,
        nextSteps,
        components: [charger, battery],
        relevantSpecs: [
          chargerOutputSpec
            ? specRef(charger.project.name, "Charge output voltage", formatSpecNumber(chargerOutputSpec), specVerification(charger, chargerOutputSpec))
            : missingSpecRef(charger.project.name, "Charge output voltage"),
          batteryMaxSpec
            ? specRef(battery.project.name, "Maximum charge voltage", formatSpecNumber(batteryMaxSpec), specVerification(battery, batteryMaxSpec))
            : missingSpecRef(battery.project.name, "Maximum charge voltage"),
        ],
        evidenceStatus: worstEvidence([
          componentEvidence(charger),
          componentEvidence(battery),
          chargerOutputSpec?.verification,
          batteryMaxSpec?.verification,
        ].filter(Boolean) as VerificationOrUnknown[]),
      });
      state.addResult(result);
      state.addConnection({
        fromComponentId: charger.project.id,
        toComponentId: battery.project.id,
        relationship: "charges",
        label: "charges",
        explanation: `${charger.project.name} charges ${battery.project.name} (${charger.project.name} output ${formatSpecNumber(chargerOutputSpec)}).`,
        status: result.status,
        relatedResultIds: [result.id],
      });
    }
  }
}

export type { CatalogComponent, ProjectComponent, CatalogVerificationStatus };
