import { useMemo, useState } from "react";
import { dict, pickText } from "../i18n";
import type { AdapterDataset, Lang, ModelEntry } from "../types";
import { formatLatencySec, formatMetric, modelColor, shortModelLabel } from "../utils/format";
import { ProviderLogo, ProviderSvgGlyph } from "./ProviderLogo";

interface ChartsSectionProps {
  adapter: AdapterDataset;
  entries: ModelEntry[];
  lang: Lang;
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
) {
  return (
    <g
      tabIndex={0}
      role="button"
      aria-label={`${entry.displayName}: ${entry.core.compositeScore.toFixed(2)}`}
      style={{ cursor: "pointer", outline: "none" }}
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
        <circle cx={cx} cy={cy} r={13} fill={color} fillOpacity={0.12} stroke={color} strokeOpacity={0.32} strokeWidth={1} />
      )}
      <ProviderSvgGlyph provider={entry.provider} cx={cx} cy={cy} size={18} color={color} />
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
  points: Array<{ id: string; cx: number; cy: number; label: string }>,
  bounds: { left: number; right: number; top: number; bottom: number },
) {
  type Box = { x0: number; y0: number; x1: number; y1: number };
  const placements = new Map<string, { x: number; y: number; anchor: "start" | "middle" | "end"; leader: boolean }>();
  const placedBoxes: Box[] = [];
  const glyphBoxes: Box[] = points.map(p => ({ x0: p.cx - 12, y0: p.cy - 12, x1: p.cx + 12, y1: p.cy + 12 }));

  const overlapArea = (a: Box, b: Box) => {
    const ox = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
    const oy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
    return ox * oy;
  };

  const ordered = [...points].sort((a, b) => a.cy - b.cy || a.cx - b.cx);
  for (const p of ordered) {
    const w = p.label.length * 6.0 + 6;
    const h = 13;
    const candidates: Array<{ x: number; y: number; anchor: "start" | "middle" | "end"; leader: boolean; bias: number }> = [
      { x: p.cx, y: p.cy - 15, anchor: "middle", leader: false, bias: 0 },
      { x: p.cx, y: p.cy + 24, anchor: "middle", leader: false, bias: 2 },
      { x: p.cx + 15, y: p.cy + 3, anchor: "start", leader: false, bias: 4 },
      { x: p.cx - 15, y: p.cy + 3, anchor: "end", leader: false, bias: 4 },
      { x: p.cx + 14, y: p.cy - 14, anchor: "start", leader: false, bias: 7 },
      { x: p.cx - 14, y: p.cy - 14, anchor: "end", leader: false, bias: 7 },
      { x: p.cx + 14, y: p.cy + 24, anchor: "start", leader: false, bias: 9 },
      { x: p.cx - 14, y: p.cy + 24, anchor: "end", leader: false, bias: 9 },
      { x: p.cx, y: p.cy - 27, anchor: "middle", leader: true, bias: 18 },
      { x: p.cx, y: p.cy + 36, anchor: "middle", leader: true, bias: 18 },
    ];

    let best = candidates[0]!;
    let bestBox: Box = { x0: p.cx - w / 2, y0: p.cy - 25, x1: p.cx + w / 2, y1: p.cy - 12 };
    let bestCost = Number.POSITIVE_INFINITY;

    for (const c of candidates) {
      const x0 = c.anchor === "middle" ? c.x - w / 2 : c.anchor === "start" ? c.x : c.x - w;
      const box: Box = { x0, y0: c.y - h + 2, x1: x0 + w, y1: c.y + 2 };
      let cost = c.bias;
      if (box.x0 < bounds.left) cost += (bounds.left - box.x0) * 140;
      if (box.x1 > bounds.right) cost += (box.x1 - bounds.right) * 140;
      if (box.y0 < bounds.top) cost += (bounds.top - box.y0) * 140;
      if (box.y1 > bounds.bottom) cost += (box.y1 - bounds.bottom) * 140;
      for (const gb of glyphBoxes) cost += overlapArea(box, gb) * 28;
      for (const pb of placedBoxes) cost += overlapArea(box, pb) * 45;
      if (cost < bestCost) {
        bestCost = cost;
        best = c;
        bestBox = box;
      }
    }
    placedBoxes.push(bestBox);
    placements.set(p.id, { x: best.x, y: best.y, anchor: best.anchor, leader: best.leader });
  }
  return placements;
}

export function ChartsSection({ adapter, entries, lang, onSelectModel }: ChartsSectionProps) {
  const t = dict[lang];
  const [latencyMetric, setLatencyMetric] = useState<"p90" | "p50">("p90");
  const [hover, setHover] = useState<HoverState | null>(null);

  const W = 580;
  const H = 300;
  const pad = { l: 52, r: 24, t: 26, b: 40 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;

  const scoreBounds = useMemo(() => {
    if (entries.length === 0) return { minY: 0, maxY: 100 };
    const scores = entries.map(e => e.core.compositeScore);
    const lo = Math.min(...scores);
    const hi = Math.max(...scores);
    const span = Math.max(1.2, hi - lo);
    const minY = Math.max(0, Math.floor((lo - span * 0.28) * 5) / 5);
    const maxY = Math.min(100, Math.ceil((hi + span * 0.30) * 5) / 5);
    return { minY, maxY: maxY > minY ? maxY : minY + 1 };
  }, [entries]);

  const costBounds = useMemo(() => {
    const costs = entries.length ? entries.map(e => Math.max(0.05, e.core.replayHourlyUsd)) : [1, 50];
    const minLog = Math.log10(Math.min(...costs) * 0.65);
    const maxLog = Math.log10(Math.max(...costs) * 1.6);
    return { minLog, maxLog: maxLog > minLog ? maxLog : minLog + 1, ...scoreBounds };
  }, [entries, scoreBounds]);

  const latBounds = useMemo(() => {
    const vals = entries.length
      ? entries.map(e => (latencyMetric === "p90" ? e.core.latencyP90Ms : e.core.latencyP50Ms))
      : [1000, 5000];
    const minX = Math.max(0, Math.floor((Math.min(...vals) - 400) / 500) * 500);
    const maxX = Math.ceil((Math.max(...vals) + 600) / 500) * 500;
    return { minX, maxX: maxX > minX ? maxX : minX + 1000, ...scoreBounds };
  }, [entries, latencyMetric, scoreBounds]);

  const quadrantChart = adapter.customCharts.find(c => c.type === "quadrant");
  const providersInChart = useMemo(() => [...new Set(entries.map(e => e.provider))], [entries]);

  if (entries.length === 0) {
    return (
      <section className="page-band alt" id="charts">
        <div className="container" style={{ textAlign: "center", color: "var(--muted)", padding: "48px 28px" }}>
          {t.noMatchingModels}
        </div>
      </section>
    );
  }

  const maxHourlyUsd = Math.max(...entries.map(e => e.core.replayHourlyMaxUsd), 1);
  const maxLatencyMs = Math.max(...entries.map(e => e.core.latencyP90Ms), 4000);
  const maxSteh = Math.max(...entries.map(e => e.core.stehMPerHr), 10);

  return (
    <>
      {/* Band 2: Dual Frontier Scatter Plots (Price-Quality + Speed-Quality Side-by-Side) */}
      <section className="page-band alt" id="frontiers">
        <div className="container">
          <div className="sec-head">
            <div>
              <div className="sec-kicker">01 · {lang === "zh" ? "帕累托前沿" : "FRONTIER ANALYSIS"}</div>
              <h2 className="sec-title">{lang === "zh" ? "质量、成本与响应速度权衡" : "Quality vs. Cost & Speed Trade-offs"}</h2>
              <p className="sec-desc">
                {lang === "zh"
                  ? "同时对比小时运行成本与端到端延迟。左上角为更优方向；点击任意模型点可打开完整评测明细。"
                  : "Compare hourly operating cost and end-to-end latency side by side. Top-left is better; click any point to inspect full details."}
              </p>
            </div>
            <div className="legend-items">
              {providersInChart.map(prov => (
                <span key={prov} className="legend-item">
                  <ProviderLogo
                    provider={prov}
                    size={15}
                    color={
                      /deepseek/i.test(prov) ? "var(--gold)"
                        : /anthropic/i.test(prov) ? "#0D9488"
                          : /google|gemini/i.test(prov) ? "#2563EB"
                            : "var(--accent)"
                    }
                  />
                  {prov}
                </span>
              ))}
            </div>
          </div>

          <div className="plot-grid-2">
            {/* Plot 1: Score vs Hourly Cost */}
            <div className="plot-block">
              <div className="plot-head">
                <h3 className="plot-title">{t.chartTabCost}</h3>
                <span className="plot-sub">{lang === "zh" ? "对数小时成本 · 虚线为帕累托前沿" : "Log $/hr · dashed = Pareto frontier"}</span>
              </div>
              {(() => {
                const { minLog, maxLog, minY, maxY } = costBounds;
                const xOf = (usd: number) => pad.l + ((Math.log10(Math.max(0.05, usd)) - minLog) / (maxLog - minLog)) * plotW;
                const yOf = (score: number) => pad.t + ((maxY - score) / (maxY - minY)) * plotH;
                const yTicks = linearTicks(minY, maxY, 4);
                const xTicks = [0.5, 1, 2, 5, 10, 20, 50, 100].filter(v => Math.log10(v) >= minLog && Math.log10(v) <= maxLog);
                const frontier = entries
                  .filter(e => e.core.paretoOptimal)
                  .sort((a, b) => a.core.replayHourlyUsd - b.core.replayHourlyUsd)
                  .map(e => `${xOf(e.core.replayHourlyUsd).toFixed(1)},${yOf(e.core.compositeScore).toFixed(1)}`)
                  .join(" ");
                const coords = entries.map(e => ({
                  id: e.id,
                  cx: xOf(e.core.replayHourlyUsd),
                  cy: yOf(e.core.compositeScore),
                  label: compactChartLabel(e),
                }));
                const labels = placeScatterLabels(coords, { left: pad.l + 2, right: W - 6, top: 8, bottom: H - pad.b - 2 });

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
                    {frontier && (
                      <polyline points={frontier} fill="none" stroke="var(--accent)" strokeWidth={1.7} strokeDasharray="5 4" opacity={0.75} />
                    )}
                    {entries.map(entry => {
                      const cx = xOf(entry.core.replayHourlyUsd);
                      const cy = yOf(entry.core.compositeScore);
                      const color = modelColor(entry);
                      const lp = labels.get(entry.id) ?? { x: cx, y: cy - 15, anchor: "middle" as const, leader: false };
                      return (
                        <g key={entry.id}>
                          {lp.leader && (
                            <line x1={cx} y1={cy} x2={lp.x} y2={lp.y < cy ? lp.y + 4 : lp.y - 10} stroke={color} strokeWidth={1} opacity={0.45} />
                          )}
                          {renderPoint(
                            entry, cx, cy, color, entry.core.paretoOptimal,
                            () => setHover({ plotId: "cost", entry, xPct: (cx / W) * 100, yPx: Math.max(12, cy - 18) }),
                            () => setHover(null),
                            () => onSelectModel(entry),
                          )}
                          <text x={lp.x} y={lp.y} textAnchor={lp.anchor} fontSize={10.5} fontWeight={600} fill="var(--ink)" style={{ pointerEvents: "none" }}>
                            {compactChartLabel(entry)}
                          </text>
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
                const { minX, maxX, minY, maxY } = latBounds;
                const xOf = (ms: number) => pad.l + ((ms - minX) / Math.max(1, maxX - minX)) * plotW;
                const yOf = (score: number) => pad.t + ((maxY - score) / (maxY - minY)) * plotH;
                const yTicks = linearTicks(minY, maxY, 4);
                const xTicks = linearTicks(minX, maxX, 4);
                const coords = entries.map(e => ({
                  id: e.id,
                  cx: xOf(latencyMetric === "p90" ? e.core.latencyP90Ms : e.core.latencyP50Ms),
                  cy: yOf(e.core.compositeScore),
                  label: compactChartLabel(e),
                }));
                const labels = placeScatterLabels(coords, { left: pad.l + 2, right: W - 6, top: 8, bottom: H - pad.b - 2 });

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
                        <text x={xOf(v)} y={H - pad.b + 16} textAnchor="middle" fontSize={10.5} fill="var(--muted)" fontFamily="var(--mono)">{(v / 1000).toFixed(1)}s</text>
                      </g>
                    ))}
                    <line x1={pad.l} y1={pad.t} x2={pad.l} y2={H - pad.b} stroke="var(--line-strong)" />
                    <line x1={pad.l} y1={H - pad.b} x2={W - pad.r} y2={H - pad.b} stroke="var(--line-strong)" />
                    <text x={pad.l + plotW / 2} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--muted)">
                      {latencyMetric === "p90" ? t.latencyP90 : t.latencyP50} (s)
                    </text>
                    {entries.map(entry => {
                      const ms = latencyMetric === "p90" ? entry.core.latencyP90Ms : entry.core.latencyP50Ms;
                      const cx = xOf(ms);
                      const cy = yOf(entry.core.compositeScore);
                      const color = modelColor(entry);
                      const lp = labels.get(entry.id) ?? { x: cx, y: cy - 15, anchor: "middle" as const, leader: false };
                      return (
                        <g key={entry.id}>
                          {lp.leader && (
                            <line x1={cx} y1={cy} x2={lp.x} y2={lp.y < cy ? lp.y + 4 : lp.y - 10} stroke={color} strokeWidth={1} opacity={0.45} />
                          )}
                          {renderPoint(
                            entry, cx, cy, color, true,
                            () => setHover({ plotId: "lat", entry, xPct: (cx / W) * 100, yPx: Math.max(12, cy - 18) }),
                            () => setHover(null),
                            () => onSelectModel(entry),
                          )}
                          <text x={lp.x} y={lp.y} textAnchor={lp.anchor} fontSize={10.5} fontWeight={600} fill="var(--ink)" style={{ pointerEvents: "none" }}>
                            {compactChartLabel(entry)}
                          </text>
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
            </div>
          </div>
        </div>
      </section>

      {/* Band 3: AA-Style 3-Column Economic & Speed Bar Gallery */}
      <section className="page-band" id="economics">
        <div className="container">
          <div className="sec-head">
            <div>
              <div className="sec-kicker">02 · {lang === "zh" ? "经济性、延迟与游玩效能" : "ECONOMICS, LATENCY & GAMEPLAY EFFICIENCY"}</div>
              <h2 className="sec-title">{lang === "zh" ? "成本区间、响应速度、有效步速与 Token 开销" : "Cost Range, Latency, Action Throughput & Token Overhead"}</h2>
              <p className="sec-desc">
                {lang === "zh"
                  ? "上排基于 2×30 独立串行回放实测费用、延迟与缓存；下排基于相同 60 条游戏决策帧统计真实单位动作成本、思考税与同题 Tokenizer 膨胀倍数。"
                  : "Top row measures isolated 2×30 sequential replay economics and cache; bottom row measures real action cost, reasoning tax, and prompt tokenizer efficiency across the same 60 gameplay turns."}
              </p>
            </div>
          </div>

          <div className="plot-grid-3">
            {/* Bar Card 1: Hourly Cost (Sorted cheapest first) */}
            <div className="plot-block">
              <div className="plot-head">
                <h3 className="plot-title">{lang === "zh" ? "持续运行小时成本（$/h）" : "Replay Hourly Cost ($/hr)"}</h3>
                <span className="plot-sub">{lang === "zh" ? "越低越省" : "Lower is cheaper"}</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {[...entries].sort((a, b) => a.core.replayHourlyUsd - b.core.replayHourlyUsd).map(entry => {
                  const color = modelColor(entry);
                  const wPct = Math.max(4, (Math.log10(entry.core.replayHourlyUsd + 1) / Math.log10(maxHourlyUsd + 1)) * 100);
                  return (
                    <div key={entry.id} tabIndex={0} role="button" onClick={() => onSelectModel(entry)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelectModel(entry); } }} style={{ cursor: "pointer" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                        <span style={{ fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <ProviderLogo provider={entry.provider} size={14} color={color} />
                          {shortModelLabel(entry)}
                        </span>
                        <span style={{ fontFamily: "var(--mono)" }}>
                          <strong>${entry.core.replayHourlyUsd.toFixed(2)}</strong>
                          <span style={{ color: "var(--muted)", fontSize: 11 }}> (${entry.core.replayHourlyMinUsd.toFixed(1)}–{entry.core.replayHourlyMaxUsd.toFixed(1)})</span>
                        </span>
                      </div>
                      <div style={{ height: 8, background: "var(--fill)", borderRadius: 4, overflow: "hidden" }}>
                        <div style={{ width: `${wPct}%`, height: "100%", background: color, borderRadius: 4 }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bar Card 2: Latency P50 & P90 (Sorted fastest P90 first) */}
            <div className="plot-block">
              <div className="plot-head">
                <h3 className="plot-title">{lang === "zh" ? "端到端延迟 P50 / P90" : "Latency P50 & P90"}</h3>
                <span className="plot-sub">{lang === "zh" ? "越短越快" : "Lower is faster"}</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
                {[...entries].sort((a, b) => a.core.latencyP90Ms - b.core.latencyP90Ms).map(entry => {
                  const color = modelColor(entry);
                  return (
                    <div key={entry.id} tabIndex={0} role="button" onClick={() => onSelectModel(entry)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelectModel(entry); } }} style={{ cursor: "pointer" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                        <span style={{ fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <ProviderLogo provider={entry.provider} size={14} color={color} />
                          {shortModelLabel(entry)}
                        </span>
                        <span style={{ fontFamily: "var(--mono)" }}>
                          <strong>{formatLatencySec(entry.core.latencyP50Ms)}</strong>
                          <span style={{ color: "var(--muted)" }}> / {formatLatencySec(entry.core.latencyP90Ms)}</span>
                        </span>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                        <div style={{ height: 6, background: "var(--fill)", borderRadius: 3, overflow: "hidden" }}>
                          <div style={{ width: `${(entry.core.latencyP50Ms / maxLatencyMs) * 100}%`, height: "100%", background: color, borderRadius: 3 }} />
                        </div>
                        <div style={{ height: 5, background: "var(--fill)", borderRadius: 3, overflow: "hidden" }}>
                          <div style={{ width: `${(entry.core.latencyP90Ms / maxLatencyMs) * 100}%`, height: "100%", background: color, opacity: 0.38, borderRadius: 3 }} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bar Card 3: Cache Hit & STEH */}
            <div className="plot-block">
              <div className="plot-head">
                <h3 className="plot-title">{lang === "zh" ? "稳态缓存命中率 & STEH" : "Steady Cache Hit & STEH"}</h3>
                <span className="plot-sub">{lang === "zh" ? "含每轮新增写缓存" : "With cache write/turn"}</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
                {[...entries].sort((a, b) => b.core.replayCacheHitRate - a.core.replayCacheHitRate).map(entry => {
                  const color = modelColor(entry);
                  return (
                    <div key={entry.id} tabIndex={0} role="button" onClick={() => onSelectModel(entry)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelectModel(entry); } }} style={{ cursor: "pointer" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                        <span style={{ fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <ProviderLogo provider={entry.provider} size={14} color={color} />
                          {shortModelLabel(entry)}
                        </span>
                        <span style={{ fontFamily: "var(--mono)" }}>
                          <strong>{entry.core.replayCacheHitRate.toFixed(1)}%</strong>
                          <span style={{ color: "var(--muted)", fontSize: 11 }}> · {entry.core.steadyWriteK.toFixed(1)}k wr · {entry.core.stehMPerHr.toFixed(1)}M/h</span>
                        </span>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                        <div style={{ height: 6, background: "var(--fill)", borderRadius: 3, overflow: "hidden" }}>
                          <div style={{ width: `${entry.core.replayCacheHitRate}%`, height: "100%", background: color, borderRadius: 3 }} />
                        </div>
                        <div style={{ height: 5, background: "var(--fill)", borderRadius: 3, overflow: "hidden" }}>
                          <div style={{ width: `${(entry.core.stehMPerHr / maxSteh) * 100}%`, height: "100%", background: "var(--sky)", opacity: 0.6, borderRadius: 3 }} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Row 2: Zero-cost LLM-under-Game-Adapter Gameplay Efficiency */}
          {entries.some(e => typeof e.metrics.usdPer100OkActions === "number") && (() => {
            const actionEntries = entries.filter(e => typeof e.metrics.usdPer100OkActions === "number");
            const maxUsd100 = Math.max(...actionEntries.map(e => Number(e.metrics.usdPer100OkActions ?? 0)), 1);
            const maxStepsMin = Math.max(...actionEntries.map(e => Number(e.metrics.actionStepsPerMin ?? 0)), 1);
            const reasoningEntries = entries.filter(e => typeof e.metrics.reasoningSharePct === "number");
            const tokEntries = entries.filter(e => typeof e.metrics.promptTokenRatio === "number");
            const maxTokRatio = Math.max(...tokEntries.map(e => Number(e.metrics.promptTokenRatio ?? 1)), 1.5);
            return (
              <div className="plot-grid-3" style={{ marginTop: 16 }}>
                {/* Bar Card 4: Cost per 100 Valid Actions & Action Steps/Min */}
                <div className="plot-block">
                  <div className="plot-head">
                    <h3 className="plot-title">{lang === "zh" ? "每百次有效动作成本 & 步速" : "Cost / 100 Actions & Steps/Min"}</h3>
                    <span className="plot-sub">{lang === "zh" ? "按单百动作成本升序" : "Cheapest per 100 actions"}</span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
                    {[...actionEntries].sort((a, b) => Number(a.metrics.usdPer100OkActions) - Number(b.metrics.usdPer100OkActions)).map(entry => {
                      const color = modelColor(entry);
                      const usd100 = Number(entry.metrics.usdPer100OkActions ?? 0);
                      const stepsMin = Number(entry.metrics.actionStepsPerMin ?? 0);
                      const wCost = Math.max(4, (Math.log10(usd100 + 1) / Math.log10(maxUsd100 + 1)) * 100);
                      const wSpeed = Math.max(4, (stepsMin / maxStepsMin) * 100);
                      return (
                        <div key={entry.id} tabIndex={0} role="button" onClick={() => onSelectModel(entry)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelectModel(entry); } }} style={{ cursor: "pointer" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                            <span style={{ fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6 }}>
                              <ProviderLogo provider={entry.provider} size={14} color={color} />
                              {shortModelLabel(entry)}
                            </span>
                            <span style={{ fontFamily: "var(--mono)" }}>
                              <strong>${usd100.toFixed(2)}</strong>
                              <span style={{ color: "var(--muted)", fontSize: 11 }}> · {stepsMin.toFixed(1)}/min</span>
                            </span>
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                            <div style={{ height: 6, background: "var(--fill)", borderRadius: 3, overflow: "hidden" }}>
                              <div style={{ width: `${wCost}%`, height: "100%", background: color, borderRadius: 3 }} />
                            </div>
                            <div style={{ height: 5, background: "var(--fill)", borderRadius: 3, overflow: "hidden" }}>
                              <div style={{ width: `${wSpeed}%`, height: "100%", background: "var(--positive)", opacity: 0.55, borderRadius: 3 }} />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Bar Card 5: Reasoning Token Overhead (Thinking Tax) */}
                <div className="plot-block">
                  <div className="plot-head">
                    <h3 className="plot-title">{lang === "zh" ? "思考税（思考 / 总输出）" : "Reasoning Tax (Thinking Share)"}</h3>
                    <span className="plot-sub">{lang === "zh" ? "越低越精炼" : "Lower = less overhead"}</span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
                    {[...reasoningEntries].sort((a, b) => Number(a.metrics.reasoningSharePct) - Number(b.metrics.reasoningSharePct)).map(entry => {
                      const color = modelColor(entry);
                      const pct = Number(entry.metrics.reasoningSharePct ?? 0);
                      const spt = Number(entry.metrics.stepsPerTurn ?? 0);
                      return (
                        <div key={entry.id} tabIndex={0} role="button" onClick={() => onSelectModel(entry)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelectModel(entry); } }} style={{ cursor: "pointer" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                            <span style={{ fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6 }}>
                              <ProviderLogo provider={entry.provider} size={14} color={color} />
                              {shortModelLabel(entry)}
                            </span>
                            <span style={{ fontFamily: "var(--mono)" }}>
                              <strong>{pct.toFixed(1)}%</strong>
                              <span style={{ color: "var(--muted)", fontSize: 11 }}> · {spt.toFixed(2)} {lang === "zh" ? "步/轮" : "st/t"}</span>
                            </span>
                          </div>
                          <div style={{ height: 8, background: "var(--fill)", borderRadius: 4, overflow: "hidden" }}>
                            <div style={{ width: `${Math.max(2, pct)}%`, height: "100%", background: color, borderRadius: 4 }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Bar Card 6: Same-Prompt Tokenizer Expansion */}
                <div className="plot-block">
                  <div className="plot-head">
                    <h3 className="plot-title">{lang === "zh" ? "同题 Tokenizer 编码开销" : "Prompt Tokenizer Efficiency"}</h3>
                    <span className="plot-sub">{lang === "zh" ? "相同 60 帧观测" : "Same 60 observations"}</span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
                    {[...tokEntries].sort((a, b) => Number(a.metrics.promptTokenRatio) - Number(b.metrics.promptTokenRatio)).map(entry => {
                      const color = modelColor(entry);
                      const ratio = Number(entry.metrics.promptTokenRatio ?? 1);
                      const avgK = Number(entry.metrics.avgPromptInputK ?? 0);
                      return (
                        <div key={entry.id} tabIndex={0} role="button" onClick={() => onSelectModel(entry)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelectModel(entry); } }} style={{ cursor: "pointer" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                            <span style={{ fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6 }}>
                              <ProviderLogo provider={entry.provider} size={14} color={color} />
                              {shortModelLabel(entry)}
                            </span>
                            <span style={{ fontFamily: "var(--mono)" }}>
                              <strong>{ratio.toFixed(2)}×</strong>
                              <span style={{ color: "var(--muted)", fontSize: 11 }}> ({avgK.toFixed(1)}k)</span>
                            </span>
                          </div>
                          <div style={{ height: 8, background: "var(--fill)", borderRadius: 4, overflow: "hidden" }}>
                            <div style={{ width: `${Math.max(8, (ratio / maxTokRatio) * 100)}%`, height: "100%", background: color, borderRadius: 4 }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      </section>

      {/* Band 4: Adapter Custom Deep-Dive (Conservatism Quadrant + Behavioral Profile) */}
      {quadrantChart && (
        <section className="page-band alt" id="conservatism">
          <div className="container">
            <div className="sec-head">
              <div>
                <div className="sec-kicker">03 · {lang === "zh" ? "行为与风险校准" : "BEHAVIORAL CALIBRATION"}</div>
                <h2 className="sec-title">{pickText(quadrantChart.label, lang)}</h2>
                <p className="sec-desc">
                  {lang === "zh"
                    ? "检验模型是否在安全探索场景陷入只读查表/微 Stage 早退（C1–C4），同时能否在真实致命危险下及时避险（C5）。"
                    : "Measures whether models avoid read-only lookup stalls in safe exploration (C1–C4) while staying cautious under genuine lethal hazards (C5)."}
                </p>
              </div>
            </div>

            <div className="plot-grid-2">
              <div className="plot-block">
                <div className="plot-head">
                  <h3 className="plot-title">{lang === "zh" ? "行动力 × 防护力象限图" : "Action Commitment vs. Hazard Caution"}</h3>
                  <span className="plot-sub">{lang === "zh" ? "右上角 = 均衡最优" : "Top-right = calibrated"}</span>
                </div>
                {(() => {
                  const valid = entries.filter(e => typeof e.metrics[quadrantChart.xKey] === "number" && typeof e.metrics[quadrantChart.yKey] === "number");
                  const xs = valid.map(e => Number(e.metrics[quadrantChart.xKey]));
                  const ys = valid.map(e => Number(e.metrics[quadrantChart.yKey]));
                  const minX = xs.length ? Math.max(0, Math.floor((Math.min(...xs) - 6) / 5) * 5) : 0;
                  const maxX = xs.length ? Math.min(104, Math.ceil((Math.max(...xs) + 5) / 5) * 5) : 100;
                  const minY = ys.length ? Math.max(0, Math.floor((Math.min(...ys) - 5) / 5) * 5) : 0;
                  const maxY = ys.length ? Math.min(104, Math.ceil((Math.max(...ys) + 4) / 5) * 5) : 100;
                  const xOf = (v: number) => pad.l + ((v - minX) / Math.max(1, maxX - minX)) * plotW;
                  const yOf = (v: number) => pad.t + ((maxY - v) / Math.max(1, maxY - minY)) * plotH;
                  const midX = xOf((minX + maxX) / 2);
                  const midY = yOf((minY + maxY) / 2);
                  const xTicks = linearTicks(minX, Math.min(100, maxX), 4);
                  const yTicks = linearTicks(minY, Math.min(100, maxY), 4);

                  return (
                    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ width: "100%", height: "auto", display: "block" }}>
                      <rect x={midX} y={pad.t} width={W - pad.r - midX} height={midY - pad.t} fill="var(--positive-soft)" opacity={0.6} />
                      {xTicks.map(v => (
                        <g key={v}>
                          <line x1={xOf(v)} y1={pad.t} x2={xOf(v)} y2={H - pad.b} stroke="var(--chart-grid)" />
                          <text x={xOf(v)} y={H - pad.b + 16} textAnchor="middle" fontSize={10.5} fill="var(--muted)" fontFamily="var(--mono)">{v.toFixed(0)}</text>
                        </g>
                      ))}
                      {yTicks.map(v => (
                        <g key={v}>
                          <line x1={pad.l} y1={yOf(v)} x2={W - pad.r} y2={yOf(v)} stroke="var(--chart-grid)" />
                          <text x={pad.l - 8} y={yOf(v) + 4} textAnchor="end" fontSize={10.5} fill="var(--muted)" fontFamily="var(--mono)">{v.toFixed(0)}</text>
                        </g>
                      ))}
                      <line x1={midX} y1={pad.t} x2={midX} y2={H - pad.b} stroke="var(--line-strong)" strokeDasharray="4 4" />
                      <line x1={pad.l} y1={midY} x2={W - pad.r} y2={midY} stroke="var(--line-strong)" strokeDasharray="4 4" />
                      <line x1={pad.l} y1={pad.t} x2={pad.l} y2={H - pad.b} stroke="var(--line-strong)" />
                      <line x1={pad.l} y1={H - pad.b} x2={W - pad.r} y2={H - pad.b} stroke="var(--line-strong)" />
                      <text x={W - pad.r - 6} y={pad.t + 15} textAnchor="end" fontSize={10.5} fontWeight={600} fill="var(--positive)">
                        {lang === "zh" ? "均衡最优区" : "Balanced Zone"}
                      </text>
                      <text x={pad.l + 6} y={pad.t + 15} textAnchor="start" fontSize={10.5} fill="var(--warning)">
                        {lang === "zh" ? "偏保守 / 犹豫区" : "Cautious / Hesitant"}
                      </text>
                      <text x={pad.l + plotW / 2} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--muted)">
                        {pickText(quadrantChart.xLabel, lang)}
                      </text>
                      {(() => {
                        const qPoints = valid.map((entry, idx) => {
                          const xv = Number(entry.metrics[quadrantChart.xKey]);
                          const yv = Number(entry.metrics[quadrantChart.yKey]);
                          const overlapIdx = valid.slice(0, idx).filter(o => o.metrics[quadrantChart.xKey] === xv && o.metrics[quadrantChart.yKey] === yv).length;
                          const cx = Math.min(W - pad.r - 6, xOf(xv) - (overlapIdx % 2 === 1 ? Math.ceil(overlapIdx / 2) * 18 : 0) + (overlapIdx > 0 && overlapIdx % 2 === 0 ? Math.ceil(overlapIdx / 2) * 18 : 0));
                          const cy = yOf(yv) + (overlapIdx >= 2 ? 12 : 0);
                          return { entry, id: entry.id, cx, cy, label: compactChartLabel(entry) };
                        });
                        const qLabels = placeScatterLabels(qPoints, { left: pad.l + 2, right: W - 6, top: 24, bottom: H - pad.b - 2 });
                        return qPoints.map(({ entry, cx, cy, label }) => {
                          const color = modelColor(entry);
                          const lp = qLabels.get(entry.id) ?? { x: cx, y: cy - 15, anchor: "middle" as const, leader: false };
                          return (
                            <g key={entry.id}>
                              {lp.leader && (
                                <line x1={cx} y1={cy} x2={lp.x} y2={lp.y < cy ? lp.y + 4 : lp.y - 10} stroke={color} strokeWidth={1} opacity={0.45} />
                              )}
                              {renderPoint(
                                entry, cx, cy, color, true,
                                () => setHover({ plotId: "quad", entry, xPct: (cx / W) * 100, yPx: Math.max(12, cy - 18) }),
                                () => setHover(null),
                                () => onSelectModel(entry),
                              )}
                              <text x={lp.x} y={lp.y} textAnchor={lp.anchor} fontSize={10.5} fontWeight={600} fill="var(--ink)" style={{ pointerEvents: "none" }}>
                                {label}
                              </text>
                            </g>
                          );
                        });
                      })()}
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

              {/* Right Block: Behavioral Discipline Summary Table */}
              <div className="plot-block" style={{ padding: 0, overflow: "hidden" }}>
                <div className="plot-head" style={{ padding: "14px 16px 10px", marginBottom: 0, borderBottom: "1px solid var(--line)" }}>
                  <h3 className="plot-title">{lang === "zh" ? "关键行为纪律拆解" : "Behavioral Discipline Breakdown"}</h3>
                  <span className="plot-sub">
                    {(() => {
                      const pack = adapter.meta.packs.find(p => p.kind === "conservatism") ?? adapter.meta.packs[adapter.meta.packs.length - 1];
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
                        <th>{lang === "zh" ? "清旧约束" : "Retire"}</th>
                        <th>{lang === "zh" ? "多步链" : "Chains"}</th>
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
                      ? "注：犹豫查表越低越果断；清旧约束体现 removeConstraintIds 主动治理能力。"
                      : "Lower lookup stalls = more decisive; Retire measures active removeConstraintIds cleanup."}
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
