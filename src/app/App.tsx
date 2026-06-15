import { useState, useEffect } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  Star,
  RefreshCw,
  Save,
  Undo2,
  Settings,
  BarChart2,
  Table2,
  BarChart,
  AlignLeft,
  List,
  MoreHorizontal,
  ChevronDown,
  X,
  Lightbulb,
  Users,
  Plus,
  Sparkles,
  Share,
  MessageSquare,
  Clock,
  PieChart,
  Tag,
  MoreVertical,
  Info,
  Trash2,
  AlertTriangle,
  ChevronRight,
} from "lucide-react";
import WhatIfPanel from "./WhatIfPanel";

const rawData = [
  { month: "Mar 2017", value: 1135000 },
  { month: "Apr 2017", value: 720000 },
  { month: "May 2017", value: 1025000 },
  { month: "Jun 2017", value: 1340000 },
  { month: "Jul 2017", value: 698000 },
  { month: "Aug 2017", value: 1050000 },
  { month: "Sep 2017", value: 1235000 },
  { month: "Oct 2017", value: 730000 }, // end of historical
  { month: "Nov 2017", value: 940000 },
  { month: "Dec 2017", value: 935000 },
  { month: "Jan 2018", value: 925000 },
  { month: "Feb 2018", value: 915000 },
  { month: "Mar 2018", value: 905000 },
  { month: "Apr 2018", value: 895000 },
];

const formatYAxis = (value: number) => `$${(value / 1000).toFixed(0)}000`;

// ── Types ──────────────────────────────────────────────────────────────────────
type SelectedFactor = { name: string; agg: string };

interface ForecastModelConfig {
  id: string;
  target: string;           // Y-axis target name
  whatIfEnabled: boolean;   // Enable What-If toggle
  independentCols: SelectedFactor[];  // exo factors
  dependentCols: SelectedFactor[];    // endo factors
  forecastModel: string;
  forecastLength: number;
  ignoreLast: number;
  confidence: string;
  applied: boolean;         // has this model been applied?
  ifPanelOpen: boolean;
  addColMode: "dep" | "indep" | null;
  addColSearch: string;
  selectedToAdd: string | null;
  viewSeriesOpen: boolean;
  subSeriesToggles: Record<string, boolean>;
  subSeriesModels: Record<string, string>;
  activeScenarios: any[];
}

function buildDefaultModel(target: string, whatIfEnabled = false): ForecastModelConfig {
  return {
    id: `model-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    target,
    whatIfEnabled,
    independentCols: [],
    dependentCols: [],
    forecastModel: "Auto",
    forecastLength: 5,
    ignoreLast: 1,
    confidence: "None",
    applied: false,
    ifPanelOpen: false,
    addColMode: null,
    addColSearch: "",
    selectedToAdd: null,
    viewSeriesOpen: false,
    subSeriesToggles: {},
    subSeriesModels: {},
    activeScenarios: [],
  };
}

export default function App() {
  // ── UI State ────────────────────────────────────────────────────────────────
  const [viewMode, setViewMode] = useState(false);
  const [whatIfMode, setWhatIfMode] = useState(false);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [forecastOpen, setForecastOpen] = useState(false);
  const [showLegend, setShowLegend] = useState(true);
  const [showInfo, setShowInfo] = useState(true);
  const [displayNegative, setDisplayNegative] = useState(false);
  const [showIgnored, setShowIgnored] = useState(false);
  const [visibleLines, setVisibleLines] = useState<Record<string, boolean>>({});
  const [moreOptionsOpen, setMoreOptionsOpen] = useState<string | null>(null); // model id or null
  const [legendNames, setLegendNames] = useState<Record<string, string>>({});
  const [forecastStyles, setForecastStyles] = useState<Record<string, string>>({});

  // Add Forecast Series picker
  const [addSeriesPickerOpen, setAddSeriesPickerOpen] = useState(false);

  // ── Available Y-Axis Targets ─────────────────────────────────────────────────
  // These come from the chart's Y-Axis configuration; at least one must exist
  const [yAxisTargets, setYAxisTargets] = useState<string[]>(["Final Deal Revenue"]);

  // ── Forecast Models Collection ───────────────────────────────────────────────
  const [forecastModels, setForecastModels] = useState<ForecastModelConfig[]>([]);

  // Which model is currently selected in the What-If panel
  const [whatIfModelId, setWhatIfModelId] = useState<string | null>(null);

  // Derived: the model whose What-If panel is displayed
  const activeWhatIfModel = forecastModels.find(m => m.id === whatIfModelId) ?? forecastModels.find(m => m.whatIfEnabled && m.applied) ?? null;

  // ── Global chart-level scenario/lines (derived from first applied model for chart rendering) ─
  const primaryModel = forecastModels.find(m => m.applied);
  const primaryScenario = primaryModel?.activeScenarios?.[0];
  const plottedFactors = primaryScenario?.factors ? primaryScenario.factors.filter((f: any) => f && f.addToY) : [];

  // ── Per-model helpers ────────────────────────────────────────────────────────
  const updateModel = (id: string, patch: Partial<ForecastModelConfig>) => {
    setForecastModels(prev => prev.map(m => m.id === id ? { ...m, ...patch } : m));
  };

  const deriveModelAlgo = (m: ForecastModelConfig): string => {
    if (!m.whatIfEnabled) {
      if (m.forecastModel === "ARIMAX") return "ARIMA";
      if (m.forecastModel === "VARX") return "VAR";
      return m.forecastModel;
    }
    if (m.independentCols.length > 0 && m.dependentCols.length > 0) return "VARX";
    if (m.independentCols.length > 0) return "ARIMAX";
    return m.forecastModel;
  };

  // Sync model algorithm whenever factors change
  useEffect(() => {
    setForecastModels(prev => prev.map(m => {
      const derived = deriveModelAlgo(m);
      return derived !== m.forecastModel ? { ...m, forecastModel: derived } : m;
    }));
  }, [forecastModels.map(m => `${m.id}:${m.independentCols.length}:${m.dependentCols.length}:${m.whatIfEnabled}`).join("|")]);

  const availableColumns = ["Price", "Marketing_Spend", "Discount", "Profit 1", "Profit 2", "Cost Index", "Season Index"];
  const aggregations = ["Sum", "Maximum", "Minimum", "Average"];

  // Targets that don't yet have a forecast model
  const availableTargetsForNewModel = yAxisTargets.filter(
    t => !forecastModels.find(m => m.target === t)
  );

  // Primary scenario for chart
  const activeScenarios = primaryModel?.activeScenarios ?? [];

  // Legacy compat: forecastApplied = any model applied with whatIf
  const forecastApplied = forecastModels.some(m => m.applied);

  // Legacy summary helpers
  const getTotalSelected = (m: ForecastModelConfig) => m.independentCols.length + m.dependentCols.length;
  const getIfSummary = (m: ForecastModelConfig) => {
    const total = getTotalSelected(m);
    return total > 0 ? `${total} selected` : "Select columns";
  };

  // Process data for the chart
  const data = rawData.map((d, i) => {
    const isHistorical = i <= 7; // up to Oct 2017
    let val: any = { month: d.month };
    
    if (isHistorical) {
      val.historical = d.value;
      if (i === 7 && forecastApplied) {
        val.forecast_base = d.value; // connecting point
        activeScenarios.forEach((scen, idx) => {
          val[`forecast_s${idx}`] = d.value;
        });
        plottedFactors.forEach((f: any) => {
          // just a visual connecting point, we'll start factors from Nov
        });
      }
    } else {
      if (forecastApplied) {
        // Base forecast
        val.forecast_base = d.value;

        // Apply adjustments per scenario
        activeScenarios.forEach((scen, idx) => {
          if (!scen || !scen.factors) return;
          let forecastedValue = d.value;
          scen.factors.filter((f: any) => f && f.addToY).forEach((f: any) => {
            const forecastIndex = i - 8;
            if (f.adjustmentType === "flat") forecastedValue += (f.flatValue || 0) / 1000;
            if (f.adjustmentType === "percent") forecastedValue *= (1 + (f.percentValue || 0) / 100);
            if (f.adjustmentType === "ramp") {
               const pct = (f.rampStart || 0) + (((f.rampEnd || 0) - (f.rampStart || 0)) * forecastIndex) / 5;
               forecastedValue *= (1 + pct / 100);
            }
            if (f.adjustmentType === "perPeriod") {
               forecastedValue += ((f.perPeriodValues && f.perPeriodValues[d.month]) || 0) * 1000;
            }
          });
          val[`forecast_s${idx}`] = forecastedValue;
        });

        // Plot factors independently (using the primary scenario's adjustments to determine the factor's standalone line)
        // Here we just plot a mock standalone line for the factor (e.g. baseline + flat)
        plottedFactors.forEach((f: any) => {
          let factorVal = 0;
          if (f.adjustmentType === "flat") factorVal = f.flatValue;
          if (f.adjustmentType === "percent") factorVal = (d.value / 1000000) * f.percentValue; // mockup factor
          if (f.adjustmentType === "ramp") factorVal = f.rampEnd;
          if (f.adjustmentType === "perPeriod") factorVal = f.perPeriodValues[d.month] || 0;
          val[`factor_${f.factorName}`] = factorVal;
        });
      }
    }
    return val;
  });

  const toggleLine = (key: string) => {
    setVisibleLines(prev => ({ ...prev, [key]: prev[key] === false ? true : false }));
  };

  const isLineVisible = (key: string) => visibleLines[key] !== false;

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col overflow-hidden">
      {/* Top bar (Conditional based on viewMode) */}
      {viewMode ? (
        <>
          <div className="bg-white border-b border-gray-200 px-4 py-2 flex items-center justify-between">
            {/* Left */}
            <div className="flex items-center gap-3">
              <span className="font-semibold text-gray-800 text-sm">Sales Revenue Forecast</span>
              <Tag size={14} className="text-blue-500 cursor-pointer" />
              <Star size={14} className="text-gray-400 cursor-pointer hover:text-yellow-400" />
              <RefreshCw size={14} className="text-gray-400 cursor-pointer" />
              <button className="flex items-center gap-1 text-gray-600 text-xs border border-gray-300 rounded px-2 py-1 hover:bg-gray-50">
                <Save size={12} /> Save
              </button>
              <MoreVertical size={14} className="text-gray-400 cursor-pointer ml-1" />
            </div>

            {/* Right */}
            <div className="flex items-center gap-2">
              <button onClick={() => setViewMode(false)} className="bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-medium px-3 py-1.5 rounded">
                Edit Design
              </button>
              <button className="text-blue-600 border border-blue-200 bg-blue-50 rounded px-2 py-1.5 hover:bg-blue-100 flex items-center justify-center transition-colors">
                <Plus size={14} />
              </button>
              <button
                onClick={() => {
                  const next = !whatIfMode;
                  setWhatIfMode(next);
                  if (next) setWhatIfFactor("On");
                }}
                className={`flex items-center gap-1.5 text-[13px] font-medium px-3 py-1.5 rounded border transition-colors ml-1 ${
                  whatIfMode
                    ? "bg-blue-500 border-blue-500 text-white"
                    : "bg-white border-gray-300 text-gray-700 hover:border-blue-400 hover:text-blue-600"
                }`}
              >
                <Lightbulb size={13} />
                What-If Analysis
              </button>
              <button className="text-gray-400 border border-gray-200 rounded px-3 py-1.5 text-[13px] font-medium cursor-not-allowed bg-gray-50 flex items-center gap-1.5 ml-1">
                <Sparkles size={13} /> Insights
              </button>
              <button className="text-gray-700 border border-gray-300 rounded px-3 py-1.5 text-[13px] font-medium hover:bg-gray-50 transition-colors ml-1">
                Share
              </button>
              <div className="h-4 w-px bg-gray-300 mx-1" />
              <button className="text-gray-500 hover:text-gray-700 p-1.5 border border-gray-300 rounded bg-white ml-1"><Share size={14} /></button>
              <button className="text-gray-500 hover:text-gray-700 p-1.5 border border-gray-300 rounded bg-white"><MessageSquare size={14} /></button>
              <button className="text-gray-500 hover:text-gray-700 p-1.5 border border-gray-300 rounded bg-white"><Clock size={14} /></button>
              <button className="text-gray-500 hover:text-gray-700 p-1.5 border border-gray-300 rounded bg-white"><Settings size={14} /></button>
            </div>
          </div>
          <div className="bg-white border-b border-gray-200 px-4 py-2 flex items-center gap-2">
            <button className="text-[13px] px-3 py-1.5 border border-gray-300 rounded text-gray-700 font-medium hover:bg-gray-50 bg-white">Sort</button>
            <button className="text-[13px] px-3 py-1.5 border border-gray-300 rounded text-gray-700 font-medium hover:bg-gray-50 bg-white">Underlying Data</button>
            <div className="h-4 w-px bg-gray-300 mx-2" />
            <div className="flex gap-1.5">
              <div className="w-[26px] h-[26px] rounded bg-green-100 flex items-center justify-center cursor-pointer border border-green-200"><PieChart size={13} className="text-green-600" /></div>
              <div className="w-[26px] h-[26px] rounded bg-blue-100 flex items-center justify-center cursor-pointer border border-blue-200"><BarChart2 size={13} className="text-blue-600" /></div>
              <div className="w-[26px] h-[26px] rounded bg-gray-50 flex items-center justify-center cursor-pointer border border-gray-200"><BarChart size={13} className="text-gray-400" /></div>
              <div className="w-[26px] h-[26px] rounded bg-gray-50 flex items-center justify-center cursor-pointer border border-gray-200"><AlignLeft size={13} className="text-gray-400" /></div>
              <div className="w-[26px] h-[26px] rounded bg-gray-50 flex items-center justify-center cursor-pointer border border-gray-200"><MoreVertical size={13} className="text-gray-400" /></div>
            </div>
          </div>
        </>
      ) : (
        <div className="bg-white border-b border-gray-200 px-4 py-2 flex items-center gap-3">
          <span className="font-semibold text-gray-800 text-sm">Sales Revenue Forecast</span>
          <Star size={14} className="text-gray-400 cursor-pointer hover:text-yellow-400" />
          <RefreshCw size={14} className="text-gray-400 cursor-pointer" />
          <button className="flex items-center gap-1 text-gray-600 text-xs border border-gray-300 rounded px-2 py-1 hover:bg-gray-50">
            <Save size={12} /> Save
          </button>
          <span className="text-gray-300">|</span>
          <Undo2 size={14} className="text-gray-400 cursor-pointer" />

          {/* Spacer */}
          <div className="flex-1" />

          {/* View Mode button */}
          <button
            onClick={() => setViewMode(true)}
            className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded transition-colors bg-blue-500 text-white hover:bg-blue-600"
          >
            View Mode
          </button>

          <Settings size={16} className="text-gray-400 cursor-pointer hover:text-gray-600" />
        </div>
      )}

      {/* Tab bar */}
      {!viewMode && (
        <div className="bg-white border-b border-gray-200 px-4 flex items-center gap-1">
        <button className="text-xs px-3 py-2 text-gray-500 hover:bg-gray-50 border-b-2 border-transparent">
          Sort
        </button>
        <button className="text-xs px-3 py-2 text-gray-500 hover:bg-gray-50 border-b-2 border-transparent">
          Underlying Data
        </button>
        <div className="flex items-center gap-0.5 border-b-2 border-blue-500 py-2 px-1">
          <BarChart2 size={14} className="text-blue-500" />
        </div>
        <button className="text-xs px-2 py-2 text-gray-400 hover:bg-gray-50">
          <Table2 size={14} />
        </button>
        <button className="text-xs px-2 py-2 text-gray-400 hover:bg-gray-50">
          <BarChart size={14} />
        </button>
        <button className="text-xs px-2 py-2 text-gray-400 hover:bg-gray-50">
          <AlignLeft size={14} />
        </button>
        <button className="text-xs px-2 py-2 text-gray-400 hover:bg-gray-50">
          <List size={14} />
        </button>
        <button className="text-xs px-2 py-2 text-gray-400 hover:bg-gray-50">
          <MoreHorizontal size={14} />
        </button>
        {/* Analysis dropdown */}
        <div className="relative">
          <button
            onClick={() => setAnalysisOpen(!analysisOpen)}
            className={`text-xs px-3 py-2 border-b-2 flex items-center gap-1 ${
              analysisOpen
                ? "text-blue-600 border-blue-500 bg-blue-50"
                : "text-gray-500 border-transparent hover:bg-gray-50"
            }`}
          >
            Analysis
          </button>

          {analysisOpen && (
            <div className="absolute left-0 top-full mt-0.5 bg-white border border-gray-200 rounded shadow-lg z-30 min-w-[160px]">
              {[
                { label: "Forecast", action: () => { 
                    setForecastOpen(true); 
                    setAnalysisOpen(false); 
                  } 
                },
                { label: "Trend Line", action: () => setAnalysisOpen(false) },
                { label: "Anomaly / Outlier", action: () => setAnalysisOpen(false) },
                { label: "Cluster Analysis", action: () => setAnalysisOpen(false) },
              ].map((item) => (
                <button
                  key={item.label}
                  onClick={item.action}
                  className="w-full text-left text-xs px-4 py-2 text-gray-700 hover:bg-gray-50"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>

      {/* Forecast dialog */}
        {forecastOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20">
            <div className="bg-white rounded-lg shadow-xl w-[1280px] max-w-full mx-4 max-h-[90vh] flex flex-col">
              {/* Dialog header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 shrink-0">
                <div>
                  <h2 className="font-semibold text-gray-800 text-sm">Forecast</h2>
                  <p className="text-xs text-gray-500 mt-0.5">Add/Edit Forecast analysis in the chart</p>
                </div>
                <div className="flex items-center gap-2">
                  <button className="text-gray-400 hover:text-gray-600">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>
                  </button>
                  <button onClick={() => setForecastOpen(false)} className="text-gray-400 hover:text-gray-600">
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* Table */}
              <div className="px-6 pt-4 overflow-y-auto flex-1">
                {/* Column headers */}
                <div className="grid grid-cols-[1.2fr_90px_1.5fr_110px_120px_100px_120px_80px_56px] gap-2 text-xs text-gray-500 font-medium pb-2 border-b border-gray-100 items-center">
                  <span>Y Axis</span>
                  <span>Enable What-If</span>
                  <span>Influencing Factors</span>
                  <span>Model</span>
                  <span>Forecast Length</span>
                  <span>Ignore Last</span>
                  <span>Confidence Pct</span>
                  <span className="text-center">Options</span>
                  <span className="text-right">Action</span>
                </div>

                {/* Empty state */}
                {forecastModels.length === 0 ? (
                  <div className="py-10 text-center border-b border-gray-100">
                    <p className="text-sm text-gray-500 mb-4">No forecast series added yet.</p>
                    <button
                      onClick={() => {
                        if (availableTargetsForNewModel.length > 0) {
                          const newM = buildDefaultModel(availableTargetsForNewModel[0]);
                          setForecastModels([newM]);
                        }
                      }}
                      className="bg-white border border-gray-300 text-blue-600 hover:bg-blue-50 font-medium px-4 py-2 rounded text-sm transition-colors"
                    >
                      + Add Forecast Series
                    </button>
                  </div>
                ) : (
                  <>
                    {/* One row per model */}
                    {forecastModels.map((m) => {
                      const hasWhatIfError = m.whatIfEnabled && m.independentCols.length === 0;
                      return (
                        <div key={m.id} className="grid grid-cols-[1.2fr_90px_1.5fr_110px_120px_100px_120px_80px_56px] gap-2 items-start py-3 border-b border-gray-100 relative">
                          {/* Y Axis */}
                          <div className="flex flex-col gap-1">
                            <div className="text-xs font-medium text-gray-700 truncate">{m.target}</div>
                            <div className="text-xs text-gray-400">Aggregate Formula</div>
                            {m.independentCols.filter(col => m.subSeriesToggles[col.name]).length > 0 && (
                              <button
                                onClick={() => updateModel(m.id, { viewSeriesOpen: !m.viewSeriesOpen })}
                                className="text-[11px] text-blue-600 font-medium hover:underline flex items-center gap-0.5 whitespace-nowrap mt-0.5"
                              >
                                {m.viewSeriesOpen ? "Hide series" : "View series"}
                                <span className="text-[10px]">{m.viewSeriesOpen ? "↑" : "↓"}</span>
                              </button>
                            )}
                          </div>

                          {/* Enable What-If toggle */}
                          <div>
                            <label className="flex items-center gap-2 cursor-pointer pt-1">
                              <div
                                onClick={() => updateModel(m.id, { whatIfEnabled: !m.whatIfEnabled })}
                                className={`relative w-7 h-4 rounded-full transition-colors ${m.whatIfEnabled ? "bg-blue-500" : "bg-gray-300"}`}
                              >
                                <div className={`absolute top-0.5 w-3 h-3 bg-white rounded-full shadow transition-transform ${m.whatIfEnabled ? "translate-x-3.5" : "translate-x-0.5"}`} />
                              </div>
                            </label>
                            {hasWhatIfError && (
                              <p className="text-[10px] text-red-500 mt-0.5">Add exo factors</p>
                            )}
                          </div>

                          {/* Influencing Factors */}
                          <div className="relative">
                            <button
                              onClick={() => updateModel(m.id, { ifPanelOpen: !m.ifPanelOpen })}
                              className={`text-xs border rounded px-2 py-1 w-full bg-white flex items-center justify-between gap-1 ${hasWhatIfError ? "border-red-400 ring-1 ring-red-300" : "border-gray-300"}`}
                            >
                              <span className="text-gray-700">{getIfSummary(m)}</span>
                              <ChevronDown size={10} className="text-gray-400" />
                            </button>
                            {hasWhatIfError && (
                              <p className="text-red-500 text-[10px] mt-0.5">Required — add exogenous factors</p>
                            )}

                            {m.ifPanelOpen && (
                              <div className="absolute left-0 top-full mt-1 z-50 bg-white border border-gray-200 rounded-lg shadow-xl w-[340px] p-4 flex flex-col gap-4">
                                <div className="text-[11px] text-gray-400 font-medium">
                                  Total selected: <span className="text-gray-700 font-semibold">{m.independentCols.length} Exogenous + {m.dependentCols.length} Endogenous</span>
                                </div>

                                {/* What-If Factors (Exo) */}
                                <div>
                                  <div className="flex items-center justify-between mb-2">
                                    <span className="text-xs font-semibold text-gray-700">What-If Factors (Exogenous)</span>
                                    <button
                                      onClick={() => updateModel(m.id, { addColMode: m.addColMode === "indep" ? null : "indep", selectedToAdd: null })}
                                      className="text-xs text-blue-500 hover:text-blue-600"
                                    >
                                      + Add columns
                                    </button>
                                  </div>
                                  <div className={`border rounded p-2 min-h-[50px] flex flex-wrap gap-2 items-start bg-gray-50 ${hasWhatIfError ? "border-red-300" : "border-gray-200"}`}>
                                    {m.independentCols.map((c, ci) => (
                                      <div key={ci} className="flex items-center gap-1 bg-white border border-yellow-200 rounded px-2 py-1 text-xs text-gray-700 shadow-sm">
                                        <span className="text-[10px] bg-yellow-100 text-yellow-700 px-1 rounded mr-0.5">exo</span>
                                        {c.name} ({c.agg})
                                        <button onClick={() => updateModel(m.id, { independentCols: m.independentCols.filter((_, idx) => idx !== ci) })} className="text-gray-400 hover:text-gray-600 ml-1"><X size={10}/></button>
                                      </div>
                                    ))}
                                    {m.independentCols.length === 0 && (
                                      <span className="text-[11px] text-gray-400 italic">No exogenous factors yet{m.whatIfEnabled ? " — required" : ""}</span>
                                    )}
                                  </div>
                                </div>

                                {/* Modeling Factors (Endo) */}
                                <div>
                                  <div className="flex items-center justify-between mb-2">
                                    <span className="text-xs font-semibold text-gray-700">Modeling Factors (Endogenous)</span>
                                    <button
                                      onClick={() => updateModel(m.id, { addColMode: m.addColMode === "dep" ? null : "dep", selectedToAdd: null })}
                                      className="text-xs text-blue-500 hover:text-blue-600"
                                    >
                                      + Add columns
                                    </button>
                                  </div>
                                  <div className="border border-gray-200 rounded p-2 min-h-[50px] flex flex-wrap gap-2 items-start bg-gray-50">
                                    {m.dependentCols.map((c, ci) => (
                                      <div key={ci} className="flex items-center gap-1 bg-white border border-blue-100 rounded px-2 py-1 text-xs text-gray-700 shadow-sm">
                                        <span className="text-[10px] bg-blue-50 text-blue-600 px-1 rounded mr-0.5">endo</span>
                                        {c.name} ({c.agg})
                                        <button onClick={() => updateModel(m.id, { dependentCols: m.dependentCols.filter((_, idx) => idx !== ci) })} className="text-gray-400 hover:text-gray-600 ml-1"><X size={10}/></button>
                                      </div>
                                    ))}
                                    {m.dependentCols.length === 0 && (
                                      <span className="text-[11px] text-gray-400 italic">No endogenous factors yet</span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Add Column picker */}
                            {m.addColMode && (
                              <div className="absolute left-[350px] top-0 z-[60] bg-white border border-gray-200 rounded-lg shadow-xl w-[200px] flex">
                                <div className="flex-1 flex flex-col">
                                  <div className="p-2 border-b border-gray-100">
                                    <div className="flex items-center gap-1.5 border border-gray-200 rounded px-2 py-1 bg-white">
                                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
                                      <input
                                        value={m.addColSearch}
                                        onChange={(e) => updateModel(m.id, { addColSearch: e.target.value })}
                                        placeholder="Search Columns"
                                        className="text-xs bg-transparent outline-none w-full text-gray-700 placeholder-gray-400"
                                      />
                                    </div>
                                  </div>
                                  <div className="p-2 flex flex-col gap-1 text-xs">
                                    <div className="text-gray-500 font-medium px-2 py-1">Retail</div>
                                    {availableColumns.filter(c => c.toLowerCase().includes(m.addColSearch.toLowerCase())).map(col => (
                                      <button
                                        key={col}
                                        onClick={() => updateModel(m.id, { selectedToAdd: m.selectedToAdd === col ? null : col })}
                                        className={`text-left px-2 py-1.5 rounded flex justify-between items-center ${m.selectedToAdd === col ? "bg-blue-100 text-blue-700" : "text-gray-700 hover:bg-gray-50"}`}
                                      >
                                        <span><span className="text-gray-400 mr-1">#</span> {col}</span>
                                        <ChevronRight size={11} className="text-gray-400" />
                                      </button>
                                    ))}
                                  </div>
                                </div>
                                {m.selectedToAdd && (
                                  <div className="w-[120px] border-l border-gray-100 p-2 flex flex-col gap-1 text-xs bg-white rounded-r-lg">
                                    {aggregations.map(agg => (
                                      <button
                                        key={agg}
                                        onClick={() => {
                                          const newFactor = { name: m.selectedToAdd!, agg };
                                          if (m.addColMode === "dep") {
                                            updateModel(m.id, { dependentCols: [...m.dependentCols, newFactor], selectedToAdd: null, addColMode: null });
                                          } else {
                                            updateModel(m.id, { independentCols: [...m.independentCols, newFactor], selectedToAdd: null, addColMode: null });
                                          }
                                        }}
                                        className="text-left px-2 py-1.5 text-gray-700 hover:bg-gray-50 rounded"
                                      >
                                        {agg}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Model */}
                          <div>
                            <select
                              value={m.forecastModel}
                              onChange={(e) => updateModel(m.id, { forecastModel: e.target.value })}
                              className="text-xs border border-gray-300 rounded px-2 py-1 w-full bg-white"
                            >
                              <option>Auto</option>
                              <option>Linear</option>
                              <option>Exponential</option>
                              <option>ARIMA</option>
                              <option>ARIMAX</option>
                              <option>VAR</option>
                              <option>VARX</option>
                            </select>
                          </div>

                          {/* Forecast Length */}
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              value={m.forecastLength}
                              onChange={(e) => updateModel(m.id, { forecastLength: Number(e.target.value) })}
                              className="text-xs border border-gray-300 rounded px-2 py-1 w-12"
                            />
                            <span className="text-xs text-gray-500">month(s)</span>
                          </div>

                          {/* Ignore Last */}
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              value={m.ignoreLast}
                              onChange={(e) => updateModel(m.id, { ignoreLast: Number(e.target.value) })}
                              className="text-xs border border-gray-300 rounded px-2 py-1 w-12"
                            />
                            <span className="text-xs text-gray-500">month(s)</span>
                          </div>

                          {/* Confidence */}
                          <div>
                            <select
                              value={m.confidence}
                              onChange={(e) => updateModel(m.id, { confidence: e.target.value })}
                              className="text-xs border border-gray-300 rounded px-2 py-1 w-full bg-white"
                            >
                              <option>None</option>
                              <option>90%</option>
                              <option>95%</option>
                              <option>99%</option>
                            </select>
                          </div>

                          {/* More Options */}
                          <div className="flex justify-center pt-1">
                            <button
                              onClick={() => setMoreOptionsOpen(moreOptionsOpen === m.id ? null : m.id)}
                              className="text-gray-400 hover:text-gray-600 border border-gray-300 rounded px-1 py-0.5"
                            >
                              <MoreHorizontal size={16} />
                            </button>
                          </div>

                          {/* Actions */}
                          <div className="flex items-center justify-end gap-2 pt-1">
                            <button className="text-gray-400 hover:text-blue-500"><Info size={15} /></button>
                            <button
                              onClick={() => setForecastModels(prev => prev.filter(fm => fm.id !== m.id))}
                              className="text-gray-400 hover:text-red-500"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {/* Add Forecast Series row */}
                    <div className="relative py-2 mt-1">
                      {availableTargetsForNewModel.length > 0 ? (
                        <div className="relative inline-block">
                          <button
                            onClick={() => setAddSeriesPickerOpen(!addSeriesPickerOpen)}
                            className="flex items-center gap-1 text-xs text-blue-500 hover:text-blue-600"
                          >
                            <span className="text-lg leading-none">+</span> Add Forecast Series
                            <ChevronDown size={11} />
                          </button>
                          {addSeriesPickerOpen && (
                            <div className="absolute left-0 top-full mt-1 z-50 bg-white border border-gray-200 rounded-lg shadow-lg w-[220px]">
                              <div className="px-3 py-2 text-[11px] text-gray-400 border-b border-gray-100 font-semibold">Choose Y-Axis target</div>
                              {availableTargetsForNewModel.map(t => (
                                <button
                                  key={t}
                                  onClick={() => {
                                    const newM = buildDefaultModel(t);
                                    setForecastModels(prev => [...prev, newM]);
                                    setAddSeriesPickerOpen(false);
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs text-gray-700 hover:bg-blue-50 hover:text-blue-600 flex items-center gap-2"
                                >
                                  <ChevronRight size={11} className="text-gray-400" />{t}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 text-xs text-gray-400 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                          <AlertTriangle size={13} className="text-amber-400 shrink-0" />
                          All Y-axis targets already have a forecast model. Add more Y-axis metrics to the chart to enable additional forecast series.
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Checkboxes */}
              <div className="px-6 py-3 grid grid-cols-3 gap-2 border-t border-gray-100 shrink-0">
                {[
                  { label: "Show Forecast Legend", val: showLegend, set: setShowLegend },
                  { label: "Show Forecast Info", val: showInfo, set: setShowInfo },
                  { label: "Show Ignored Values", val: showIgnored, set: setShowIgnored },
                  { label: "Display Negative Forecasts as 0", val: displayNegative, set: setDisplayNegative, info: true },
                ].map((cb) => (
                  <label key={cb.label} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cb.val}
                      onChange={(e) => cb.set(e.target.checked)}
                      className="rounded border-gray-300 text-blue-500"
                    />
                    <span className="text-xs text-gray-600">{cb.label}</span>
                    {cb.info && (
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>
                    )}
                  </label>
                ))}
              </div>

              {/* Footer */}
              <div className="flex justify-end gap-2 px-6 py-4 border-t border-gray-100 shrink-0">
                <button
                  onClick={() => setForecastOpen(false)}
                  className="text-xs px-4 py-1.5 border border-gray-300 rounded text-gray-600 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    const invalid = forecastModels.find(m => m.whatIfEnabled && m.independentCols.length === 0);
                    if (!invalid && forecastModels.length > 0) {
                      setForecastModels(prev => prev.map(m => ({ ...m, applied: true })));
                      setForecastOpen(false);
                      const whatIfModel = forecastModels.find(m => m.whatIfEnabled);
                      if (whatIfModel) {
                        setWhatIfMode(true);
                        setWhatIfModelId(whatIfModel.id);
                      }
                    }
                  }}
                  disabled={forecastModels.some(m => m.whatIfEnabled && m.independentCols.length === 0) || forecastModels.length === 0}
                  className="text-xs px-4 py-1.5 bg-blue-500 text-white rounded hover:bg-blue-600 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        )}
              {/* Dialog header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
                <div>
                  <h2 className="font-semibold text-gray-800 text-sm">Forecast</h2>
                  <p className="text-xs text-gray-500 mt-0.5">Add/Edit Forecast analysis in the chart</p>
                </div>
                <div className="flex items-center gap-2">
                  <button className="text-gray-400 hover:text-gray-600">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>
                  </button>
                  <button onClick={() => setForecastOpen(false)} className="text-gray-400 hover:text-gray-600">
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* Table header */}
              <div className="px-6 pt-4">
                {/* Column headers — 9 cols (View Series moved under Y-Axis) */}
                <div className="grid grid-cols-[1fr_100px_1.5fr_100px_100px_100px_120px_80px_60px] gap-2 text-xs text-gray-500 font-medium pb-2 border-b border-gray-100 items-center">
                  <span>Y Axis</span>
                  <span>Enable What-If</span>
                  <span className="flex items-center gap-0.5">
                    Influencing Factors
                    {whatIfFactor !== "None" && <span className="text-red-500 ml-0.5">*</span>}
                  </span>
                  <span>Model</span>
                  <span>Forecast Length</span>
                  <span>Ignore Last</span>
                  <span>Confidence Pct</span>
                  <span className="text-center">Options</span>
                  <span className="text-right">Action</span>
                </div>

                {/* Empty State */}
                {!hasForecastSetup ? (
                  <div className="py-10 text-center border-b border-gray-100">
                    <p className="text-sm text-gray-500 mb-4">No forecast series added yet.</p>
                    <button 
                      onClick={() => setHasForecastSetup(true)}
                      className="bg-white border border-gray-300 text-blue-600 hover:bg-blue-50 font-medium px-4 py-2 rounded text-sm transition-colors"
                    >
                      + Add Forecast Series
                    </button>
                  </div>
                ) : (
                  <>
                {/* Data row */}
                <div className="grid grid-cols-[1fr_100px_1.5fr_100px_100px_100px_120px_80px_60px] gap-2 items-start py-3 border-b border-gray-100 relative">
                  {/* Y Axis — with View Series link below */}
                  <div className="flex flex-col gap-1.5">
                    <div>
                      <div className="text-xs text-gray-700">Final Deal ...</div>
                      <div className="text-xs text-gray-400">Aggregate Formula</div>
                    </div>
                    {/* View Series — now under Y-Axis */}
                    <div className="relative">
                      {independentCols.filter(col => subSeriesToggles[col.name]).length > 0 ? (
                        <button
                          onClick={() => setViewSeriesOpen(!viewSeriesOpen)}
                          className="text-[11px] text-blue-600 font-medium hover:underline flex items-center gap-0.5 whitespace-nowrap mt-1"
                        >
                          {viewSeriesOpen ? "Hide series" : "View series"} 
                          <span className="text-[10px]">{viewSeriesOpen ? "↑" : "↓"}</span>
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {/* Enable What-If toggle */}
                  <div>
                    <label className="flex items-center gap-2 cursor-pointer pt-1">
                      <div
                        onClick={() => setWhatIfFactor(whatIfFactor === "None" ? "On" : "None")}
                        className={`relative w-7 h-4 rounded-full transition-colors ${whatIfFactor !== "None" ? "bg-blue-500" : "bg-gray-300"}`}
                      >
                        <div className={`absolute top-0.5 w-3 h-3 bg-white rounded-full shadow transition-transform ${whatIfFactor !== "None" ? "translate-x-3.5" : "translate-x-0.5"}`} />
                      </div>
                    </label>
                    {whatIfFactor !== "None" && independentCols.length === 0 && (
                      <p className="text-[10px] text-red-500 mt-0.5">Add exo factors</p>
                    )}
                  </div>

                  {/* Influencing Factors — custom panel */}
                  <div className="relative">
                    <button
                      onClick={() => setIfPanelOpen(!ifPanelOpen)}
                      className={`text-xs border rounded px-2 py-1 w-full bg-white flex items-center justify-between gap-1 ${
                        whatIfFactor !== "None" && independentCols.length === 0
                          ? "border-red-400 ring-1 ring-red-300"
                          : "border-gray-300"
                      }`}
                    >
                      <span className="text-gray-700">{ifSummary}</span>
                      <ChevronDown size={10} className="text-gray-400" />
                    </button>
                    {whatIfFactor !== "None" && independentCols.length === 0 && (
                      <p className="text-red-500 text-xs mt-0.5">Required — add exogenous factors</p>
                    )}

                    {ifPanelOpen && (
                      <div className="absolute left-0 top-full mt-1 z-50 bg-white border border-gray-200 rounded-lg shadow-xl w-[340px] p-4 flex flex-col gap-4">
                        <div className="text-[11px] text-gray-400 font-medium">
                          Total selected: <span className="text-gray-700 font-semibold">{independentCols.length} Exogenous + {dependentCols.length} Endogenous</span>
                        </div>

                        {/* What-If Factors (Exogenous) — TOP */}
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                              What-If Factors (Exogenous)
                              <span className="text-gray-400 border border-gray-200 rounded-full w-[14px] h-[14px] flex items-center justify-center text-[9px] cursor-help" title="External drivers that influence the forecast but are not the target itself.">?</span>
                            </span>
                            <button 
                              onClick={() => setAddColMode(addColMode === "indep" ? null : "indep")}
                              className="text-xs text-blue-500 hover:text-blue-600"
                            >
                              + Add columns
                            </button>
                          </div>
                          <div className={`border rounded p-2 min-h-[50px] flex flex-wrap gap-2 items-start bg-gray-50 ${
                            whatIfFactor !== "None" && independentCols.length === 0
                              ? "border-red-300 ring-1 ring-red-300"
                              : "border-gray-200"
                          }`}>
                            {independentCols.map((c, i) => (
                              <div key={i} className="flex items-center gap-1 bg-white border border-yellow-200 rounded px-2 py-1 text-xs text-gray-700 shadow-sm">
                                <span className="text-[10px] bg-yellow-100 text-yellow-700 px-1 rounded mr-0.5">exo</span>
                                {c.name} ({c.agg})
                                <button 
                                  onClick={() => setIndependentCols(independentCols.filter((_, idx) => idx !== i))}
                                  className="text-gray-400 hover:text-gray-600 ml-1"
                                ><X size={10}/></button>
                              </div>
                            ))}
                            {independentCols.length === 0 && (
                              <span className="text-[11px] text-gray-400 italic">No exogenous factors yet{whatIfFactor !== "None" ? " — required" : ""}</span>
                            )}
                          </div>
                          <div className="text-right text-[10px] text-gray-400 mt-1">
                            {independentCols.length} of {totalPossible} Selected
                          </div>
                        </div>

                        {/* Modeling Factors (Endogenous) — BOTTOM */}
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                              Modeling Factors (Endogenous)
                              <span className="text-gray-400 border border-gray-200 rounded-full w-[14px] h-[14px] flex items-center justify-center text-[9px] cursor-help" title="Internal target-related columns used to build the forecast model.">?</span>
                            </span>
                            <button 
                              onClick={() => setAddColMode(addColMode === "dep" ? null : "dep")}
                              className="text-xs text-blue-500 hover:text-blue-600"
                            >
                              + Add columns
                            </button>
                          </div>
                          <div className="border border-gray-200 rounded p-2 min-h-[50px] flex flex-wrap gap-2 items-start bg-gray-50">
                            {dependentCols.map((c, i) => (
                              <div key={i} className="flex items-center gap-1 bg-white border border-blue-100 rounded px-2 py-1 text-xs text-gray-700 shadow-sm">
                                <span className="text-[10px] bg-blue-50 text-blue-600 px-1 rounded mr-0.5">endo</span>
                                {c.name} ({c.agg})
                                <button 
                                  onClick={() => setDependentCols(dependentCols.filter((_, idx) => idx !== i))}
                                  className="text-gray-400 hover:text-gray-600 ml-1"
                                ><X size={10}/></button>
                              </div>
                            ))}
                            {dependentCols.length === 0 && (
                              <span className="text-[11px] text-gray-400 italic">No endogenous factors yet</span>
                            )}
                          </div>
                          <div className="text-right text-[10px] text-gray-400 mt-1">
                            {dependentCols.length} of {totalPossible} Selected
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Add Columns Popover */}
                    {addColMode && (
                      <div className="absolute left-[350px] top-0 z-[60] bg-white border border-gray-200 rounded-lg shadow-xl w-[200px] flex">
                        <div className="flex-1 flex flex-col">
                          <div className="p-2 border-b border-gray-100">
                            <div className="flex items-center gap-1.5 border border-gray-200 rounded px-2 py-1 bg-white">
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
                              <input
                                value={addColSearch}
                                onChange={(e) => setAddColSearch(e.target.value)}
                                placeholder="Search Columns"
                                className="text-xs bg-transparent outline-none w-full text-gray-700 placeholder-gray-400"
                              />
                            </div>
                          </div>
                          <div className="p-2 flex flex-col gap-1 text-xs">
                            <div className="text-gray-500 font-medium px-2 py-1">Retail</div>
                            {availableColumns.filter(c => c.toLowerCase().includes(addColSearch.toLowerCase())).map(col => (
                              <button 
                                key={col}
                                onClick={() => setSelectedToAdd(selectedToAdd === col ? null : col)}
                                className={`text-left px-2 py-1.5 rounded flex justify-between items-center ${selectedToAdd === col ? "bg-blue-100 text-blue-700" : "text-gray-700 hover:bg-gray-50"}`}
                              >
                                <span><span className="text-gray-400 mr-1">#</span> {col}</span>
                                <span className="text-gray-400">&gt;</span>
                              </button>
                            ))}
                          </div>
                        </div>
                        {selectedToAdd && (
                          <div className="w-[120px] border-l border-gray-100 p-2 flex flex-col gap-1 text-xs bg-white rounded-r-lg shadow-xl -ml-1">
                            {aggregations.map(agg => (
                              <button
                                key={agg}
                                onClick={() => {
                                  const newFactor = { name: selectedToAdd, agg };
                                  if (addColMode === "dep") {
                                    if (dependentCols.length < totalPossible) setDependentCols([...dependentCols, newFactor]);
                                  } else {
                                    if (independentCols.length < totalPossible) setIndependentCols([...independentCols, newFactor]);
                                  }
                                  setSelectedToAdd(null);
                                  setAddColMode(null);
                                }}
                                className="text-left px-2 py-1.5 text-gray-700 hover:bg-gray-50 rounded"
                              >
                                {agg}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Model */}
                  <div>
                    <select
                      value={forecastModel}
                      onChange={(e) => setForecastModel(e.target.value)}
                      className="text-xs border border-gray-300 rounded px-2 py-1 w-full bg-white"
                    >
                      <option>Auto</option>
                      <option>Linear</option>
                      <option>Exponential</option>
                      <option>ARIMA</option>
                      <option>ARIMAX</option>
                      <option>VAR</option>
                      <option>VARX</option>
                    </select>
                  </div>

                  {/* Forecast Length */}
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      value={forecastLength}
                      onChange={(e) => setForecastLength(Number(e.target.value))}
                      className="text-xs border border-gray-300 rounded px-2 py-1 w-12"
                    />
                    <span className="text-xs text-gray-500">month(s)</span>
                  </div>

                  {/* Ignore Last */}
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      value={ignoreLast}
                      onChange={(e) => setIgnoreLast(Number(e.target.value))}
                      className="text-xs border border-gray-300 rounded px-2 py-1 w-12"
                    />
                    <span className="text-xs text-gray-500">month(s)</span>
                  </div>

                  {/* Confidence */}
                  <div>
                    <select
                      value={confidence}
                      onChange={(e) => setConfidence(e.target.value)}
                      className="text-xs border border-gray-300 rounded px-2 py-1 w-full bg-white"
                    >
                      <option>None</option>
                      <option>90%</option>
                      <option>95%</option>
                      <option>99%</option>
                    </select>
                  </div>

                  {/* More Options (View Series removed from here) */}
                  <div className="flex justify-center pt-1">
                    <button 
                      onClick={() => setMoreOptionsOpen(true)}
                      className="text-gray-400 hover:text-gray-600 border border-gray-300 rounded px-1 py-0.5"
                    >
                      <MoreHorizontal size={16} />
                    </button>
                  </div>

                  {/* Actions (Info / Remove) */}
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button className="text-gray-400 hover:text-blue-500"><Info size={15} /></button>
                    <button onClick={() => setHasForecastSetup(false)} className="text-gray-400 hover:text-red-500"><Trash2 size={15} /></button>
                  </div>
                </div>

                {/* More Options Modal — redesigned with Show Forecast per factor */}
                {moreOptionsOpen && (
                  <div className="fixed inset-0 z-[60] flex items-center justify-center">
                    <div className="absolute inset-0 bg-transparent" onClick={() => setMoreOptionsOpen(false)} />
                    <div className="bg-white rounded-lg shadow-2xl border border-gray-200 w-[540px] relative z-10">
                      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
                        <h3 className="font-semibold text-gray-900 text-[15px]">Legend & Styling Options</h3>
                        <button onClick={() => setMoreOptionsOpen(false)} className="text-gray-400 hover:text-gray-600">
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M18 6 6 18M6 6l12 12"/></svg>
                        </button>
                      </div>
                      
                      <div className="px-5 py-4 max-h-[65vh] overflow-y-auto space-y-5">
                        {/* Main Target Series — always visible first */}
                        <div>
                          <p className="text-[11px] font-semibold text-gray-500 mb-3 uppercase tracking-wider">{dependentCols[0]?.name || "Final Deal"} — Target</p>
                          <div className="grid grid-cols-[120px_1fr] items-center gap-3 mb-3">
                            <span className="text-xs text-gray-600">Legend Name</span>
                            <input 
                              type="text" 
                              value={legendNames["main"] || ""}
                              onChange={e => setLegendNames(prev => ({ ...prev, main: e.target.value }))}
                              className="text-xs border border-blue-400 rounded px-2.5 py-1.5 w-full bg-blue-50/30 outline-none focus:border-blue-500"
                            />
                          </div>
                          <div className="grid grid-cols-[120px_1fr_32px] items-center gap-3">
                            <span className="text-xs text-gray-600">Forecast Style</span>
                            <select 
                              value={forecastStyles["main"] || "dashed"}
                              onChange={e => setForecastStyles(prev => ({ ...prev, main: e.target.value }))}
                              className="text-xs border border-gray-300 rounded px-2.5 py-1.5 w-full bg-white appearance-none"
                            >
                              <option value="dashed">- - - - dashed</option>
                              <option value="solid">━━━━ solid</option>
                              <option value="dotted">· · · · dotted</option>
                            </select>
                            <div className="w-7 h-7 bg-[#1e40af] border border-gray-300 rounded-sm cursor-pointer" title="Color" />
                          </div>
                        </div>

                        {/* All Added Factors — with Show Forecast toggle */}
                        {independentCols.length > 0 && (
                          <div className="border-t border-gray-100 pt-4">
                            <p className="text-[11px] font-semibold text-gray-500 mb-3 uppercase tracking-wider">Factors</p>
                            <div className="flex flex-col gap-4">
                              {independentCols.map((col, idx) => {
                                const showForecast = !!subSeriesToggles[col.name];
                                return (
                                  <div key={idx} className="border border-gray-100 rounded-lg p-3 bg-gray-50/40">
                                    <div className="flex items-center justify-between mb-3">
                                      <div className="flex items-center gap-2">
                                        <span className="text-[10px] bg-yellow-100 text-yellow-700 px-1.5 py-0.5 rounded font-medium">exo</span>
                                        <span className="text-xs font-semibold text-gray-800">{col.name}</span>
                                      </div>
                                      {/* Show Forecast toggle */}
                                      <label className="flex items-center gap-2 cursor-pointer">
                                        <span className="text-[11px] text-gray-500">Show Forecast</span>
                                        <div
                                          onClick={() => setSubSeriesToggles(prev => ({ ...prev, [col.name]: !prev[col.name] }))}
                                          className={`relative w-8 h-4.5 rounded-full transition-colors ${showForecast ? "bg-blue-500" : "bg-gray-300"}`}
                                          style={{ width: 32, height: 18 }}
                                        >
                                          <div className={`absolute top-[2px] w-3.5 h-3.5 bg-white rounded-full shadow transition-transform ${showForecast ? "translate-x-[14px]" : "translate-x-[2px]"}`} />
                                        </div>
                                      </label>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex justify-center gap-4 px-5 py-4 border-t border-gray-100">
                        <button onClick={() => setMoreOptionsOpen(false)} className="px-6 py-1.5 border border-gray-300 rounded bg-white hover:bg-gray-50 text-gray-800 text-sm font-medium w-28">Cancel</button>
                        <button onClick={() => setMoreOptionsOpen(false)} className="px-6 py-1.5 border border-transparent rounded bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium w-28">OK</button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Sub-series Rows — only shown for factors with Show Forecast ON and View Series expanded */}
                {viewSeriesOpen && independentCols.filter(col => subSeriesToggles[col.name]).map((col, idx) => (
                  <div key={`sub-${idx}`} className="grid grid-cols-[1fr_100px_1.5fr_100px_100px_100px_120px_80px_60px] gap-2 items-start py-3 border-b border-gray-100 bg-blue-50/30 pl-4 relative">
                    {/* Visual indent line */}
                    <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-400 opacity-20" />
                    
                    {/* Y Axis */}
                    <div className="flex flex-col gap-1.5 pt-1">
                      <div className="text-xs text-gray-700 font-medium truncate pr-2">↳ {col.name}</div>
                      <div className="text-[10px] text-gray-400">Sub-series</div>
                    </div>

                    {/* Legend Name */}
                    <div>
                      <input 
                        type="text" 
                        placeholder="Legend Name"
                        value={legendNames[col.name] ?? `${col.name}, Forecast`}
                        onChange={e => setLegendNames(prev => ({ ...prev, [col.name]: e.target.value }))}
                        className="text-[10px] border border-gray-300 rounded px-2 py-1 bg-white outline-none focus:border-blue-500 w-full"
                      />
                    </div>

                    {/* Forecast Style & Color */}
                    <div className="flex items-center gap-1.5">
                      <select 
                        value={forecastStyles[col.name] || "dashed"}
                        onChange={e => setForecastStyles(prev => ({ ...prev, [col.name]: e.target.value }))}
                        className="text-[10px] border border-gray-300 rounded px-1.5 py-1 bg-white appearance-none flex-1 truncate"
                      >
                        <option value="dashed">- - dashed</option>
                        <option value="solid">━━ solid</option>
                        <option value="dotted">· · dotted</option>
                      </select>
                      <div className="w-5 h-5 bg-[#475569] border border-gray-200 rounded-sm cursor-pointer shrink-0" title="Color" />
                    </div>

                    {/* Model */}
                    <div>
                      <select
                        value={subSeriesModels[col.name] || "Auto"}
                        onChange={(e) => setSubSeriesModels(prev => ({ ...prev, [col.name]: e.target.value }))}
                        className="text-xs border border-gray-300 rounded px-2 py-1 w-full bg-white shadow-sm"
                      >
                        <option>Auto</option>
                        <option>ARIMA</option>
                        <option>ETS</option>
                        <option>STL</option>
                        <option>Regression</option>
                      </select>
                    </div>

                    {/* Locked fields inheriting from main row */}
                    <div className="flex items-center gap-1 opacity-60">
                      <input type="number" value={forecastLength} disabled className="text-xs border border-gray-200 bg-gray-50 rounded px-2 py-1 w-12 cursor-not-allowed text-gray-500" />
                      <span className="text-xs text-gray-400">mo</span>
                    </div>

                    <div className="flex items-center gap-1 opacity-60">
                      <input type="number" value={ignoreLast} disabled className="text-xs border border-gray-200 bg-gray-50 rounded px-2 py-1 w-12 cursor-not-allowed text-gray-500" />
                      <span className="text-xs text-gray-400">mo</span>
                    </div>

                    <div className="opacity-60">
                      <select value={confidence} disabled className="text-xs border border-gray-200 bg-gray-50 rounded px-2 py-1 w-full cursor-not-allowed text-gray-500">
                        <option>{confidence}</option>
                      </select>
                    </div>

                    {/* Empty View Series and More Options */}
                    <div />
                    <div />

                    {/* Actions (Info / Remove) */}
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button className="text-gray-400 hover:text-blue-500"><Info size={15} /></button>
                      <button 
                        onClick={() => setIndependentCols(independentCols.filter(c => c.name !== col.name))}
                        className="text-gray-400 hover:text-red-500"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}

                {/* Add Forecast row */}
                <button 
                  onClick={() => {}} 
                  className="flex items-center gap-1 text-xs text-blue-500 hover:text-blue-600 py-2 mt-2"
                >
                  <span className="text-lg leading-none">+</span> Add Forecast Series
                </button>
                </>
                )}
              </div>

              {/* Checkboxes */}
              <div className="px-6 py-3 grid grid-cols-3 gap-2">
                {[
                  { label: "Show Forecast Legend", val: showLegend, set: setShowLegend },
                  { label: "Show Forecast Info", val: showInfo, set: setShowInfo },
                  { label: "Show Ignored Values", val: showIgnored, set: setShowIgnored },
                  { label: "Display Negative Forecasts as 0", val: displayNegative, set: setDisplayNegative, info: true },
                ].map((cb) => (
                  <label key={cb.label} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cb.val}
                      onChange={(e) => cb.set(e.target.checked)}
                      className="rounded border-gray-300 text-blue-500"
                    />
                    <span className="text-xs text-gray-600">{cb.label}</span>
                    {cb.info && (
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>
                    )}
                  </label>
                ))}
              </div>

              {/* Footer */}
              <div className="flex justify-end gap-2 px-6 py-4 border-t border-gray-100">
                <button
                  onClick={() => setForecastOpen(false)}
                  className="text-xs px-4 py-1.5 border border-gray-300 rounded text-gray-600 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    if (!(whatIfFactor !== "None" && independentCols.length === 0)) {
                      setForecastApplied(true);
                      setForecastOpen(false);
                      // Auto-open What-If panel when applied with What-If ON
                      if (whatIfFactor !== "None") {
                        setWhatIfMode(true);
                      }
                    }
                  }}
                  disabled={whatIfFactor !== "None" && independentCols.length === 0}
                  className="text-xs px-4 py-1.5 bg-blue-500 text-white rounded hover:bg-blue-600 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        )}
        <button className="text-xs px-2 py-2 text-gray-400 hover:bg-gray-50">
          <RefreshCw size={13} />
        </button>

        <div className="flex-1" />

        {/* What If Analysis button moved here */}
        <button
          onClick={() => {
            const next = !whatIfMode;
            setWhatIfMode(next);
            if (next) setWhatIfFactor("On");
          }}
          className={`flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded border transition-colors ml-2 ${
            whatIfMode
              ? "bg-blue-500 border-blue-500 text-white"
              : "bg-white border-gray-300 text-gray-600 hover:border-blue-400 hover:text-blue-600"
          }`}
        >
          <Lightbulb size={13} />
          What-If Analysis
        </button>

        <button className="flex items-center gap-1 text-xs text-blue-500 px-2 py-1 hover:bg-blue-50 rounded ml-2">
          <Lightbulb size={12} /> Suggestions
        </button>
        
        <button className="text-xs px-2 py-1 text-gray-400 hover:bg-gray-50 rounded">
          <Users size={14} />
        </button>
      </div>
      )}

      {/* What If Analysis banner — only shown when panel is NOT open (panel replaces it) */}
      {false && whatIfMode && (
        <div className="bg-blue-50 border-b border-blue-200 px-4 py-2 flex items-center gap-3">
          <Lightbulb size={14} className="text-blue-500" />
          <span className="text-xs text-blue-700 font-medium">What-If Analysis Mode</span>
          <span className="text-xs text-blue-400">— Adjust variables below to explore forecast scenarios</span>
          <div className="flex-1" />
          <button onClick={() => setWhatIfMode(false)} className="text-blue-300 hover:text-blue-500">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Content flex row — chart compresses when side pane is open */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Column: Filter bar, Chart config, and Chart area */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-0">
          {/* Filter bar */}
          {!viewMode && (
            <div className="bg-white border-b border-gray-200 px-4 py-2 flex items-center gap-3">
              <div className="flex items-center gap-1 border-b-2 border-blue-500 pb-1 mr-2">
                <span className="text-xs font-medium text-blue-600">Graph</span>
              </div>
              <button className="text-xs text-gray-500 hover:bg-gray-50 px-2 py-1 rounded">Filters (0)</button>
              <button className="text-xs text-gray-500 hover:bg-gray-50 px-2 py-1 rounded">User Filters (2)</button>
              <button className="text-xs text-blue-500 hover:underline">Reset All</button>
            </div>
          )}

          {/* Chart configuration */}
          {!viewMode && (
            <div className="bg-white border-b border-gray-100 px-4 py-3 flex items-start gap-6">
              {/* Left: axis pickers */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500 w-12">X-Axis:</span>
                  <div className="flex items-center gap-1 border border-gray-300 rounded px-2 py-0.5 text-xs text-gray-700 bg-gray-50">
                    close_date
                  </div>
                  <div className="flex items-center gap-1 border border-gray-300 rounded px-2 py-0.5 text-xs text-gray-700 bg-blue-50">
                    Mon&Ye... <ChevronDown size={10} />
                    <X size={10} className="text-gray-400 hover:text-gray-600 cursor-pointer" />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500 w-12">Y-Axis:</span>
                  <div className="flex items-center gap-1 border border-gray-300 rounded px-2 py-0.5 text-xs text-gray-700 bg-gray-50">
                    Final Deal R...
                  </div>
                  <div className="flex items-center gap-1 border border-blue-400 rounded px-2 py-0.5 text-xs text-blue-700 bg-blue-50">
                    Actual <ChevronDown size={10} />
                    <X size={10} className="text-gray-400 hover:text-gray-600 cursor-pointer" />
                  </div>
                </div>
                <div className="ml-14 text-xs text-gray-300">⚙</div>
              </div>

              {/* Center: color/text/size pickers */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500 w-10">Color:</span>
                  <div className="border border-dashed border-gray-300 rounded px-3 py-0.5 text-xs text-gray-400 w-36 text-center">
                    Drop your column here
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500 w-10">Text:</span>
                  <div className="border border-dashed border-gray-300 rounded px-3 py-0.5 text-xs text-gray-400 w-36 text-center">
                    Drop your columns here
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500 w-10">Size:</span>
                  <div className="border border-dashed border-gray-300 rounded px-3 py-0.5 text-xs text-gray-400 w-36 text-center">
                    Drop your column here
                  </div>
                </div>
              </div>

              {/* Right: tooltip */}
              <div className="flex flex-col gap-1">
                <span className="text-xs text-gray-600 font-medium">Include Columns for Tooltip:</span>
                <div className="border border-dashed border-gray-300 rounded px-4 py-3 text-xs text-gray-400 w-40 text-center">
                  Drop your columns here
                </div>
              </div>
            </div>
          )}

          {/* Chart area — shrinks when whatIfMode is active */}
          <div className="bg-white p-6 overflow-auto flex flex-col flex-1 transition-all duration-200">
            
            {/* Custom Interactive Legend */}
            <div className="flex flex-wrap items-center gap-4 mb-4 ml-14">
              <div 
                className={`flex items-center gap-1.5 cursor-pointer select-none text-xs ${!isLineVisible('historical') ? 'opacity-40 line-through' : ''}`}
                onClick={() => toggleLine('historical')}
              >
                <div className="w-3 h-3 rounded-full bg-[#4f6ef7]" />
                <span className="text-gray-700">Actual Revenue</span>
              </div>
              {forecastApplied && (
                <div 
                  className={`flex items-center gap-1.5 cursor-pointer select-none text-xs ${!isLineVisible('forecast_base') ? 'opacity-40 line-through' : ''}`}
                  onClick={() => toggleLine('forecast_base')}
                >
                  <div className="w-4 h-[2px] bg-gray-400" />
                  <span className="text-gray-700">Forecast (Base)</span>
                </div>
              )}
              {activeScenarios.map((scen, idx) => {
                const color = scen.style?.color || (idx === 0 ? "#1e40af" : "#9333ea");
                const legendName = scen.style?.legendName || `Forecast (${scen.name})`;
                const lineStyle = scen.style?.lineStyle || "solid";
                
                let borderStyle = "solid";
                if (lineStyle === "dashed") borderStyle = "dashed";
                if (lineStyle === "dotted") borderStyle = "dotted";

                return (
                  <div 
                    key={`leg-s${idx}`}
                    className={`flex items-center gap-1.5 cursor-pointer select-none text-xs ${!isLineVisible(`forecast_s${idx}`) ? 'opacity-40 line-through' : ''}`}
                    onClick={() => toggleLine(`forecast_s${idx}`)}
                  >
                    <div className="w-4 h-[2px]" style={{ backgroundColor: lineStyle === "solid" ? color : "transparent", borderTop: lineStyle !== "solid" ? `2px ${borderStyle} ${color}` : "none" }} />
                    <span className="text-gray-700">{legendName}</span>
                  </div>
                );
              })}
              {plottedFactors.map((f: any, idx: number) => {
                const color = ["#10b981", "#f59e0b", "#ef4444"][idx % 3];
                return (
                  <div 
                    key={`leg-f-${f.factorName}`}
                    className={`flex items-center gap-1.5 cursor-pointer select-none text-xs ${!isLineVisible(`factor_${f.factorName}`) ? 'opacity-40 line-through' : ''}`}
                    onClick={() => toggleLine(`factor_${f.factorName}`)}
                  >
                    <div className="w-4 h-0.5 border-t border-dashed" style={{ borderColor: color }} />
                    <span className="text-gray-700">Factor: {f.factorName}</span>
                  </div>
                );
              })}
            </div>

            <ResponsiveContainer width="100%" height={viewMode ? 450 : 300}>
              <LineChart data={data} margin={{ top: 10, right: 30, left: 60, bottom: 30 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 11, fill: "#6b7280" }}
                  label={{ value: "Month&Year of close_date", position: "insideBottom", offset: -10, fontSize: 11, fill: "#6b7280" }}
                />
                <YAxis
                  yAxisId="left"
                  tickFormatter={(v) => `$${(v / 1000).toFixed(0)}000`}
                  tick={{ fontSize: 11, fill: "#6b7280" }}
                  domain={[700000, 1400000]}
                  label={{ value: "Final Deal Revenue", angle: -90, position: "insideLeft", offset: -40, fontSize: 11, fill: "#6b7280" }}
                />
                {/* Secondary Y-Axis for Exogenous Factors */}
                {plottedFactors.length > 0 && (
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fontSize: 11, fill: "#6b7280" }}
                    label={{ value: "Exogenous Factor Value", angle: 90, position: "insideRight", offset: -40, fontSize: 11, fill: "#6b7280" }}
                  />
                )}
                <Tooltip
                  formatter={(value: number, name: string) => {
                    if (name === "historical") return [`$${value.toLocaleString()}`, "Actual Revenue"];
                    if (name === "forecast_base") return [`$${value.toLocaleString()}`, "Forecast (Base)"];
                    if (name.startsWith("forecast_s")) {
                      const idx = parseInt(name.replace("forecast_s", ""));
                      return [`$${value.toLocaleString()}`, `Forecast (${activeScenarios[idx]?.name})`];
                    }
                    if (name.startsWith("factor_")) {
                      const factorName = name.replace("factor_", "");
                      return [value.toLocaleString(), factorName];
                    }
                    return [value, name];
                  }}
                />
                {/* Historical Line */}
                {isLineVisible('historical') && (
                  <Line
                    yAxisId="left"
                    type="linear"
                    dataKey="historical"
                    stroke="#4f6ef7"
                    strokeWidth={2}
                    dot={{ r: 4, fill: "#4f6ef7", strokeWidth: 0 }}
                    activeDot={{ r: 6 }}
                  />
                )}
                {/* Forecast Lines */}
                {forecastApplied && isLineVisible('forecast_base') && (
                  <Line
                    yAxisId="left"
                    type="linear"
                    dataKey="forecast_base"
                    stroke="#9ca3af"
                    strokeWidth={2}
                    strokeDasharray="5 5"
                    dot={{ r: 4, fill: "#9ca3af", strokeWidth: 0 }}
                    activeDot={{ r: 6 }}
                  />
                )}
                {forecastApplied && activeScenarios.map((scen, idx) => {
                  const isVisible = isLineVisible(`forecast_s${idx}`);
                  if (!isVisible) return null;
                  const color = scen.style?.color || (idx === 0 ? "#1e40af" : "#9333ea");
                  const dashArray = scen.style?.lineStyle === "dashed" ? "5 5" : scen.style?.lineStyle === "dotted" ? "2 2" : undefined;
                  return (
                    <Line
                      key={`line-s${idx}`}
                      yAxisId="left"
                      type="monotone"
                      dataKey={`forecast_s${idx}`}
                      stroke={color}
                      strokeWidth={2}
                      strokeDasharray={dashArray}
                      dot={false}
                      activeDot={{ r: 4 }}
                    />
                  );
                })}
                {/* Factor Lines */}
                {forecastApplied && plottedFactors.map((f: any, idx: number) => {
                  const isVisible = isLineVisible(`factor_${f.factorName}`);
                  if (!isVisible) return null;
                  const color = ["#10b981", "#f59e0b", "#ef4444"][idx % 3];
                  return (
                    <Line
                      key={`line-f-${f.factorName}`}
                      yAxisId="right"
                      type="monotone"
                      dataKey={`factor_${f.factorName}`}
                      stroke={color}
                      strokeWidth={2}
                      strokeDasharray="3 3"
                      dot={false}
                    />
                  );
                })}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* What-If Analysis Side Panel */}
        <WhatIfPanel
          open={whatIfMode}
          viewMode={viewMode}
          onClose={() => setWhatIfMode(false)}
          forecastApplied={forecastApplied}
          onOpenForecast={() => {
            setWhatIfMode(false);
            setWhatIfFactor("On");
            setForecastOpen(true);
          }}
          independentCols={independentCols}
          setIndependentCols={setIndependentCols}
          availableColumns={availableColumns}
          forecastLength={forecastLength}
          ignoreLast={ignoreLast}
          confidence={confidence}
          forecastModel={forecastModel}
          targetName="Final Deal Revenue"
          onApplyResults={(scenarios) => setActiveScenarios(scenarios)}
        />
      </div>
    </div>
  );
}
