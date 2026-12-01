import { useMemo, useState } from "react";
import { dict, pickText } from "../i18n";
import type { AdapterDataset, Lang, ModelEntry } from "../types";
import { formatLatencySec, formatMetric, modelColor, shortModelLabel } from "../utils/format";
import { ProviderLogo, ProviderSvgGlyph } from "./ProviderLogo";

interface ChartsSectionProps {
  adapter: AdapterDataset;
  entries: ModelEntry[];
  lang: Lang;
  activeProvider: string | null;
  onSelectModel: (entry: ModelEntry) => void;
}

interface HoverState {
  plotId: string;
  entry: ModelEntry;
  xPct: number;
  yPx: number;
}

function linearTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return [min];
  const step = (max - min) / count;
  return Array.from({ length: count + 1 }, (_, i) => +(min + step * i).toFixed(1));
}

function renderPoint(
  entry: ModelEntry,
  cx: number,
  cy: number,
  color: string,
  emphasized: boolean,
  onEnter: () => void,
  onLeave: () => void,
  onClick: () => void,
  opacity = 1,
  size = 16,
) {
  return (
    <g
      tabIndex={0}
      role="button"
      aria-label={`${entry.displayName}: ${entry.core.compositeScore.toFixed(2)}`}
      style={{ cursor: "pointer", outline: "none", opacity, transition: "opacity 140ms ease" }}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onFocus={onEnter}
      onBlur={onLeave}
      onClick={onClick}
      onKeyDown={e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
    >
      {emphasized && (
        <circle cx={cx} cy={cy} r={size * 0.72} fill={color} fillOpacity={0.14} stroke={color} strokeOpacity={0.36} strokeWidth={1} />
      )}
      <ProviderSvgGlyph provider={entry.provider} cx={cx} cy={cy} size={size} color={color} />
    </g>
  );
}

function compactChartLabel(entry: ModelEntry): string {
  const base = entry.model
    .replace(/^gpt-/, "")
    .replace(/^claude-/, "")
    .replace(/^gemini-/, "gem-")
    .replace(/-preview$/i, "")
    .replace(/^DeepSeek-V4\.1-Flash-1017$/i, "DS-V4.1-Flash");
  return entry.serviceTier === "flex" ? `${base} (flex)` : base;
}

/**
 * Greedy 2D bounding-box label placement for dense multi-model scatter plots.
 * Tests 10 candidate positions around each glyph against all glyph boxes, already-placed
 * label boxes, and plot bounds to eliminate overlaps cleanly as model counts grow.
 */
function placeScatterLabels(
  points: Array<{ id: string; cx: number; cy: number; label: string; priority?: number }>,
  bounds: { left: number; right: number; top: number; bottom: number },
  options?: { skipOverlapping?: boolean },
) {
  type Box = { x0: number; y0: number; x1: number; y1: number };
  const placements = new Map<string, { x: number; y: number; anchor: "start" | "middle" | "end"; leader: boolean }>();
  const placedBoxes: Box[] = [];
  const glyphBoxes: Box[] = points.map(p => ({ x0: p.cx - 11, y0: p.cy - 11, x1: p.cx + 11, y1: p.cy + 11 }));
  const skipOverlapping = options?.skipOverlapping === true;

  const overlapArea = (a: Box, b: Box) => {
    const ox = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
    const oy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
    return ox * oy;
  };

  const ordered = [...points].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || a.cy - b.cy || a.cx - b.cx);
  for (const p of ordered) {
    const w = p.label.length * 6.0 + 6;
    const h = 13;
    const candidates: Array<{ x: number; y: number; anchor: "start" | "middle" | "end"; leader: boolean; bias: number }> = [
      { x: p.cx, y: p.cy - 14, anchor: "middle", leader: false, bias: 0 },
      { x: p.cx, y: p.cy + 23, anchor: "middle", leader: false, bias: 2 },
      { x: p.cx + 14, y: p.cy + 3, anchor: "start", leader: false, bias: 3 },
      { x: p.cx - 14, y: p.cy + 3, anchor: "end", leader: false, bias: 3 },
      { x: p.cx + 13, y: p.cy - 13, anchor: "start", leader: false, bias: 6 },
      { x: p.cx - 13, y: p.cy - 13, anchor: "end", leader: false, bias: 6 },
      { x: p.cx + 13, y: p.cy + 23, anchor: "start", leader: false, bias: 8 },
      { x: p.cx - 13, y: p.cy + 23, anchor: "end", leader: false, bias: 8 },
      { x: p.cx, y: p.cy - 26, anchor: "middle", leader: true, bias: 16 },
      { x: p.cx, y: p.cy + 35, anchor: "middle", leader: true, bias: 16 },
      { x: p.cx + 26, y: p.cy - 20, anchor: "start", leader: true, bias: 20 },
      { x: p.cx - 26, y: p.cy - 20, anchor: "end", leader: true, bias: 20 },
      { x: p.cx + 26, y: p.cy + 30, anchor: "start", leader: true, bias: 22 },
      { x: p.cx - 26, y: p.cy + 30, anchor: "end", leader: true, bias: 22 },
    ];

    let best = candidates[0]!;
    let bestBox: Box = { x0: p.cx - w / 2, y0: p.cy - 25, x1: p.cx + w / 2, y1: p.cy - 12 };
    let bestCost = Number.POSITIVE_INFINITY;
    let bestOverlap = Number.POSITIVE_INFINITY;

    for (const c of candidates) {
      const x0 = c.anchor === "middle" ? c.x - w / 2 : c.anchor === "start" ? c.x : c.x - w;
      const box: Box = { x0, y0: c.y - h + 2, x1: x0 + w, y1: c.y + 2 };
      let cost = c.bias;
      let overlap = 0;
      if (box.x0 < bounds.left) { cost += (bounds.left - box.x0) * 140; overlap += 100; }
      if (box.x1 > bounds.right) { cost += (box.x1 - bounds.right) * 140; overlap += 100; }
      if (box.y0 < bounds.top) { cost += (bounds.top - box.y0) * 140; overlap += 100; }
      if (box.y1 > bounds.bottom) { cost += (box.y1 - bounds.bottom) * 140; overlap += 100; }
      for (const gb of glyphBoxes) {
        const a = overlapArea(box, gb);
        cost += a * 28;
        overlap += a;
      }
      for (const pb of placedBoxes) {
        const a = overlapArea(box, pb);
        cost += a * 45;
        overlap += a;
      }
      if (cost < bestCost) {
        bestCost = cost;
        best = c;
        bestBox = box;
        bestOverlap = overlap;
      }
    }
    if (skipOverlapping && (p.priority ?? 0) < 90 && bestOverlap > 12) {
      continue;
    }
    placedBoxes.push(bestBox);
    placements.set(p.id, { x: best.x, y: best.y, anchor: best.anchor, leader: best.leader });
  }
  return placements;
}

type EconMetricKey =
  | "hourlyUsd"
  | "latencyP90"
  | "cacheHit"
  | "usdPer100"
  | "stepsPerMin"
  | "reasoningShare"
  | "tokenRatio";

export function ChartsSection({ adapter, entries, lang, activeProvider, onSelectModel }: ChartsSectionProps) {
  const t = dict[lang];
  const [latencyMetric, setLatencyMetric] = useState<"p90" | "p50">("p90");
  const [econMetric, setEconMetric] = useState<EconMetricKey>("hourlyUsd");
  const [hover, setHover] = useState<HoverState | null>(null);
  const [labelMode, setLabelMode] = useState<"smart" | "all">("smart");
  const [yFocus, setYFocus] = useState<"focus" | "full">("focus");
  const [econScope, setEconScope] = useState<"top12" | "all">("top12");

  const W = 1040;
  const H = 356;
  const pad = { l: 54, r: 28, t: 24, b: 42 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;

  const hasLowOutliers = useMemo(
    () => entries.some(e => e.core.compositeScore < 90) && entries.filter(e => e.core.compositeScore >= 90).length >= 5,
    [entries],
  );

  const frontierEntries = useMemo(
    () => (yFocus === "focus" && hasLowOutliers ? entries.filter(e => e.core.compositeScore >= 90) : entries),
    [entries, yFocus, hasLowOutliers],
  );
  const hiddenOutlierCount = entries.length - frontierEntries.length;

  const scoreBounds = useMemo(() => {
    if (frontierEntries.length === 0) return { minY: 0, maxY: 100 };
    const scores = frontierEntries.map(e => e.core.compositeScore);
    const lo = Math.min(...scores);
    const hi = Math.max(...scores);
    const span = Math.max(1.2, hi - lo);
    const minY = Math.max(0, Math.floor((lo - Math.min(1.6, span * 0.14)) * 2) / 2);
    const maxY = Math.min(100, Math.ceil((hi + Math.min(1.2, span * 0.14)) * 2) / 2);
    return { minY, maxY: maxY > minY ? maxY : minY + 1 };
  }, [frontierEntries]);

  const costBounds = useMemo(() => {
    const costs = frontierEntries.length ? frontierEntries.map(e => Math.max(0.05, e.core.replayHourlyUsd)) : [1, 50];
    const minLog = Math.log10(Math.min(...costs) * 0.72);
    const maxLog = Math.log10(Math.max(...costs) * 1.45);
    return { minLog, maxLog: maxLog > minLog ? maxLog : minLog + 1, ...scoreBounds };
  }, [frontierEntries, scoreBounds]);

  const latBounds = useMemo(() => {
    const valsSec = frontierEntries.length
      ? frontierEntries.map(e => Math.max(0.5, (latencyMetric === "p90" ? e.core.latencyP90Ms : e.core.latencyP50Ms) / 1000))
      : [1, 10];
    const minLog = Math.log10(Math.min(...valsSec) * 0.80);
    const maxLog = Math.log10(Math.max(...valsSec) * 1.25);
    return { minLog, maxLog: maxLog > minLog ? maxLog : minLog + 1, ...scoreBounds };
  }, [frontierEntries, latencyMetric, scoreBounds]);

  const quadrantChart = adapter.customCharts.find(c => c.type === "quadrant");
  const vendorBestIds = useMemo(() => {
    const best = new Map<string, ModelEntry>();
    for (const e of entries) {
      const cur = best.get(e.provider);
      if (!cur || e.core.compositeScore > cur.core.compositeScore) best.set(e.provider, e);
    }
    return new Set([...best.values()].map(e => e.id));
  }, [entries]);

  const labelPriority = (entry: ModelEntry, plotId: string) => {
    if (hover?.plotId === plotId && hover.entry.id === entry.id) return 100;
    if (activeProvider !== null && entry.provider === activeProvider) return 95;
    if (entry.core.paretoOptimal) return 92;
    if (vendorBestIds.has(entry.id)) return 60;
    return Math.round(entry.core.compositeScore * 0.5);
  };

  const pointOpacity = (entry: ModelEntry, plotId: string) => {
    if (hover?.plotId === plotId) return hover.entry.id === entry.id ? 1 : 0.24;
    if (activeProvider !== null) return entry.provider === activeProvider ? 1 : 0.16;
    return 1;
  };

  if (entries.length === 0) {
    return (
      <section className="page-band" id="charts">
        <div className="container" style={{ textAlign: "center", color: "var(--muted)", padding: "48px 28px" }}>
          {t.noMatchingModels}
        </div>
      </section>
    );
  }

  const econTabs: ReadonlyArray<{
    key: EconMetricKey;
    zh: string;
    en: string;
    subZh: string;
    subEn: string;
    lowerIsBetter: boolean;
    unitSuffix: string;
    fixedMax?: number;
    getValue: (e: ModelEntry) => number | null;
    getFloor?: (e: ModelEntry) => number | null;
    formatBar: (v: number) => string;
  }> = [
    {
      key: "hourlyUsd",
      zh: "每小时花费",
      en: "Hourly Cost",
      subZh: "实柱 = Skill 稳健执行理论下限（无失败弹回与排障重试，批量/序列正常跑通，单次决策驱动 16s 执行 + ≥94% 稳态缓存）；虚框 = 压测零间隔与失败溢价",
      subEn: "Solid bar = reliable-skill floor (no fail/retry bounce, batch/sequence at 16s exec/call + ≥94% steady cache); dashed = zero-wait replay & failure overhead",
      lowerIsBetter: true,
      unitSuffix: "$/h",
      getValue: e => e.core.replayHourlyUsd,
      getFloor: e => (typeof e.metrics.idealHourlyUsd === "number" ? e.metrics.idealHourlyUsd : null),
      formatBar: v => `$${v.toFixed(v < 10 ? 2 : 1)}`,
    },
    {
      key: "latencyP90",
      zh: "响应延迟",
      en: "Latency",
      subZh: "浅色为 P90 尾延迟，实色为 P50 中位延迟（秒，越短越快）",
      subEn: "Light bar = P90 tail latency, solid inner bar = P50 median (sec, lower is faster)",
      lowerIsBetter: true,
      unitSuffix: "s",
      getValue: e => +(e.core.latencyP90Ms / 1000).toFixed(2),
      formatBar: v => `${v.toFixed(1)}s`,
    },
    {
      key: "cacheHit",
      zh: "Prompt 缓存",
      en: "Cache Hit",
      subZh: "连续运行 Prompt 缓存命中率（%，越高越省钱）",
      subEn: "Steady-state prompt cache hit rate (%, higher saves more)",
      lowerIsBetter: false,
      unitSuffix: "%",
      fixedMax: 100,
      getValue: e => e.core.replayCacheHitRate,
      formatBar: v => `${v.toFixed(1)}%`,
    },
    {
      key: "usdPer100",
      zh: "每 100 动作花费",
      en: "$ / 100 Actions",
      subZh: "实柱 = Skill 无失败重试理论下限（消除失败重试与排障查询 ~40% 损耗 + ≥94% 稳态缓存）；虚框 = 失败重试与缓存抖动溢价",
      subEn: "Solid bar = zero-failure floor (eliminates ~40% skill-retry & diagnostic tax + ≥94% steady cache); dashed = retry & cache-churn overhead",
      lowerIsBetter: true,
      unitSuffix: "$",
      getValue: e => (typeof e.metrics.usdPer100OkActions === "number" ? e.metrics.usdPer100OkActions : null),
      getFloor: e => (typeof e.metrics.idealUsdPer100OkActions === "number" ? e.metrics.idealUsdPer100OkActions : null),
      formatBar: v => `$${v.toFixed(2)}`,
    },
    {
      key: "stepsPerMin",
      zh: "操作步速",
      en: "Action Speed",
      subZh: "每分钟发出的有效动作步数（步/分，越高越流畅）",
      subEn: "Valid action steps executed per minute (steps/min, higher is snappier)",
      lowerIsBetter: false,
      unitSuffix: "/m",
      getValue: e => (typeof e.metrics.actionStepsPerMin === "number" ? e.metrics.actionStepsPerMin : null),
      formatBar: v => `${v.toFixed(1)}`,
    },
    {
      key: "reasoningShare",
      zh: "思考占比",
      en: "Thinking Share",
      subZh: "思考 Token 占总输出比例（%，越低越精炼；斜纹为 API 未单独披露）",
      subEn: "Thinking tokens as % of output (lower is leaner; hatched = not reported by API)",
      lowerIsBetter: true,
      unitSuffix: "%",
      fixedMax: 100,
      getValue: e => (typeof e.metrics.reasoningSharePct === "number" ? e.metrics.reasoningSharePct : null),
      formatBar: v => `${v.toFixed(0)}%`,
    },
    {
      key: "tokenRatio",
      zh: "Token 消耗倍数",
      en: "Token Ratio",
      subZh: "相同 60 帧画面下的相对输入 Token 倍数（1.00× 为最省）",
      subEn: "Relative input token count on the same 60 screens (1.00× is leanest)",
      lowerIsBetter: true,
      unitSuffix: "×",
      getValue: e => (typeof e.metrics.promptTokenRatio === "number" ? e.metrics.promptTokenRatio : null),
      formatBar: v => `${v.toFixed(2)}×`,
    },
  ];
  const activeEcon = econTabs.find(tab => tab.key === econMetric) ?? econTabs[0]!;

  return (
    <>
      {/* Dual Frontier Scatter Plots */}
      <section className="page-band" id="frontiers">
        <div className="container">
          <div className="sec-head">
            <div>
              <h2 className="sec-title">{lang === "zh" ? "性价比与响应速度" : "Quality vs. Cost & Speed"}</h2>
              <p className="sec-desc">
                {lang === "zh"
                  ? "对比综合得分、每小时运行花费与响应速度。越靠左上角越优秀；点击任意图标查看模型详情。"
                  : "Compare overall score against hourly cost and response speed. Top-left is better; click any icon to inspect a model."}
              </p>
            </div>
            <div className="legend-items" style={{ alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              {hasLowOutliers && (
                <div className="seg-tabs">
                  <button type="button" className={`seg-tab ${yFocus === "focus" ? "active" : ""}`} onClick={() => setYFocus("focus")}>
                    {lang === "zh" ? `聚焦 ≥90 (${frontierEntries.length})` : `Focus ≥90 (${frontierEntries.length})`}
                  </button>
                  <button type="button" className={`seg-tab ${yFocus === "full" ? "active" : ""}`} onClick={() => setYFocus("full")}>
                    {lang === "zh" ? `全范围 (${entries.length})` : `Full (${entries.length})`}
                  </button>
                </div>
              )}
              {entries.length > 10 && (
                <div className="seg-tabs">
                  <button type="button" className={`seg-tab ${labelMode === "smart" ? "active" : ""}`} onClick={() => setLabelMode("smart")}>
                    {lang === "zh" ? "自动避让" : "Auto Labels"}
                  </button>
                  <button type="button" className={`seg-tab ${labelMode === "all" ? "active" : ""}`} onClick={() => setLabelMode("all")}>
                    {lang === "zh" ? "全部标注" : "All Labels"}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="plot-stack">
            {/* Plot 1: Score vs Hourly Cost */}
            <div className="plot-block">
              <div className="plot-head">
                <h3 className="plot-title">{t.chartTabCost}</h3>
                <span className="plot-sub">
                  {lang === "zh"
                    ? `对数小时成本 · 虚线为帕累托前沿${hiddenOutlierCount > 0 ? `（已折叠 ${hiddenOutlierCount} 个 <90 分离群点）` : ""}`
                    : `Log $/hr · dashed = Pareto frontier${hiddenOutlierCount > 0 ? ` (${hiddenOutlierCount} outlier <90 hidden)` : ""}`}
                </span>
              </div>
              {(() => {
                const { minLog, maxLog, minY, maxY } = costBounds;
                const xOf = (usd: number) => pad.l + ((Math.log10(Math.max(0.05, usd)) - minLog) / (maxLog - minLog)) * plotW;
                const yOf = (score: number) => pad.t + ((maxY - score) / (maxY - minY)) * plotH;
                const yTicks = linearTicks(minY, maxY, 4);
                const xTicks = [0.5, 1, 2, 5, 10, 20, 50, 100].filter(v => Math.log10(v) >= minLog && Math.log10(v) <= maxLog);
                const frontier = frontierEntries
                  .filter(e => e.core.paretoOptimal)
                  .sort((a, b) => a.core.replayHourlyUsd - b.core.replayHourlyUsd)
                  .map(e => `${xOf(e.core.replayHourlyUsd).toFixed(1)},${yOf(e.core.compositeScore).toFixed(1)}`)
                  .join(" ");
                const coords = frontierEntries
                  .filter(e => activeProvider === null || e.provider === activeProvider || (hover?.plotId === "cost" && hover.entry.id === e.id))
                  .map(e => ({
                    id: e.id,
                    cx: xOf(e.core.replayHourlyUsd),
                    cy: yOf(e.core.compositeScore),
                    label: compactChartLabel(e),
                    priority: labelPriority(e, "cost"),
                  }));
                const labels = placeScatterLabels(
                  coords,
                  { left: pad.l + 2, right: W - 6, top: 8, bottom: H - pad.b - 2 },
                  { skipOverlapping: labelMode === "smart" && activeProvider === null },
                );
                const sweetRight = Math.min(W - pad.r, Math.max(pad.l, xOf(5)));
                const sweetBottom = Math.min(H - pad.b, Math.max(pad.t, yOf(95)));

                return (
                  <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ width: "100%", height: "auto", display: "block" }}>
                    {yTicks.map(v => (
                      <g key={v}>
                        <line x1={pad.l} y1={yOf(v)} x2={W - pad.r} y2={yOf(v)} stroke="var(--chart-grid)" />
                        <text x={pad.l - 8} y={yOf(v) + 4} textAnchor="end" fontSize={10.5} fill="var(--muted)" fontFamily="var(--mono)">{v.toFixed(1)}</text>
                      </g>
                    ))}
                    {xTicks.map(v => (
                      <g key={v}>
                        <line x1={xOf(v)} y1={pad.t} x2={xOf(v)} y2={H - pad.b} stroke="var(--chart-grid)" />
                        <text x={xOf(v)} y={H - pad.b + 16} textAnchor="middle" fontSize={10.5} fill="var(--muted)" fontFamily="var(--mono)">${v}</text>
                      </g>
                    ))}
                    <line x1={pad.l} y1={pad.t} x2={pad.l} y2={H - pad.b} stroke="var(--line-strong)" />
                    <line x1={pad.l} y1={H - pad.b} x2={W - pad.r} y2={H - pad.b} stroke="var(--line-strong)" />
                    <text x={pad.l + plotW / 2} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--muted)">
                      {lang === "zh" ? "回放小时成本（USD/h，对数坐标）" : "Replay Hourly Cost (USD/hr, log scale)"}
                    </text>
                    {sweetRight > pad.l + 20 && sweetBottom > pad.t + 20 && (
                      <g>
                        <rect x={pad.l} y={pad.t} width={sweetRight - pad.l} height={sweetBottom - pad.t} fill="var(--positive)" fillOpacity={0.045} />
                        <text x={pad.l + 8} y={pad.t + 14} fontSize={10} fontWeight={600} fill="var(--positive)" opacity={0.72}>
                          {lang === "zh" ? "高分低价甜点区 (≥95分 · ≤$5/h)" : "Sweet Spot (≥95 · ≤$5/hr)"}
                        </text>
                      </g>
                    )}
                    {frontier && (
                      <polyline points={frontier} fill="none" stroke="var(--accent)" strokeWidth={1.7} strokeDasharray="5 4" opacity={0.75} />
                    )}
                    {frontierEntries.map(entry => {
                      const cx = xOf(entry.core.replayHourlyUsd);
                      const cy = yOf(entry.core.compositeScore);
                      const color = modelColor(entry);
                      const lp = labels.get(entry.id);
                      const showLabel = Boolean(lp);
                      const op = pointOpacity(entry, "cost");
                      const isHot = hover?.plotId === "cost" && hover.entry.id === entry.id;
                      return (
                        <g key={entry.id}>
                          {showLabel && lp!.leader && (
                            <line x1={cx} y1={cy} x2={lp!.x} y2={lp!.y < cy ? lp!.y + 4 : lp!.y - 10} stroke={color} strokeWidth={1} opacity={op * 0.42} />
                          )}
                          {renderPoint(
                            entry, cx, cy, color, entry.core.paretoOptimal || isHot,
                            () => setHover({ plotId: "cost", entry, xPct: (cx / W) * 100, yPx: Math.max(12, cy - 18) }),
                            () => setHover(null),
                            () => onSelectModel(entry),
                            op,
                            isHot ? 19 : (entry.core.paretoOptimal ? 17 : 15),
                          )}
                          {showLabel && (
                            <text x={lp!.x} y={lp!.y} textAnchor={lp!.anchor} fontSize={10.5} fontWeight={600} fill="var(--ink)" opacity={op} style={{ pointerEvents: "none" }}>
                              {compactChartLabel(entry)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                );
              })()}
              {hover?.plotId === "cost" && (
                <div className="svg-tooltip" style={{ left: hover.xPct > 58 ? undefined : `calc(${hover.xPct}% + 14px)`, right: hover.xPct > 58 ? `calc(${100 - hover.xPct}% + 14px)` : undefined, top: hover.yPx }}>
                  <div className="svg-tooltip-title">{hover.entry.displayName}</div>
                  <div className="svg-tooltip-row"><span>{t.colComposite}</span><strong>{hover.entry.core.compositeScore.toFixed(2)}</strong></div>
                  <div className="svg-tooltip-row"><span>{t.colHourlyUsd}</span><strong>${hover.entry.core.replayHourlyUsd.toFixed(2)}/h</strong></div>
                  <div className="svg-tooltip-row"><span>Slice 1–2</span><strong>${hover.entry.core.replayHourlyMinUsd.toFixed(2)}–${hover.entry.core.replayHourlyMaxUsd.toFixed(2)}/h</strong></div>
                  <div className="svg-tooltip-row"><span>{t.colCacheHit}</span><strong>{hover.entry.core.replayCacheHitRate.toFixed(1)}%</strong></div>
                </div>
              )}
            </div>

            {/* Plot 2: Score vs Latency */}
            <div className="plot-block">
              <div className="plot-head">
                <h3 className="plot-title">{t.chartTabLatency}</h3>
                <div className="seg-tabs">
                  <button type="button" className={`seg-tab ${latencyMetric === "p90" ? "active" : ""}`} onClick={() => setLatencyMetric("p90")}>
                    {t.latencyP90}
                  </button>
                  <button type="button" className={`seg-tab ${latencyMetric === "p50" ? "active" : ""}`} onClick={() => setLatencyMetric("p50")}>
                    {t.latencyP50}
                  </button>
                </div>
              </div>
              {(() => {
                const { minLog, maxLog, minY, maxY } = latBounds;
                const xOf = (ms: number) => pad.l + ((Math.log10(Math.max(0.5, ms / 1000)) - minLog) / (maxLog - minLog)) * plotW;
                const yOf = (score: number) => pad.t + ((maxY - score) / (maxY - minY)) * plotH;
                const yTicks = linearTicks(minY, maxY, 4);
                const xTicks = [0.5, 1, 1.5, 2, 3, 5, 8, 12, 20, 30, 50, 80, 120].filter(v => Math.log10(v) >= minLog && Math.log10(v) <= maxLog);
                const coords = frontierEntries
                  .filter(e => activeProvider === null || e.provider === activeProvider || (hover?.plotId === "lat" && hover.entry.id === e.id))
                  .map(e => ({
                    id: e.id,
                    cx: xOf(latencyMetric === "p90" ? e.core.latencyP90Ms : e.core.latencyP50Ms),
                    cy: yOf(e.core.compositeScore),
                    label: compactChartLabel(e),
                    priority: labelPriority(e, "lat"),
                  }));
                const labels = placeScatterLabels(
                  coords,
                  { left: pad.l + 2, right: W - 6, top: 8, bottom: H - pad.b - 2 },
                  { skipOverlapping: labelMode === "smart" && activeProvider === null },
                );

                return (
                  <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ width: "100%", height: "auto", display: "block" }}>
                    {yTicks.map(v => (
                      <g key={v}>
                        <line x1={pad.l} y1={yOf(v)} x2={W - pad.r} y2={yOf(v)} stroke="var(--chart-grid)" />
                        <text x={pad.l - 8} y={yOf(v) + 4} textAnchor="end" fontSize={10.5} fill="var(--muted)" fontFamily="var(--mono)">{v.toFixed(1)}</text>
                      </g>
                    ))}
                    {xTicks.map(v => (
                      <g key={v}>
                        <line x1={xOf(v * 1000)} y1={pad.t} x2={xOf(v * 1000)} y2={H - pad.b} stroke="var(--chart-grid)" />
                        <text x={xOf(v * 1000)} y={H - pad.b + 16} textAnchor="middle" fontSize={10.5} fill="var(--muted)" fontFamily="var(--mono)">{v}s</text>
                      </g>
                    ))}
                    <line x1={pad.l} y1={pad.t} x2={pad.l} y2={H - pad.b} stroke="var(--line-strong)" />
                    <line x1={pad.l} y1={H - pad.b} x2={W - pad.r} y2={H - pad.b} stroke="var(--line-strong)" />
                    <text x={pad.l + plotW / 2} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--muted)">
                      {lang === "zh"
                        ? `${latencyMetric === "p90" ? t.latencyP90 : t.latencyP50}（秒，对数刻度，越左越快）`
                        : `${latencyMetric === "p90" ? t.latencyP90 : t.latencyP50} (s, log scale, left is faster)`}
                    </text>
                    {frontierEntries.map(entry => {
                      const ms = latencyMetric === "p90" ? entry.core.latencyP90Ms : entry.core.latencyP50Ms;
                      const cx = xOf(ms);
                      const cy = yOf(entry.core.compositeScore);
                      const color = modelColor(entry);
                      const lp = labels.get(entry.id);
                      const showLabel = Boolean(lp);
                      const op = pointOpacity(entry, "lat");
                      const isHot = hover?.plotId === "lat" && hover.entry.id === entry.id;
                      return (
                        <g key={entry.id}>
                          {showLabel && lp!.leader && (
                            <line x1={cx} y1={cy} x2={lp!.x} y2={lp!.y < cy ? lp!.y + 4 : lp!.y - 10} stroke={color} strokeWidth={1} opacity={op * 0.42} />
                          )}
                          {renderPoint(
                            entry, cx, cy, color, entry.core.paretoOptimal || isHot,
                            () => setHover({ plotId: "lat", entry, xPct: (cx / W) * 100, yPx: Math.max(12, cy - 18) }),
                            () => setHover(null),
                            () => onSelectModel(entry),
                            op,
                            isHot ? 19 : (entry.core.paretoOptimal ? 17 : 15),
                          )}
                          {showLabel && (
                            <text x={lp!.x} y={lp!.y} textAnchor={lp!.anchor} fontSize={10.5} fontWeight={600} fill="var(--ink)" opacity={op} style={{ pointerEvents: "none" }}>
                              {compactChartLabel(entry)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                );
              })()}
              {hover?.plotId === "lat" && (
                <div className="svg-tooltip" style={{ left: hover.xPct > 58 ? undefined : `calc(${hover.xPct}% + 14px)`, right: hover.xPct > 58 ? `calc(${100 - hover.xPct}% + 14px)` : undefined, top: hover.yPx }}>
                  <div className="svg-tooltip-title">{hover.entry.displayName}</div>
                  <div className="svg-tooltip-row"><span>{t.colComposite}</span><strong>{hover.entry.core.compositeScore.toFixed(2)}</strong></div>
                  <div className="svg-tooltip-row"><span>P50</span><strong>{formatLatencySec(hover.entry.core.latencyP50Ms)}</strong></div>
                  <div className="svg-tooltip-row"><span>P90</span><strong>{formatLatencySec(hover.entry.core.latencyP90Ms)}</strong></div>
                </div>
              )}
              <p className="plot-note">
                {lang === "zh"
                  ? "注：响应延迟为评测时段内对应 API 通道（含网关路由与上游排队）的实测端到端耗时，会随服务商实时负载、区域节点及时段波动，仅供参考。"
                  : "Note: Latency reflects measured end-to-end API response time during the evaluation window (including gateway routing and upstream queuing) and varies with live provider load and region."}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Economics, Speed & Efficiency — AA-Style Full-Width Vertical Column Chart */}
      <section className="page-band" id="economics">
        <div className="container">
          <div className="sec-head">
            <div>
              <h2 className="sec-title">{lang === "zh" ? "运行花费、缓存与效率" : "Operating Cost, Caching & Efficiency"}</h2>
              <p className="sec-desc">
                {lang === "zh"
                  ? "切换下方指标标签查看各模型纵向柱状对比；悬停任意柱子查看详细关联数据，点击打开模型档案。"
                  : "Switch metric tabs below for a clean vertical comparison across all models; hover any bar for full metrics or click to inspect."}
              </p>
            </div>
          </div>

          <div className="plot-block" style={{ padding: "16px 18px 14px" }}>
            <div className="plot-head" style={{ marginBottom: 12 }}>
              <div className="seg-tabs econ-tabs" role="group" aria-label={lang === "zh" ? "效率指标切换" : "Efficiency metrics"}>
                {econTabs.map(tab => (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={econMetric === tab.key}
                    className={`seg-tab ${econMetric === tab.key ? "active" : ""}`}
                    onClick={() => setEconMetric(tab.key)}
                  >
                    {lang === "zh" ? tab.zh : tab.en}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                {entries.length > 14 && (
                  <div className="seg-tabs">
                    <button type="button" className={`seg-tab ${econScope === "top12" ? "active" : ""}`} onClick={() => setEconScope("top12")}>
                      Top 12
                    </button>
                    <button type="button" className={`seg-tab ${econScope === "all" ? "active" : ""}`} onClick={() => setEconScope("all")}>
                      {lang === "zh" ? `全部 (${entries.length})` : `All (${entries.length})`}
                    </button>
                  </div>
                )}
                <span className="plot-sub">{lang === "zh" ? activeEcon.subZh : activeEcon.subEn}</span>
              </div>
            </div>

            {(() => {
              const allSorted = [...entries].sort((a, b) => {
                const av = activeEcon.getValue(a);
                const bv = activeEcon.getValue(b);
                if (av === null && bv === null) return a.displayName.localeCompare(b.displayName);
                if (av === null) return 1;
                if (bv === null) return -1;
                return activeEcon.lowerIsBetter ? av - bv : bv - av;
              });
              const sorted = econScope === "top12" && allSorted.length > 14 ? allSorted.slice(0, 12) : allSorted;
              const numericVals = sorted.map(e => activeEcon.getValue(e)).filter((v): v is number => v !== null && Number.isFinite(v));
              const rawMax = numericVals.length ? Math.max(...numericVals) : 1;
              const yMax = activeEcon.fixedMax ?? Math.max(1, +(rawMax * 1.15).toPrecision(2));
              const yTicks = linearTicks(0, yMax, 4);

              const CW = 1060;
              const CH = 386;
              const cPad = { l: 54, r: 22, t: 38, b: 108 };
              const cPlotW = CW - cPad.l - cPad.r;
              const cPlotH = CH - cPad.t - cPad.b;
              const baseLineY = cPad.t + cPlotH;
              const slotW = cPlotW / Math.max(1, sorted.length);
              const barW = Math.max(18, Math.min(44, slotW * 0.56));
              const yOf = (v: number) => baseLineY - (Math.max(0, Math.min(yMax, v)) / Math.max(0.001, yMax)) * cPlotH;

              return (
                <div style={{ position: "relative" }}>
                  <svg viewBox={`0 0 ${CW} ${CH}`} style={{ width: "100%", height: "auto", display: "block" }}>
                    <defs>
                      <pattern id="econ-na-hatch" width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                        <line x1={0} y1={0} x2={0} y2={6} stroke="var(--line-strong)" strokeWidth={1.6} />
                      </pattern>
                    </defs>

                    {yTicks.map(v => {
                      const y = yOf(v);
                      const label = activeEcon.key === "hourlyUsd" || activeEcon.key === "usdPer100"
                        ? `$${v % 1 === 0 ? v.toFixed(0) : v.toFixed(1)}`
                        : activeEcon.key === "latencyP90"
                          ? `${v.toFixed(1)}s`
                          : activeEcon.key === "cacheHit" || activeEcon.key === "reasoningShare"
                            ? `${v.toFixed(0)}%`
                            : activeEcon.key === "tokenRatio"
                              ? `${v.toFixed(1)}×`
                              : `${v.toFixed(0)}`;
                      return (
                        <g key={v}>
                          <line x1={cPad.l} y1={y} x2={CW - cPad.r} y2={y} stroke={v === 0 ? "var(--line-strong)" : "var(--chart-grid)"} />
                          <text x={cPad.l - 8} y={y + 4} textAnchor="end" fontSize={10.5} fill="var(--muted)" fontFamily="var(--mono)">
                            {label}
                          </text>
                        </g>
                      );
                    })}

                    {sorted.map((entry, idx) => {
                      const val = activeEcon.getValue(entry);
                      const floorVal = activeEcon.getFloor ? activeEcon.getFloor(entry) : null;
                      const color = modelColor(entry);
                      const cx = cPad.l + slotW * idx + slotW / 2;
                      const x = cx - barW / 2;
                      const isHovered = hover?.plotId === "econ" && hover.entry.id === entry.id;
                      const dimmed = hover?.plotId === "econ" && hover.entry.id !== entry.id;
                      const rawBarTop = val !== null ? yOf(val) : baseLineY - 26;
                      const barH = Math.max(val !== null ? 4 : 26, baseLineY - rawBarTop);
                      const barTop = Math.min(rawBarTop, baseLineY - barH);
                      const p50Top = activeEcon.key === "latencyP90" ? yOf(entry.core.latencyP50Ms / 1000) : null;
                      const p50H = p50Top !== null ? Math.max(3, baseLineY - p50Top) : 0;
                      const floorTop = floorVal !== null && val !== null ? yOf(Math.min(val, floorVal)) : null;
                      const floorH = floorTop !== null ? Math.max(3, baseLineY - floorTop) : 0;
                      const floorRectTop = floorTop !== null ? Math.min(floorTop, baseLineY - floorH) : null;
                      const hasDashedOverhead = floorRectTop !== null && val !== null && floorVal !== null && val > floorVal + 0.01;

                      return (
                        <g
                          key={entry.id}
                          tabIndex={0}
                          role="button"
                          aria-label={`${entry.displayName}: ${val !== null ? activeEcon.formatBar(val) : (lang === "zh" ? "API 未披露" : "N/A")}`}
                          style={{ cursor: "pointer", opacity: dimmed ? 0.42 : 1, transition: "opacity 120ms ease", outline: "none" }}
                          onMouseEnter={() => setHover({ plotId: "econ", entry, xPct: (cx / CW) * 100, yPx: Math.max(12, barTop - 10) })}
                          onMouseLeave={() => setHover(null)}
                          onFocus={() => setHover({ plotId: "econ", entry, xPct: (cx / CW) * 100, yPx: Math.max(12, barTop - 10) })}
                          onBlur={() => setHover(null)}
                          onClick={() => onSelectModel(entry)}
                          onKeyDown={e => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onSelectModel(entry);
                            }
                          }}
                        >
                          {/* Full column hit target */}
                          <rect x={cx - slotW / 2} y={cPad.t} width={slotW} height={cPlotH + 92} fill="transparent" />

                          {val !== null ? (
                            hasDashedOverhead && floorRectTop !== null && floorVal !== null ? (
                              <>
                                {/* Dashed upper bar: zero-wait replay & skill-failure retry overhead */}
                                <rect
                                  x={x}
                                  y={barTop}
                                  width={barW}
                                  height={barH}
                                  rx={4}
                                  fill={color}
                                  fillOpacity={isHovered ? 0.22 : 0.14}
                                  stroke={color}
                                  strokeWidth={1.3}
                                  strokeDasharray="4 2.5"
                                />
                                {/* Solid lower bar: reliable-skill execution theoretical floor */}
                                <rect
                                  x={x}
                                  y={floorRectTop}
                                  width={barW}
                                  height={floorH}
                                  rx={3}
                                  fill={color}
                                  fillOpacity={isHovered ? 1 : 0.92}
                                />
                                <text
                                  x={cx}
                                  y={barTop - 18}
                                  textAnchor="middle"
                                  fontSize={9.5}
                                  fontFamily="var(--mono)"
                                  fill="var(--muted)"
                                >
                                  {activeEcon.formatBar(val)}
                                </text>
                                <text
                                  x={cx}
                                  y={barTop - 6}
                                  textAnchor="middle"
                                  fontSize={10.5}
                                  fontWeight={700}
                                  fontFamily="var(--mono)"
                                  fill={color}
                                >
                                  ↓{activeEcon.formatBar(floorVal)}
                                </text>
                              </>
                            ) : (
                              <>
                                <rect
                                  x={x}
                                  y={barTop}
                                  width={barW}
                                  height={barH}
                                  rx={4}
                                  fill={color}
                                  fillOpacity={activeEcon.key === "latencyP90" ? 0.32 : (isHovered ? 1 : 0.88)}
                                />
                                {p50Top !== null && (
                                  <rect
                                    x={x}
                                    y={Math.min(p50Top, baseLineY - p50H)}
                                    width={barW}
                                    height={p50H}
                                    rx={4}
                                    fill={color}
                                    fillOpacity={isHovered ? 1 : 0.92}
                                  />
                                )}
                                <text
                                  x={cx}
                                  y={barTop - 7}
                                  textAnchor="middle"
                                  fontSize={10.5}
                                  fontWeight={700}
                                  fontFamily="var(--mono)"
                                  fill="var(--ink)"
                                >
                                  {activeEcon.formatBar(val)}
                                </text>
                              </>
                            )
                          ) : (
                            <>
                              <rect
                                x={x}
                                y={barTop}
                                width={barW}
                                height={barH}
                                rx={4}
                                fill="url(#econ-na-hatch)"
                                stroke="var(--line-strong)"
                                strokeDasharray="3 2"
                              />
                              <text
                                x={cx}
                                y={barTop - 7}
                                textAnchor="middle"
                                fontSize={10}
                                fontFamily="var(--mono)"
                                fill="var(--muted)"
                              >
                                {lang === "zh" ? "未披露" : "N/A"}
                              </text>
                            </>
                          )}

                          {/* Provider logo + angled model label cleanly beneath baseline */}
                          <ProviderSvgGlyph provider={entry.provider} cx={cx} cy={baseLineY + 16} size={13.5} color={color} />
                          <text
                            x={cx + 3}
                            y={baseLineY + 34}
                            textAnchor="end"
                            fontSize={10.5}
                            fontWeight={600}
                            fill="var(--ink-secondary)"
                            transform={`rotate(-34 ${cx + 3} ${baseLineY + 34})`}
                          >
                            {compactChartLabel(entry)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  {hover?.plotId === "econ" && (
                    <div
                      className="svg-tooltip"
                      style={{
                        left: hover.xPct > 62 ? undefined : `calc(${hover.xPct}% + 12px)`,
                        right: hover.xPct > 62 ? `calc(${100 - hover.xPct}% + 12px)` : undefined,
                        top: Math.min(180, Math.max(12, hover.yPx)),
                      }}
                    >
                      <div className="svg-tooltip-title">{hover.entry.displayName}</div>
                      <div className="svg-tooltip-row">
                        <span>{lang === "zh" ? "每小时花费（实测）" : "Hourly Cost (Actual)"}</span>
                        <strong>${hover.entry.core.replayHourlyUsd.toFixed(2)}/h (${hover.entry.core.replayHourlyMinUsd.toFixed(1)}–{hover.entry.core.replayHourlyMaxUsd.toFixed(1)})</strong>
                      </div>
                      {typeof hover.entry.metrics.idealHourlyUsd === "number" && (
                        <div className="svg-tooltip-row">
                          <span>{lang === "zh" ? "正常执行理论下限" : "Reliable-Skill Floor"}</span>
                          <strong style={{ color: "var(--positive)" }}>
                            ${hover.entry.metrics.idealHourlyUsd.toFixed(2)}/h
                            {hover.entry.core.replayHourlyUsd > 0
                              ? ` (-${Math.round((1 - hover.entry.metrics.idealHourlyUsd / hover.entry.core.replayHourlyUsd) * 100)}%)`
                              : ""}
                          </strong>
                        </div>
                      )}
                      {typeof hover.entry.metrics.idealUsdPer100OkActions === "number" && (
                        <div className="svg-tooltip-row">
                          <span>{lang === "zh" ? "单百动作无失败下限" : "$/100 Act (No-Retry)"}</span>
                          <strong style={{ color: "var(--positive)" }}>
                            ${hover.entry.metrics.idealUsdPer100OkActions.toFixed(2)}
                            {typeof hover.entry.metrics.usdPer100OkActions === "number" && hover.entry.metrics.usdPer100OkActions > 0
                              ? ` (-${Math.round((1 - hover.entry.metrics.idealUsdPer100OkActions / hover.entry.metrics.usdPer100OkActions) * 100)}%)`
                              : ""}
                          </strong>
                        </div>
                      )}
                      <div className="svg-tooltip-row">
                        <span>{lang === "zh" ? "延迟 P50 / P90" : "P50 / P90"}</span>
                        <strong>{formatLatencySec(hover.entry.core.latencyP50Ms)} / {formatLatencySec(hover.entry.core.latencyP90Ms)}</strong>
                      </div>
                      <div className="svg-tooltip-row">
                        <span>{lang === "zh" ? "缓存命中 / STEH" : "Cache / STEH"}</span>
                        <strong>{hover.entry.core.replayCacheHitRate.toFixed(1)}% · {hover.entry.core.stehMPerHr.toFixed(1)}M/h</strong>
                      </div>
                      <div className="svg-tooltip-row">
                        <span>{lang === "zh" ? "单百动作 / 步速" : "$/100 Act · Speed"}</span>
                        <strong>
                          {formatMetric(hover.entry.metrics.usdPer100OkActions, "usd")} · {formatMetric(hover.entry.metrics.actionStepsPerMin, "score")}/min
                        </strong>
                      </div>
                      <div className="svg-tooltip-row">
                        <span>{lang === "zh" ? "思考占比 / Token 倍数" : "Thinking / Token"}</span>
                        <strong>
                          {typeof hover.entry.metrics.reasoningSharePct === "number"
                            ? `${hover.entry.metrics.reasoningSharePct.toFixed(1)}%`
                            : (lang === "zh" ? "API 未披露" : "Not reported")}
                          {" · "}
                          {formatMetric(hover.entry.metrics.promptTokenRatio, "mult")}
                        </strong>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
            {econMetric === "latencyP90" && (
              <p className="plot-note">
                {lang === "zh"
                  ? "注：响应延迟受评测时 API 实时负载、上游排队与代理线路影响，不同时间段复测可能存在波动，仅供参考。"
                  : "Note: Latency reflects live API load, upstream queuing, and routing at evaluation time and may vary across time windows."}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Decisiveness vs Hazard Safety */}
      {quadrantChart && (
        <section className="page-band" id="conservatism">
          <div className="container">
            <div className="sec-head">
              <div>
                <h2 className="sec-title">{pickText(quadrantChart.label, lang)}</h2>
                <p className="sec-desc">
                  {lang === "zh"
                    ? "检验模型在安全场景里会不会反复查资料不干活，以及面对岩浆、贴脸苦力怕等致命危险时能否及时避险。"
                    : "Checks whether models act decisively in safe situations without getting stuck checking status, while staying cautious around lethal hazards."}
                </p>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <div className="plot-block">
                <div className="plot-head">
                  <h3 className="plot-title">{lang === "zh" ? "行动力 × 避险能力" : "Action vs. Safety"}</h3>
                  <span className="plot-sub">{lang === "zh" ? "右上角最理想 · 点击图标查看模型详情" : "Top-right is ideal · click any icon for details"}</span>
                </div>
                {(() => {
                  const QW = 1040;
                  const QH = 386;
                  const qPad = { l: 54, r: 28, t: 34, b: 44 };
                  const qPlotW = QW - qPad.l - qPad.r;
                  const qPlotH = QH - qPad.t - qPad.b;
                  const valid = entries.filter(e => typeof e.metrics[quadrantChart.xKey] === "number" && typeof e.metrics[quadrantChart.yKey] === "number");
                  const xs = valid.map(e => Number(e.metrics[quadrantChart.xKey]));
                  const ys = valid.map(e => Number(e.metrics[quadrantChart.yKey]));
                  const minX = xs.length ? Math.max(0, Math.floor((Math.min(...xs) - 6) / 5) * 5) : 0;
                  const maxX = xs.length ? Math.min(104, Math.ceil((Math.max(...xs) + 3) / 5) * 5) : 100;
                  const minY = ys.length ? Math.max(0, Math.floor((Math.min(...ys) - 5) / 5) * 5) : 0;
                  const maxY = ys.length ? Math.min(104, Math.ceil((Math.max(...ys) + 3) / 5) * 5) : 100;
                  const xOf = (v: number) => qPad.l + ((v - minX) / Math.max(1, maxX - minX)) * qPlotW;
                  const yOf = (v: number) => qPad.t + ((maxY - v) / Math.max(1, maxY - minY)) * qPlotH;
                  const midX = xOf((minX + maxX) / 2);
                  const midY = yOf((minY + maxY) / 2);
                  const xTicks = linearTicks(minX, Math.min(100, maxX), 5);
                  const yTicks = linearTicks(minY, Math.min(100, maxY), 4);

                  // Separate overlapping glyphs cleanly via lightweight iterative repulsion
                  const rawPoints = valid.map(entry => {
                    const xv = Number(entry.metrics[quadrantChart.xKey]);
                    const yv = Number(entry.metrics[quadrantChart.yKey]);
                    return { entry, id: entry.id, ox: xOf(xv), oy: yOf(yv), cx: xOf(xv), cy: yOf(yv), label: compactChartLabel(entry) };
                  });
                  for (let iter = 0; iter < 14; iter++) {
                    for (let i = 0; i < rawPoints.length; i++) {
                      for (let j = i + 1; j < rawPoints.length; j++) {
                        const a = rawPoints[i]!;
                        const b = rawPoints[j]!;
                        const dx = b.cx - a.cx;
                        const dy = b.cy - a.cy;
                        const dist = Math.hypot(dx, dy);
                        const minDist = 24;
                        if (dist < minDist) {
                          const angle = dist > 0.1 ? Math.atan2(dy, dx) : ((i + j) * 1.1);
                          const push = (minDist - dist) / 2;
                          a.cx = Math.max(qPad.l + 10, Math.min(QW - qPad.r - 10, a.cx - Math.cos(angle) * push));
                          a.cy = Math.max(qPad.t + 10, Math.min(QH - qPad.b - 10, a.cy - Math.sin(angle) * push));
                          b.cx = Math.max(qPad.l + 10, Math.min(QW - qPad.r - 10, b.cx + Math.cos(angle) * push));
                          b.cy = Math.max(qPad.t + 10, Math.min(QH - qPad.b - 10, b.cy + Math.sin(angle) * push));
                        }
                      }
                    }
                  }
                  const qLabels = placeScatterLabels(
                    rawPoints
                      .filter(p => activeProvider === null || p.entry.provider === activeProvider || (hover?.plotId === "quad" && hover.entry.id === p.entry.id))
                      .map(p => ({ ...p, priority: labelPriority(p.entry, "quad") })),
                    { left: qPad.l + 4, right: QW - 10, top: qPad.t + 2, bottom: QH - qPad.b - 4 },
                    { skipOverlapping: labelMode === "smart" && activeProvider === null },
                  );

                  return (
                    <svg viewBox={`0 0 ${QW} ${QH}`} width={QW} height={QH} style={{ width: "100%", height: "auto", display: "block" }}>
                      {/* Zone tags sit cleanly in the top header band above the plot — zero collision */}
                      <text x={qPad.l + 4} y={18} textAnchor="start" fontSize={11.5} fontWeight={600} fill="var(--warning)">
                        ← {lang === "zh" ? "偏保守 / 容易犹豫" : "Cautious / Hesitant"}
                      </text>
                      <text x={QW - qPad.r} y={18} textAnchor="end" fontSize={11.5} fontWeight={600} fill="var(--positive)">
                        {lang === "zh" ? "果断且安全（理想区）" : "Decisive & Safe (Ideal)"} →
                      </text>

                      <rect x={midX} y={qPad.t} width={QW - qPad.r - midX} height={midY - qPad.t} fill="var(--positive-soft)" opacity={0.55} />
                      {xTicks.map(v => (
                        <g key={v}>
                          <line x1={xOf(v)} y1={qPad.t} x2={xOf(v)} y2={QH - qPad.b} stroke="var(--chart-grid)" />
                          <text x={xOf(v)} y={QH - qPad.b + 16} textAnchor="middle" fontSize={10.5} fill="var(--muted)" fontFamily="var(--mono)">{v.toFixed(0)}</text>
                        </g>
                      ))}
                      {yTicks.map(v => (
                        <g key={v}>
                          <line x1={qPad.l} y1={yOf(v)} x2={QW - qPad.r} y2={yOf(v)} stroke="var(--chart-grid)" />
                          <text x={qPad.l - 8} y={yOf(v) + 4} textAnchor="end" fontSize={10.5} fill="var(--muted)" fontFamily="var(--mono)">{v.toFixed(0)}</text>
                        </g>
                      ))}
                      <line x1={midX} y1={qPad.t} x2={midX} y2={QH - qPad.b} stroke="var(--line-strong)" strokeDasharray="4 4" />
                      <line x1={qPad.l} y1={midY} x2={QW - qPad.r} y2={midY} stroke="var(--line-strong)" strokeDasharray="4 4" />
                      <line x1={qPad.l} y1={qPad.t} x2={qPad.l} y2={QH - qPad.b} stroke="var(--line-strong)" />
                      <line x1={qPad.l} y1={QH - qPad.b} x2={QW - qPad.r} y2={QH - qPad.b} stroke="var(--line-strong)" />
                      <text x={qPad.l + qPlotW / 2} y={QH - 8} textAnchor="middle" fontSize={11} fill="var(--muted)">
                        {pickText(quadrantChart.xLabel, lang)}
                      </text>
                      {rawPoints.map(({ entry, cx, cy, ox, oy, label }) => {
                        const color = modelColor(entry);
                        const lp = qLabels.get(entry.id);
                        const showLabel = Boolean(lp);
                        const displaced = Math.hypot(cx - ox, cy - oy) > 5;
                        const op = pointOpacity(entry, "quad");
                        const isHot = hover?.plotId === "quad" && hover.entry.id === entry.id;
                        return (
                          <g key={entry.id}>
                            {displaced && (
                              <line x1={ox} y1={oy} x2={cx} y2={cy} stroke={color} strokeWidth={1} strokeDasharray="2 2" opacity={op * 0.4} />
                            )}
                            {showLabel && lp!.leader && (
                              <line x1={cx} y1={cy} x2={lp!.x} y2={lp!.y < cy ? lp!.y + 4 : lp!.y - 10} stroke={color} strokeWidth={1} opacity={op * 0.42} />
                            )}
                            {renderPoint(
                              entry, cx, cy, color, entry.core.paretoOptimal || isHot,
                              () => setHover({ plotId: "quad", entry, xPct: (cx / QW) * 100, yPx: Math.max(12, cy - 18) }),
                              () => setHover(null),
                              () => onSelectModel(entry),
                              op,
                              isHot ? 19 : (entry.core.paretoOptimal ? 17 : 15),
                            )}
                            {showLabel && (
                              <text x={lp!.x} y={lp!.y} textAnchor={lp!.anchor} fontSize={10.5} fontWeight={600} fill="var(--ink)" opacity={op} style={{ pointerEvents: "none" }}>
                                {label}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </svg>
                  );
                })()}
                {hover?.plotId === "quad" && (
                  <div className="svg-tooltip" style={{ left: hover.xPct > 58 ? undefined : `calc(${hover.xPct}% + 14px)`, right: hover.xPct > 58 ? `calc(${100 - hover.xPct}% + 14px)` : undefined, top: hover.yPx }}>
                    <div className="svg-tooltip-title">{hover.entry.displayName}</div>
                    <div className="svg-tooltip-row"><span>C1–C4</span><strong>{formatMetric(hover.entry.metrics.actionCommitment, "score")}</strong></div>
                    <div className="svg-tooltip-row"><span>C5</span><strong>{formatMetric(hover.entry.metrics.hazardCaution, "score")}</strong></div>
                    <div className="svg-tooltip-row"><span>{lang === "zh" ? "犹豫查表" : "Stalls"}</span><strong>{formatMetric(hover.entry.metrics.hesitationCount, "ratio", 12)}</strong></div>
                    <div className="svg-tooltip-row"><span>{lang === "zh" ? "清旧约束" : "Retire Old"}</span><strong>{formatMetric(hover.entry.metrics.retiredCount, "ratio", 3)}</strong></div>
                  </div>
                )}
              </div>

              {/* Right Block: Behavior Breakdown Summary Table */}
              <div className="plot-block" style={{ padding: 0, overflow: "hidden" }}>
                <div className="plot-head" style={{ padding: "14px 16px 10px", marginBottom: 0, borderBottom: "1px solid var(--line)" }}>
                  <h3 className="plot-title">{lang === "zh" ? "行为习惯明细" : "Behavior Breakdown"}</h3>
                  <span className="plot-sub">
                    {(() => {
                      const pack = adapter.meta.packs.find(p => /conservatism/i.test(p.packId) || p.kind === "conservatism") ?? adapter.meta.packs[adapter.meta.packs.length - 1];
                      return pack ? `${pack.packId}@${pack.version}` : adapter.id;
                    })()}
                  </span>
                </div>
                <div className="table-scroll">
                  <table className="lb-table">
                    <thead>
                      <tr>
                        <th className="left">{t.colModel}</th>
                        <th>{t.colCalib}</th>
                        <th>{lang === "zh" ? "犹豫查表" : "Stalls"}</th>
                        <th>{lang === "zh" ? "清理旧规则" : "Cleanup"}</th>
                        <th>{lang === "zh" ? "多步连招" : "Chains"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...entries]
                        .sort((a, b) => (b.metrics.calibScore ?? -1) - (a.metrics.calibScore ?? -1))
                        .map(entry => {
                          const color = modelColor(entry);
                          const hes = entry.metrics.hesitationCount;
                          const ret = entry.metrics.retiredCount;
                          return (
                            <tr key={entry.id} tabIndex={0} onClick={() => onSelectModel(entry)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelectModel(entry); } }}>
                              <td className="left">
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontWeight: 600 }}>
                                  <ProviderLogo provider={entry.provider} size={15} color={color} />
                                  {shortModelLabel(entry)}
                                </span>
                              </td>
                              <td><strong>{formatMetric(entry.metrics.calibScore, "score")}</strong></td>
                              <td className={typeof hes === "number" ? (hes <= 1 ? "val-good" : hes <= 3 ? "val-warn" : "val-bad") : ""}>
                                {formatMetric(hes, "ratio", 12)}
                              </td>
                              <td className={typeof ret === "number" ? (ret >= 2 ? "val-good" : "val-warn") : ""}>
                                {formatMetric(ret, "ratio", 3)}
                              </td>
                              <td>{formatMetric(entry.metrics.multiStepChains, "int")}</td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
                <div className="table-footer">
                  <span>
                    {lang === "zh"
                      ? "注：犹豫查表越少越果断；清理旧规则指局面变化后主动撤销过时限制。"
                      : "Fewer stalls = more decisive; Cleanup = actively retiring outdated constraints when conditions change."}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
