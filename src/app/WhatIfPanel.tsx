import { useState, useEffect } from "react";
import { X, ChevronDown, ChevronUp, Shuffle, Lock, AlertTriangle, Trash2, Check, Info, Sparkles, Palette } from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

type AdjustmentType = "flat" | "percent" | "ramp" | "perPeriod";
type InfluenceLevel = "High" | "Medium" | "Low";

type FactorConfig = {
  factorName: string;
  adjustmentType: AdjustmentType;
  flatValue: number;
  percentValue: number;
  rampStart: number;
  rampEnd: number;
  perPeriodValues: Record<string, number>;
  influence: InfluenceLevel;
  recommendedMin: number;
  recommendedMax: number;
  addToY?: boolean;
};

type ScenarioStyle = {
  legendName: string;
  color: string;
  lineStyle: "solid" | "dashed" | "dotted";
};

type ScenarioDef = {
  id: string;
  name: string;
  description: string;
  emoji: string;
  isSuggested: boolean;
  factorConfigs: Partial<FactorConfig>[];
};

type SelectedFactor = { name: string; agg: string };

export type AppliedScenario = {
  id: string;
  name: string;
  factors: FactorConfig[];
  style?: ScenarioStyle;
};

interface WhatIfPanelProps {
  open: boolean;
  viewMode?: boolean;
  onClose: () => void;
  forecastApplied: boolean;
  onOpenForecast: () => void;
  independentCols: SelectedFactor[];
  forecastLength: number;
  ignoreLast: number;
  confidence: string;
  forecastModel: string;
  targetName?: string;
  onApplyResults?: (scenarios: AppliedScenario[]) => void;
  setIndependentCols?: (cols: SelectedFactor[]) => void;
  availableColumns?: string[];
}

// ─── Constants ────────────────────────────────────────────────────────────────

const FORECAST_PERIODS = [
  { label: "May 25", baseline: 162 },
  { label: "Jun 25", baseline: 170 },
  { label: "Jul 25", baseline: 178 },
  { label: "Aug 25", baseline: 186 },
  { label: "Sep 25", baseline: 195 },
];

const HISTORICAL_PERIODS = [
  { label: "Jan 25", value: 120, type: "locked" as const },
  { label: "Feb 25", value: 135, type: "locked" as const },
  { label: "Mar 25", value: 142, type: "locked" as const },
  { label: "Apr 25", value: 155, type: "ignore" as const },
];

const SCENARIO_COLORS = ["#3b82f6", "#8b5cf6", "#10b981", "#f59e0b", "#ef4444"];

// Suggested scenario templates (Fallback if no exogenous factors)
const SUGGESTED_SCENARIOS: ScenarioDef[] = [
  {
    id: "optimistic",
    name: "Optimistic",
    emoji: "✨",
    description: "Best-case: sustained growth across all factors.",
    isSuggested: true,
    factorConfigs: [{ adjustmentType: "percent", percentValue: 20, recommendedMin: 10, recommendedMax: 35 }],
  },
  {
    id: "conservative",
    name: "Conservative",
    emoji: "🛡️",
    description: "Modest uplift, reduced risk exposure.",
    isSuggested: true,
    factorConfigs: [{ adjustmentType: "percent", percentValue: 8, recommendedMin: 2, recommendedMax: 15 }],
  },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function computeProjected(baseline: number, f: FactorConfig, periodLabel: string, periodIndex: number): number {
  switch (f.adjustmentType) {
    case "flat": return baseline + f.flatValue / 1000;
    case "percent": return baseline * (1 + f.percentValue / 100);
    case "ramp": {
      const pct = f.rampStart + ((f.rampEnd - f.rampStart) * periodIndex) / Math.max(FORECAST_PERIODS.length - 1, 1);
      return baseline * (1 + pct / 100);
    }
    case "perPeriod": return baseline + (f.perPeriodValues[periodLabel] ?? 0);
    default: return baseline;
  }
}

function buildDefaultFactor(col: SelectedFactor, influence: InfluenceLevel): FactorConfig {
  return {
    factorName: col.name,
    adjustmentType: "percent",
    flatValue: 0,
    percentValue: 0,
    rampStart: 0,
    rampEnd: 20,
    perPeriodValues: {},
    influence,
    recommendedMin: 5,
    recommendedMax: 30,
    addToY: false,
  };
}

function applyScenarioToFactor(base: FactorConfig, scenario: ScenarioDef, idx: number): FactorConfig {
  const override = scenario.factorConfigs[idx] ?? scenario.factorConfigs[0] ?? {};
  return { ...base, ...override };
}

// ─── Influence Bar ────────────────────────────────────────────────────────────

function InfluenceBar({ level }: { level: InfluenceLevel }) {
  const cfg = {
    High:   { bar: "w-full bg-green-500",  text: "text-green-600" },
    Medium: { bar: "w-2/3 bg-blue-500",    text: "text-blue-500" },
    Low:    { bar: "w-1/3 bg-gray-300",    text: "text-gray-400" },
  }[level];
  return (
    <div className="flex items-center gap-1.5">
      <div className="w-14 h-1.5 bg-gray-200 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${cfg.bar}`} />
      </div>
      <span className={`text-[10px] font-semibold ${cfg.text}`}>{level}</span>
    </div>
  );
}

// ─── Per-Period Inline Editor ─────────────────────────────────────────────────

function InlinePerPeriodEditor({ factor, onChange }: { factor: FactorConfig; onChange: (f: FactorConfig) => void }) {
  const setVal = (label: string, v: number) =>
    onChange({ ...factor, perPeriodValues: { ...factor.perPeriodValues, [label]: v } });

  return (
    <div className="mt-2">
      <div className="text-[10px] text-gray-400 mb-1.5 font-medium uppercase tracking-wider">Per-period Δ adjustments</div>
      {HISTORICAL_PERIODS.map((p) => (
        <div key={p.label} className={`flex items-center justify-between py-1.5 border-b border-gray-100 ${p.type === "ignore" ? "bg-yellow-50 px-2 rounded" : ""}`}>
          <span className="flex items-center gap-1.5 text-[12px] text-gray-400">
            {p.type === "locked" ? <Lock size={11} className="text-gray-300" /> : <AlertTriangle size={11} className="text-yellow-400" />}
            {p.label}
            {p.type === "ignore" && <span className="text-[10px] bg-yellow-100 text-yellow-600 px-1 rounded">ignore</span>}
          </span>
          <span className="text-[12px] text-gray-300">{p.value}K — locked</span>
        </div>
      ))}
      {FORECAST_PERIODS.map((p) => {
        const delta = factor.perPeriodValues[p.label] ?? 0;
        const proj = p.baseline + delta;
        return (
          <div key={p.label} className="flex items-center justify-between py-2 border-b border-gray-100">
            <span className="text-[12px] text-gray-700 w-14">{p.label}</span>
            <span className="text-[12px] text-gray-400 w-12 text-right">{p.baseline}K</span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                value={delta}
                onChange={(e) => setVal(p.label, Number(e.target.value))}
                className="w-[56px] border border-gray-200 rounded px-2 py-0.5 text-[12px] text-gray-700 text-right outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100"
              />
              <span className="text-[10px] text-gray-400">K</span>
            </div>
            <span className={`text-[12px] font-semibold w-12 text-right ${delta > 0 ? "text-blue-600" : delta < 0 ? "text-red-500" : "text-gray-500"}`}>
              {proj}K
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ─── Factor Adjustment Card ───────────────────────────────────────────────────

function FactorCard({ factor, onChange, originalValue }: { factor: FactorConfig; onChange: (f: FactorConfig) => void; originalValue?: number }) {
  const [expanded, setExpanded] = useState(true);
  const update = (patch: Partial<FactorConfig>) => onChange({ ...factor, ...patch });

  const currentVal = factor.adjustmentType === "flat" ? factor.flatValue / 1000
    : factor.adjustmentType === "percent" ? factor.percentValue
    : factor.adjustmentType === "ramp" ? factor.rampStart
    : 0;

  const sliderMin = factor.adjustmentType === "flat" ? factor.recommendedMin / 10 : factor.recommendedMin;
  const sliderMax = factor.adjustmentType === "flat" ? factor.recommendedMax / 10 : factor.recommendedMax;

  const onSliderChange = (v: number) => {
    if (factor.adjustmentType === "flat") update({ flatValue: v * 1000 });
    else if (factor.adjustmentType === "percent") update({ percentValue: v });
    else if (factor.adjustmentType === "ramp") update({ rampStart: v, rampEnd: Math.max(v + 10, factor.rampEnd) });
  };

  const isTweaked = originalValue !== undefined && Math.abs(currentVal - originalValue) > 0.01;

  const deltas = FORECAST_PERIODS.map((p, i) => {
    const proj = computeProjected(p.baseline, factor, p.label, i);
    return proj - p.baseline;
  });

  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden mb-3 bg-white">
      <div
        className="flex items-center justify-between px-3 py-2.5 cursor-pointer hover:bg-gray-50/60 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-2">
          <span className="text-gray-800 font-semibold text-[13px]">{factor.factorName}</span>
          <span className="text-[10px] bg-yellow-100 text-yellow-700 px-1.5 py-0.5 rounded font-medium border border-yellow-200">Exo</span>
        </div>
        <div className="flex items-center gap-3">
          <div
            className="flex items-center gap-1.5 mr-2"
            onClick={(e) => { e.stopPropagation(); update({ addToY: !factor.addToY }); }}
          >
            <span className="text-[10px] text-gray-500 font-medium">Plot on Chart</span>
            <div className={`relative w-6 h-3.5 rounded-full transition-colors ${factor.addToY ? "bg-blue-500" : "bg-gray-300"}`}>
              <div className={`absolute top-[2px] w-2.5 h-2.5 bg-white rounded-full shadow transition-transform ${factor.addToY ? "translate-x-[11px]" : "translate-x-[2px]"}`} />
            </div>
          </div>
          <InfluenceBar level={factor.influence} />
          {expanded ? <ChevronUp size={13} className="text-gray-400" /> : <ChevronDown size={13} className="text-gray-400" />}
        </div>
      </div>

      {expanded && (
        <div className="border-t border-gray-100 px-3 py-3 bg-gray-50/30 space-y-3">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-gray-500 w-[90px] shrink-0">Adjustment type</span>
            <div className="relative flex-1">
              <select
                value={factor.adjustmentType}
                onChange={(e) => update({ adjustmentType: e.target.value as AdjustmentType })}
                className="w-full text-[12px] border border-gray-200 rounded px-2 py-1.5 bg-white appearance-none pr-6 text-gray-700 outline-none focus:border-blue-400"
              >
                <option value="flat">Flat delta</option>
                <option value="percent">% Change</option>
                <option value="ramp">Ramp</option>
                <option value="perPeriod">Per Period</option>
              </select>
              <ChevronDown size={11} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            </div>
          </div>

          {factor.adjustmentType !== "perPeriod" && (
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className="bg-gray-100 rounded">
                    <td className="py-1 px-1.5 text-gray-500 font-medium">Period</td>
                    {FORECAST_PERIODS.map((p) => (
                      <td key={p.label} className="py-1 px-1.5 text-gray-500 font-medium text-right">{p.label}</td>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-gray-100">
                    <td className="py-1 px-1.5 text-gray-400 italic">Baseline</td>
                    {FORECAST_PERIODS.map((p) => (
                      <td key={p.label} className="py-1 px-1.5 text-right text-gray-500">{p.baseline}K</td>
                    ))}
                  </tr>
                  <tr className="border-b border-gray-100">
                    <td className="py-1 px-1.5 text-orange-500 italic font-medium">Δ</td>
                    {deltas.map((d, i) => (
                      <td key={i} className={`py-1 px-1.5 text-right font-medium ${d > 0 ? "text-orange-500" : d < 0 ? "text-red-400" : "text-gray-300"}`}>
                        {d > 0 ? "+" : ""}{d.toFixed(1)}K
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-1 px-1.5 text-green-600 italic font-medium">→</td>
                    {FORECAST_PERIODS.map((p, i) => {
                      const proj = computeProjected(p.baseline, factor, p.label, i);
                      return (
                        <td key={p.label} className="py-1 px-1.5 text-right text-green-600 font-semibold">{proj.toFixed(1)}K</td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {(factor.adjustmentType === "flat" || factor.adjustmentType === "percent") && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] text-gray-500">
                  {factor.adjustmentType === "flat" ? "Delta (K)" : "Delta %"}
                  <span className="text-gray-300 ml-1">· recommended {sliderMin}–{sliderMax}{factor.adjustmentType === "percent" ? "%" : "K"}</span>
                </span>
                <div className="flex items-center gap-1">
                  <span className="text-[12px] text-gray-700 font-medium">
                    {currentVal > 0 ? "+" : ""}{currentVal.toFixed(factor.adjustmentType === "flat" ? 1 : 0)}{factor.adjustmentType === "percent" ? "%" : "K"}
                  </span>
                  <input
                    type="number"
                    value={factor.adjustmentType === "flat" ? factor.flatValue / 1000 : factor.percentValue}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (factor.adjustmentType === "flat") update({ flatValue: v * 1000 });
                      else update({ percentValue: v });
                    }}
                    className="w-12 text-right border border-gray-200 rounded px-1.5 py-0.5 text-[11px] text-gray-700 outline-none focus:border-blue-400"
                  />
                </div>
              </div>
              <div className="relative">
                <div
                  className="absolute top-1/2 -translate-y-1/2 h-2 bg-blue-100 rounded"
                  style={{
                    left: `${((sliderMin - sliderMin) / (sliderMax * 1.5 - sliderMin)) * 100}%`,
                    width: `${((sliderMax - sliderMin) / (sliderMax * 1.5 - sliderMin)) * 100}%`,
                  }}
                />
                <input
                  type="range"
                  min={0}
                  max={sliderMax * 1.5}
                  step={factor.adjustmentType === "flat" ? 0.5 : 1}
                  value={currentVal}
                  onChange={(e) => onSliderChange(Number(e.target.value))}
                  className="relative w-full accent-blue-500"
                />
              </div>
              <div className="flex justify-between text-[10px] text-gray-300 mt-0.5">
                <span>0</span>
                <span className="text-blue-400">
                  {sliderMin}–{sliderMax} suggested
                  {isTweaked && <span className="ml-2 text-gray-400 italic">Original: {originalValue}{factor.adjustmentType === "percent" ? "%" : "K"}</span>}
                </span>
                <span>{(sliderMax * 1.5).toFixed(0)}{factor.adjustmentType === "percent" ? "%" : "K"}</span>
              </div>
            </div>
          )}

          {factor.adjustmentType === "ramp" && (
            <div>
              <div className="text-[11px] text-gray-500 mb-2">
                Linear ramp
                <span className="text-gray-300 ml-1">· recommended {factor.recommendedMin}–{factor.recommendedMax}%</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="text-[10px] text-gray-400 mb-1">Start %</div>
                  <input
                    type="number"
                    value={factor.rampStart}
                    onChange={(e) => update({ rampStart: Number(e.target.value) })}
                    className="w-full border border-gray-200 rounded px-2 py-1 text-[12px] text-gray-700 outline-none focus:border-blue-400"
                  />
                </div>
                <div>
                  <div className="text-[10px] text-gray-400 mb-1">End %</div>
                  <input
                    type="number"
                    value={factor.rampEnd}
                    onChange={(e) => update({ rampEnd: Number(e.target.value) })}
                    className="w-full border border-gray-200 rounded px-2 py-1 text-[12px] text-gray-700 outline-none focus:border-blue-400"
                  />
                </div>
              </div>
            </div>
          )}

          {factor.adjustmentType === "perPeriod" && (
            <InlinePerPeriodEditor factor={factor} onChange={onChange} />
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main WhatIfPanel ─────────────────────────────────────────────────────────

export default function WhatIfPanel({
  open,
  viewMode,
  onClose,
  forecastApplied,
  onOpenForecast,
  independentCols,
  setIndependentCols,
  availableColumns = [],
  forecastLength,
  ignoreLast,
  forecastModel,
  targetName = "Final Deal Revenue",
  onApplyResults,
}: WhatIfPanelProps) {
  const [savedScenarios, setSavedScenarios] = useState<ScenarioDef[]>([]);
  // Up to 2 active scenarios at a time
  const [activeScenarioIds, setActiveScenarioIds] = useState<string[]>([]);
  // Per-scenario expanded state (accordion)
  const [expandedScenarioIds, setExpandedScenarioIds] = useState<string[]>([]);
  // Per-scenario factor configs
  const [scenarioFactors, setScenarioFactors] = useState<Record<string, FactorConfig[]>>({});
  // Per-scenario explicit saved tweaks
  const [savedScenarioTweaks, setSavedScenarioTweaks] = useState<Record<string, FactorConfig[]>>({});
  // Per-scenario styling
  const [scenarioStyles, setScenarioStyles] = useState<Record<string, ScenarioStyle>>({});
  const [styleEditId, setStyleEditId] = useState<string | null>(null);

  const [targetExpanded, setTargetExpanded] = useState(false);
  const [addFactorOpen, setAddFactorOpen] = useState(false);
  const [saveCardOpen, setSaveCardOpen] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveDesc, setSaveDesc] = useState("");

  // Pending result for View Mode (only applied on explicit Apply)
  const [pendingApply, setPendingApply] = useState(false);

  const influenceLevels: InfluenceLevel[] = ["High", "Medium", "Low"];

  // Reset when independentCols change
  useEffect(() => {
    const newFactors = independentCols.map((col, i) => buildDefaultFactor(col, influenceLevels[i % 3]));
    setScenarioFactors(prev => {
      const next = { ...prev };
      activeScenarioIds.forEach(id => { next[id] = newFactors; });
      return next;
    });
    setActiveScenarioIds([]);
    setExpandedScenarioIds([]);
  }, [independentCols]);

  const dynamicScenarios: ScenarioDef[] = independentCols.length === 0 ? SUGGESTED_SCENARIOS : [
    {
      id: "optimistic-dyn",
      name: "Aggressive Expansion",
      emoji: "🚀",
      description: `Maximum push on ${independentCols.map(c => c.name).join(", ")}. High upside.`,
      isSuggested: true,
      factorConfigs: independentCols.map(() => ({ adjustmentType: "percent", percentValue: 20, recommendedMin: 10, recommendedMax: 35 })),
    },
    {
      id: "conservative-dyn",
      name: "Conservative Approach",
      emoji: "🛡️",
      description: `Modest uplift in factors, reduced risk exposure.`,
      isSuggested: true,
      factorConfigs: independentCols.map(() => ({ adjustmentType: "percent", percentValue: 8, recommendedMin: 2, recommendedMax: 15 })),
    }
  ];

  const allScenarios = [...dynamicScenarios, ...savedScenarios];

  const getFactorsForScenario = (id: string): FactorConfig[] => {
    return scenarioFactors[id] ?? independentCols.map((col, i) => buildDefaultFactor(col, influenceLevels[i % 3]));
  };

  const getStyleForScenario = (id: string, idx: number): ScenarioStyle => {
    return scenarioStyles[id] ?? {
      legendName: allScenarios.find(s => s.id === id)?.name ?? `Scenario ${idx + 1}`,
      color: SCENARIO_COLORS[idx % SCENARIO_COLORS.length],
      lineStyle: "solid",
    };
  };

  const toggleScenarioExpanded = (id: string) => {
    setExpandedScenarioIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const selectScenario = (s: ScenarioDef) => {
    if (activeScenarioIds.includes(s.id)) {
      // Deselect
      setActiveScenarioIds(prev => prev.filter(id => id !== s.id));
      setExpandedScenarioIds(prev => prev.filter(id => id !== s.id));
    } else {
      // Select (max 2)
      const newIds = activeScenarioIds.length < 2
        ? [...activeScenarioIds, s.id]
        : [activeScenarioIds[0], s.id];
      setActiveScenarioIds(newIds);
      // Expand the newly added scenario
      if (!expandedScenarioIds.includes(s.id)) {
        setExpandedScenarioIds(prev => [...prev, s.id]);
      }
      // Initialize factors if not already set
      if (!scenarioFactors[s.id]) {
        const base = independentCols.map((col, i) => buildDefaultFactor(col, influenceLevels[i % 3]));
        const preset = base.map((f, i) => applyScenarioToFactor(f, s, i));
        setScenarioFactors(prev => ({ ...prev, [s.id]: preset }));
      }
    }
  };

  const updateScenarioFactors = (id: string, newFactors: FactorConfig[]) => {
    setScenarioFactors(prev => ({ ...prev, [id]: newFactors }));
    setPendingApply(true);
  };

  const updateScenarioStyle = (id: string, patch: Partial<ScenarioStyle>) => {
    setScenarioStyles(prev => ({
      ...prev,
      [id]: { ...getStyleForScenario(id, activeScenarioIds.indexOf(id)), ...patch }
    }));
    setPendingApply(true);
  };

  const saveCurrentTweaks = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const f = scenarioFactors[id];
    if (f) setSavedScenarioTweaks(prev => ({ ...prev, [id]: f }));
  };

  const saveScenario = () => {
    const firstActiveFactors = activeScenarioIds[0] ? getFactorsForScenario(activeScenarioIds[0]) : independentCols.map((col, i) => buildDefaultFactor(col, influenceLevels[i % 3]));
    const newS: ScenarioDef = {
      id: `custom-${Date.now()}`,
      name: saveName || "Custom Scenario",
      emoji: "📌",
      description: saveDesc,
      isSuggested: false,
      factorConfigs: firstActiveFactors.map((f) => ({ ...f })),
    };
    setSavedScenarios((prev) => [...prev, newS]);
    setActiveScenarioIds(prev => prev.length < 2 ? [...prev, newS.id] : [prev[0], newS.id]);
    setExpandedScenarioIds(prev => [...prev, newS.id]);
    setScenarioFactors(prev => ({ ...prev, [newS.id]: firstActiveFactors }));
    setSaveCardOpen(false);
    setSaveDesc("");
  };

  const deleteScenario = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSavedScenarios((prev) => prev.filter((s) => s.id !== id));
    setActiveScenarioIds(prev => prev.filter(i => i !== id));
    setExpandedScenarioIds(prev => prev.filter(i => i !== id));
  };

  const buildAppliedScenarios = (): AppliedScenario[] => {
    return activeScenarioIds.map((id, idx) => ({
      id,
      name: allScenarios.find(s => s.id === id)?.name ?? id,
      factors: getFactorsForScenario(id),
      style: getStyleForScenario(id, idx),
    }));
  };

  const applyResults = () => {
    onApplyResults?.(buildAppliedScenarios());
    setPendingApply(false);
    if (!viewMode) onClose();
  };

  // Live updates for Edit Mode (immediate apply, no explicit button needed in edit mode)
  useEffect(() => {
    if (!viewMode && activeScenarioIds.length > 0) {
      onApplyResults?.(buildAppliedScenarios());
    }
  }, [scenarioFactors, activeScenarioIds, viewMode]);

  const hasAdjustments = activeScenarioIds.some(id => {
    const facs = getFactorsForScenario(id);
    return facs.some(f =>
      (f.adjustmentType === "flat" && f.flatValue !== 0) ||
      (f.adjustmentType === "percent" && f.percentValue !== 0) ||
      (f.adjustmentType === "ramp" && (f.rampStart !== 0 || f.rampEnd !== 0)) ||
      (f.adjustmentType === "perPeriod" && Object.values(f.perPeriodValues).some(v => v !== 0))
    );
  });

  if (!open) return null;

  // ── Empty State ──────────────────────────────────────────────────────────────
  if (!forecastApplied) {
    return (
      <div className="w-[400px] shrink-0 bg-white shadow-[-4px_0_20px_rgba(0,0,0,0.07)] flex flex-col border-l border-gray-200">
        <div className="px-5 py-4 border-b border-gray-200 flex justify-between items-center">
          <div className="flex items-center gap-2.5">
            <Shuffle size={15} className="text-gray-500" />
            <div>
              <h2 className="text-gray-800 font-semibold text-[14px] leading-tight">What-If Analysis</h2>
              <p className="text-gray-400 text-[11px] mt-0.5">Scenario simulation</p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 bg-gray-50 flex flex-col items-center justify-center px-10 text-center">
          <div className="w-12 h-12 bg-white border border-gray-200 rounded-xl flex items-center justify-center mb-5 shadow-sm">
            <Shuffle size={22} className="text-gray-400" strokeWidth={1.5} />
          </div>
          <h3 className="text-gray-800 font-semibold text-[15px] mb-2">No forecast setup yet</h3>
          <p className="text-gray-500 text-[13px] leading-relaxed mb-7 max-w-[280px]">
            What-If Analysis runs <span className="font-semibold text-gray-700">on top of a forecast</span>. Set up a forecast with What-If enabled to continue.
          </p>
          <button
            onClick={() => { onClose(); onOpenForecast(); }}
            className="bg-blue-500 hover:bg-blue-600 text-white font-medium py-2 px-5 rounded text-[13px] transition-colors mb-8"
          >
            + Add Forecast Setup
          </button>
          <div className="flex items-center gap-2 text-[11px] text-gray-400">
            {["Add forecast", "Add exo factor", "Configure", "View"].map((step, i) => (
              <span key={step} className="flex items-center gap-1.5">
                <span className="text-blue-500 font-semibold bg-blue-50 rounded-full w-4 h-4 flex items-center justify-center text-[10px]">{i + 1}</span>
                <span>{step}</span>
                {i < 3 && <span className="text-gray-300 ml-1">›</span>}
              </span>
            ))}
          </div>
        </div>
        <div className="px-5 py-3 border-t border-gray-200 bg-white flex justify-between items-center">
          <span className="text-gray-400 text-[12px]">Add a forecast to begin</span>
          <button disabled className="bg-gray-100 text-gray-400 border border-gray-200 px-4 py-1.5 rounded text-[12px] font-medium cursor-not-allowed">
            Apply &amp; View Results →
          </button>
        </div>
      </div>
    );
  }

  // ── Active State ─────────────────────────────────────────────────────────────
  return (
    <div className="w-[440px] shrink-0 bg-white shadow-[-4px_0_20px_rgba(0,0,0,0.07)] flex flex-col border-l border-gray-200">

      {/* Header */}
      <div className="px-5 py-3.5 border-b border-gray-200 flex justify-between items-center shrink-0">
        <div className="flex items-center gap-2.5">
          <Shuffle size={15} className="text-gray-500" />
          <div>
            <h2 className="text-gray-800 font-semibold text-[14px] leading-tight">What-If Analysis</h2>
            <p className="text-gray-400 text-[11px] mt-0.5">Scenario simulation · {targetName}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {viewMode && activeScenarioIds.length > 0 && (
            <span className="text-[10px] text-gray-400">Select up to 2 scenarios</span>
          )}
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Scrollable body */}
      <div className="flex-1 overflow-y-auto">

        {/* ── 1. Target Details ─────────────────────────── */}
        <div className="px-5 py-4 border-b border-gray-100">
          <div className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mb-2.5">Target</div>
          <div
            className="flex items-start justify-between cursor-pointer group"
            onClick={() => setTargetExpanded(!targetExpanded)}
          >
            <div>
              <div className="text-[13px] text-gray-800 font-semibold group-hover:text-blue-600 transition-colors flex items-center gap-1">
                {targetExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />} {targetName}
              </div>
              <div className="text-[11px] text-gray-400 mt-0.5 ml-4">
                {forecastModel} · {forecastLength} period(s) ahead · ignore last {ignoreLast}
              </div>
            </div>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="text-[10px] bg-gray-100 text-gray-500 px-2 py-0.5 rounded font-medium border border-gray-200">{forecastModel}</span>
              {independentCols.length > 0 && (
                <span className="text-[10px] bg-yellow-50 text-yellow-700 border border-yellow-200 px-2 py-0.5 rounded">
                  {independentCols.length} exo
                </span>
              )}
            </div>
          </div>

          {targetExpanded && (
            <div className="mt-3 pt-3 border-t border-gray-100 pl-4">
              {independentCols.length > 0 ? (
                <div className="flex flex-col gap-2">
                  <div className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider">Exogenous Factors</div>
                  {independentCols.map((c, i) => (
                    <div key={i} className="text-[12px] text-gray-700 flex items-center gap-1.5 justify-between group/factor">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] bg-yellow-100 text-yellow-700 px-1 py-0.5 rounded font-medium border border-yellow-200">Exo</span>
                        {c.name}
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setIndependentCols?.(independentCols.filter((_, idx) => idx !== i));
                        }}
                        className="opacity-0 group-hover/factor:opacity-100 transition-opacity text-gray-300 hover:text-red-500 p-0.5"
                        title="Remove factor"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                  <div className="relative mt-1">
                    <button onClick={() => setAddFactorOpen(!addFactorOpen)} className="text-[11px] text-blue-500 font-medium hover:underline flex items-center gap-1">
                      + Add Factors
                    </button>
                    {addFactorOpen && (
                      <div className="absolute left-0 top-full mt-1 z-50 bg-white border border-gray-200 rounded shadow-lg p-2 w-[160px]">
                        {availableColumns.filter(c => !independentCols.find(ic => ic.name === c)).map(c => (
                          <button
                            key={c}
                            onClick={() => { setIndependentCols?.([...independentCols, { name: c, agg: "Sum" }]); setAddFactorOpen(false); }}
                            className="block w-full text-left px-2 py-1.5 text-[11px] text-gray-700 hover:bg-gray-50 rounded"
                          >
                            {c}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <div className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider">No Exogenous Factors</div>
                  <div className="relative">
                    <button onClick={() => setAddFactorOpen(!addFactorOpen)} className="text-[11px] text-blue-500 font-medium hover:underline flex items-center gap-1">
                      + Add Factors
                    </button>
                    {addFactorOpen && (
                      <div className="absolute left-0 top-full mt-1 z-50 bg-white border border-gray-200 rounded shadow-lg p-2 w-[160px]">
                        {availableColumns.map(c => (
                          <button
                            key={c}
                            onClick={() => { setIndependentCols?.([...independentCols, { name: c, agg: "Sum" }]); setAddFactorOpen(false); }}
                            className="block w-full text-left px-2 py-1.5 text-[11px] text-gray-700 hover:bg-gray-50 rounded"
                          >
                            {c}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── 2. Scenarios — Accordion layout ───────────── */}
        <div className="px-5 py-4 border-b border-gray-100">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider">Scenarios</div>
              {viewMode && (
                <span className="text-[10px] bg-blue-50 text-blue-500 border border-blue-200 px-1.5 py-0.5 rounded">
                  {activeScenarioIds.length}/2 selected
                </span>
              )}
            </div>
            <button className="text-gray-300 hover:text-gray-500">
              <Info size={12} />
            </button>
          </div>

          <div className="flex flex-col gap-2 mb-3">
            {allScenarios.map((s) => {
              const isSelected = activeScenarioIds.includes(s.id);
              const isPrimary = activeScenarioIds[0] === s.id;
              const scenarioIndex = activeScenarioIds.indexOf(s.id);
              const isExpanded = expandedScenarioIds.includes(s.id);
              const style = getStyleForScenario(s.id, scenarioIndex >= 0 ? scenarioIndex : 0);
              const factors = getFactorsForScenario(s.id);
              const hasSavedTweaks = !!savedScenarioTweaks[s.id];
              const hasTweaks = isSelected && JSON.stringify(factors) !== JSON.stringify(
                independentCols.map((col, i) => applyScenarioToFactor(buildDefaultFactor(col, influenceLevels[i % 3]), s, i))
              );

              return (
                <div
                  key={s.id}
                  className={`border rounded-lg overflow-hidden transition-all group ${
                    isSelected
                      ? "border-blue-400 shadow-sm"
                      : "border-gray-200 bg-white hover:border-blue-200 hover:shadow-sm"
                  }`}
                >
                  {/* Scenario Card Header */}
                  <div
                    className={`p-3 cursor-pointer ${isSelected ? "bg-blue-50" : "bg-white"}`}
                    onClick={() => selectScenario(s)}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-sm">{s.emoji}</span>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-[13px] text-gray-800">{s.name}</span>
                            {isSelected && (
                              <span
                                className="inline-block w-2.5 h-2.5 rounded-full"
                                style={{ backgroundColor: style.color }}
                              />
                            )}
                            {isSelected && activeScenarioIds.length > 1 && (
                              <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${isPrimary ? "bg-blue-100 text-blue-700" : "bg-purple-100 text-purple-700"}`}>
                                {isPrimary ? "S1" : "S2"}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-gray-500 leading-snug mt-0.5">{s.description}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 ml-2">
                        {isSelected && (
                          <>
                            {/* Style toggle */}
                            <button
                              onClick={(e) => { e.stopPropagation(); setStyleEditId(styleEditId === s.id ? null : s.id); }}
                              className="text-gray-400 hover:text-blue-500 p-0.5"
                              title="Edit style"
                            >
                              <Palette size={13} />
                            </button>
                            {/* Expand adjustments */}
                            <button
                              onClick={(e) => { e.stopPropagation(); toggleScenarioExpanded(s.id); }}
                              className="text-gray-400 hover:text-gray-600 p-0.5"
                            >
                              {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            </button>
                          </>
                        )}
                        {!s.isSuggested && (
                          <button
                            onClick={(e) => deleteScenario(s.id, e)}
                            className="text-gray-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity p-0.5"
                            title="Delete scenario"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                        {!isSelected && (
                          <div className="w-4 h-4 rounded-full border-2 border-gray-300 group-hover:border-blue-400 transition-colors" />
                        )}
                        {isSelected && (
                          <div className="w-4 h-4 rounded-full bg-blue-500 flex items-center justify-center">
                            <Check size={9} className="text-white" />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Save status row */}
                    {isSelected && (
                      <div className="mt-2 pt-1.5 border-t border-blue-100 flex items-center justify-between">
                        {hasSavedTweaks ? (
                          <span className="text-[10px] text-green-600 flex items-center gap-1"><Check size={9} /> Adjustments saved</span>
                        ) : hasTweaks ? (
                          <span className="text-[10px] text-amber-500 italic">Unsaved changes</span>
                        ) : (
                          <span className="text-[10px] text-gray-300">Default config</span>
                        )}
                        <button
                          onClick={(e) => saveCurrentTweaks(s.id, e)}
                          className="text-[10px] px-2 py-0.5 rounded bg-blue-500 text-white hover:bg-blue-600 font-medium"
                        >
                          {hasSavedTweaks ? "Update" : "Save"}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Style editor */}
                  {isSelected && styleEditId === s.id && (
                    <div className="border-t border-blue-100 px-3 py-2.5 bg-white space-y-2">
                      <div className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mb-1">Styling</div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-gray-500 w-24 shrink-0">Legend name</span>
                        <input
                          type="text"
                          value={style.legendName}
                          onChange={(e) => updateScenarioStyle(s.id, { legendName: e.target.value })}
                          className="flex-1 border border-gray-200 rounded px-2 py-1 text-[11px] text-gray-700 outline-none focus:border-blue-400"
                          onClick={(e) => e.stopPropagation()}
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-gray-500 w-24 shrink-0">Line color</span>
                        <div className="flex gap-1.5">
                          {SCENARIO_COLORS.map(c => (
                            <button
                              key={c}
                              onClick={(e) => { e.stopPropagation(); updateScenarioStyle(s.id, { color: c }); }}
                              className={`w-5 h-5 rounded-full border-2 transition-all ${style.color === c ? "border-gray-700 scale-110" : "border-transparent"}`}
                              style={{ backgroundColor: c }}
                            />
                          ))}
                          <input
                            type="color"
                            value={style.color}
                            onChange={(e) => { updateScenarioStyle(s.id, { color: e.target.value }); }}
                            className="w-5 h-5 rounded cursor-pointer border border-gray-200"
                            title="Custom color"
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-gray-500 w-24 shrink-0">Line style</span>
                        <div className="flex gap-1.5">
                          {(["solid", "dashed", "dotted"] as const).map(ls => (
                            <button
                              key={ls}
                              onClick={(e) => { e.stopPropagation(); updateScenarioStyle(s.id, { lineStyle: ls }); }}
                              className={`px-2 py-0.5 rounded text-[10px] border transition-colors ${style.lineStyle === ls ? "bg-blue-500 text-white border-blue-500" : "bg-white text-gray-600 border-gray-200 hover:border-blue-300"}`}
                            >
                              {ls}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Accordion: Factor Adjustments */}
                  {isSelected && isExpanded && (
                    <div className="border-t border-gray-100 px-3 py-3 bg-gray-50/40">
                      <div className="flex items-center justify-between mb-2">
                        <div className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider">Factor Adjustments</div>
                        <span className="text-[10px] text-gray-400">{factors.length} variable(s)</span>
                      </div>
                      {factors.length === 0 ? (
                        <div className="border border-dashed border-gray-200 rounded-lg py-4 text-center">
                          <p className="text-[12px] text-gray-400">No exogenous factors configured.</p>
                        </div>
                      ) : (
                        factors.map((f, i) => {
                          const baseF = independentCols[i] ? buildDefaultFactor(independentCols[i], influenceLevels[i % 3]) : null;
                          const originalFactor = baseF ? applyScenarioToFactor(baseF, s, i) : undefined;
                          const originalValue = originalFactor
                            ? (originalFactor.adjustmentType === "percent" ? originalFactor.percentValue : originalFactor.flatValue / 1000)
                            : undefined;
                          return (
                            <FactorCard
                              key={f.factorName}
                              factor={{ ...f, addToY: f.addToY ?? true }}
                              originalValue={originalValue}
                              onChange={(updated) => updateScenarioFactors(s.id, factors.map((x, idx) => idx === i ? updated : x))}
                            />
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Create custom scenario */}
            <button
              onClick={() => { setSaveCardOpen(!saveCardOpen); setSaveName("My Scenario"); }}
              className={`flex items-center justify-center gap-1 text-[12px] px-3 py-2 rounded-lg border border-dashed transition-colors ${
                saveCardOpen
                  ? "border-blue-400 text-blue-600 bg-blue-50"
                  : "border-gray-300 text-gray-500 hover:border-blue-400 hover:text-blue-500 bg-white"
              }`}
            >
              <Sparkles size={11} />
              Create custom scenario
            </button>
          </div>

          {saveCardOpen && (
            <div className="border border-gray-200 rounded-lg p-3.5 bg-gray-50 mt-2">
              <div className="text-[12px] font-semibold text-gray-700 mb-2.5">Create custom scenario</div>
              <input
                type="text"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                placeholder="Scenario name"
                className="w-full border border-gray-200 rounded px-2.5 py-1.5 text-[12px] text-gray-700 mb-2 outline-none focus:border-blue-400 bg-white"
              />
              <textarea
                value={saveDesc}
                onChange={(e) => setSaveDesc(e.target.value)}
                placeholder="Short description — what is this scenario testing?"
                rows={2}
                className="w-full border border-gray-200 rounded px-2.5 py-1.5 text-[12px] text-gray-500 mb-2 outline-none focus:border-blue-400 bg-white resize-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => { setSaveCardOpen(false); setSaveDesc(""); }}
                  className="px-3 py-1.5 border border-gray-300 rounded text-[12px] text-gray-600 hover:bg-gray-100"
                >
                  Cancel
                </button>
                <button
                  onClick={saveScenario}
                  className="px-3 py-1.5 bg-blue-500 hover:bg-blue-600 text-white rounded text-[12px] font-medium flex items-center gap-1.5"
                >
                  <Check size={12} /> Save Scenario
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Prompt when nothing selected */}
        {activeScenarioIds.length === 0 && (
          <div className="px-5 py-8 text-center">
            <Sparkles size={20} className="text-gray-300 mx-auto mb-2" />
            <p className="text-[13px] text-gray-400">Select a scenario above to configure adjustments.</p>
            <p className="text-[11px] text-gray-300 mt-1">Each scenario defines factor adjustments and recommended ranges.</p>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-5 py-3 border-t border-gray-200 bg-white flex justify-between items-center shrink-0">
        <span className="text-gray-400 text-[12px]">
          {activeScenarioIds.length > 0
            ? `${activeScenarioIds.length} scenario(s) active`
            : "Select a scenario to begin"}
        </span>
        <button
          disabled={activeScenarioIds.length === 0 && !hasAdjustments}
          onClick={applyResults}
          className={`px-4 py-2 rounded text-[12px] font-medium transition-colors ${
            activeScenarioIds.length > 0 || hasAdjustments
              ? viewMode && pendingApply
                ? "bg-orange-500 hover:bg-orange-600 text-white animate-pulse"
                : "bg-blue-500 hover:bg-blue-600 text-white"
              : "bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed"
          }`}
        >
          {viewMode ? (pendingApply ? "Apply Changes →" : "Apply →") : "Apply & View Results →"}
        </button>
      </div>
    </div>
  );
}
