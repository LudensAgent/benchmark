import { useEffect, useMemo, useState } from "react";
import { dict, pickText } from "../i18n";
import type { AdapterDataset, CustomChartDef, Lang, ModelEntry } from "../types";
import { formatLatencySec, modelColor, shortModelLabel } from "../utils/format";

interface ChartsSectionProps {
  adapter: AdapterDataset;
  entries: ModelEntry[];
  lang: Lang;
  onSelectModel: (entry: ModelEntry) => void;
}

type ChartTabId = "cost" | "latency" | "cache" | string;

interface HoverState {
  entry: ModelEntry;
  xPct: number;
  yPx: number;
}

function renderMarker(
  entry: ModelEntry,
  cx: number,
  cy: number,
  color: string,
  emphasized: boolean,
  onEnter: () => void,
  onLeave: () => void,
  onClick: () => void,
) {
  const isDeepSeek = /deepseek/i.test(entry.provider);
  const r = emphasized ? 7 : 6;
  return (
    <g
      key={entry.id}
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
      {emphasized && <circle cx={cx} cy={cy} r={13} fill={color} opacity={0.14} />}
      {isDeepSeek ? (
        <rect
          x={cx - r}
          y={cy - r}
          width={r * 2}
          height={r * 2}
          transform={`rotate(45 ${cx} ${cy})`}
          fill={color}
          stroke="var(--panel)"
          strokeWidth={2}
        />
      ) : (
        <circle cx={cx} cy={cy} r={r} fill={color} stroke="var(--panel)" strokeWidth={2} />
      )}
    </g>
  );
}

function linearTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return [min];
  const step = (max - min) / count;
  return Array.from({ length: count + 1 }, (_, i) => +(min + step * i).toFixed(1));
}

export function ChartsSection({ adapter, entries, lang, onSelectModel }: ChartsSectionProps) {
  const t = dict[lang];
  const [tab, setTab] = useState<ChartTabId>("cost");
  const [latencyMetric, setLatencyMetric] = useState<"p90" | "p50">("p90");
  const [hover, setHover] = useState<HoverState | null>(null);

  const customChart: CustomChartDef | undefined = useMemo(
    () => adapter.customCharts.find(c => c.id === tab),
    [adapter.customCharts, tab],
  );

  useEffect(() => {
    if (tab !== "cost" && tab !== "latency" && tab !== "cache" && !adapter.customCharts.some(c => c.id === tab)) {
      setTab("cost");
    }
    setHover(null);
  }, [adapter.id, adapter.customCharts, tab]);

  const providersInChart = useMemo(() => [...new Set(entries.map(e => e.provider))], [entries]);
  const totalCliffs = useMemo(() => entries.reduce((sum, e) => sum + e.core.cacheCliffs, 0), [entries]);
  const maxFallbackPct = useMemo(
    () => entries.reduce((max, e) => Math.max(max, e.core.flexFallbackRate), 0),
    [entries],
  );

  const W = 980;
  const H = 310;
  const pad = { l: 64, r: 34, t: 24, b: 44 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;

  const scoreBounds = useMemo(() => {
    if (entries.length === 0) return { minY: 0, maxY: 100 };
    const scores = entries.map(e => e.core.compositeScore);
    const lo = Math.min(...scores);
    const hi = Math.max(...scores);
    const span = Math.max(1.2, hi - lo);
    const minY = Math.max(0, Math.floor((lo - span * 0.25) * 5) / 5);
    const maxY = Math.min(100, Math.ceil((hi + span * 0.25) * 5) / 5);
    return { minY, maxY: maxY > minY ? maxY : minY + 1 };
  }, [entries]);

  const costBounds = useMemo(() => {
    const costs = entries.length ? entries.map(e => Math.max(0.05, e.core.replayHourlyUsd)) : [1, 50];
    const minLog = Math.log10(Math.min(...costs) * 0.65);
    const maxLog = Math.log10(Math.max(...costs) * 1.55);
    return { minLog, maxLog: maxLog > minLog ? maxLog : minLog + 1, ...scoreBounds };
  }, [entries, scoreBounds]);

  const latBounds = useMemo(() => {
    const vals = entries.length
      ? entries.map(e => (latencyMetric === "p90" ? e.core.latencyP90Ms : e.core.latencyP50Ms))
      : [1000, 5000];
    const minX = Math.max(0, Math.floor((Math.min(...vals) - 400) / 500) * 500);
    const maxX = Math.ceil((Math.max(...vals) + 500) / 500) * 500;
    return { minX, maxX: maxX > minX ? maxX : minX + 1000, ...scoreBounds };
  }, [entries, latencyMetric, scoreBounds]);

  const activeNote = tab === "cost"
    ? t.chartParetoNote
    : tab === "latency"
      ? t.chartLatencyNote
      : tab === "cache"
        ? t.chartCacheNote
        : t.chartQuadrantNote;

  return (
    <section className="surface" aria-label="Interactive benchmark charts">
      <div className="charts-header">
        <div className="seg-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "cost"} className={`seg-tab ${tab === "cost" ? "active" : ""}`} onClick={() => { setTab("cost"); setHover(null); }}>
            {t.chartTabCost}
          </button>
          <button type="button" role="tab" aria-selected={tab === "latency"} className={`seg-tab ${tab === "latency" ? "active" : ""}`} onClick={() => { setTab("latency"); setHover(null); }}>
            {t.chartTabLatency}
          </button>
          <button type="button" role="tab" aria-selected={tab === "cache"} className={`seg-tab ${tab === "cache" ? "active" : ""}`} onClick={() => { setTab("cache"); setHover(null); }}>
            {t.chartTabCache}
          </button>
          {adapter.customCharts.map(cc => (
            <button key={cc.id} type="button" role="tab" aria-selected={tab === cc.id} className={`seg-tab ${tab === cc.id ? "active" : ""}`} onClick={() => { setTab(cc.id); setHover(null); }}>
              {pickText(cc.label, lang)}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {tab === "latency" && (
            <div className="seg-tabs">
              <button type="button" className={`seg-tab ${latencyMetric === "p90" ? "active" : ""}`} onClick={() => setLatencyMetric("p90")}>
                {t.latencyP90}
              </button>
              <button type="button" className={`seg-tab ${latencyMetric === "p50" ? "active" : ""}`} onClick={() => setLatencyMetric("p50")}>
                {t.latencyP50}
              </button>
            </div>
          )}
          <span className="chart-note">{activeNote}</span>
        </div>
      </div>

      <div className="chart-body">
        {entries.length === 0 && (
          <div style={{ padding: "56px 16px", textAlign: "center", color: "var(--muted)", fontSize: 13 }}>
            {t.noMatchingModels}
          </div>
        )}

        {entries.length > 0 && tab === "cost" && (() => {
          const { minLog, maxLog, minY, maxY } = costBounds;
          const xOf = (usd: number) => pad.l + ((Math.log10(Math.max(0.05, usd)) - minLog) / (maxLog - minLog)) * plotW;
          const yOf = (score: number) => pad.t + ((maxY - score) / (maxY - minY)) * plotH;
          const yTicks = linearTicks(minY, maxY, 4);
          const xTicks = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200].filter(v => Math.log10(v) >= minLog && Math.log10(v) <= maxLog);
          const frontier = entries
            .filter(e => e.core.paretoOptimal)
            .sort((a, b) => a.core.replayHourlyUsd - b.core.replayHourlyUsd)
            .map(e => `${xOf(e.core.replayHourlyUsd).toFixed(1)},${yOf(e.core.compositeScore).toFixed(1)}`)
            .join(" ");

          return (
            <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ width: "100%", height: "auto", display: "block" }}>
              {yTicks.map(v => (
                <g key={v}>
                  <line x1={pad.l} y1={yOf(v)} x2={W - pad.r} y2={yOf(v)} stroke="var(--chart-grid)" />
                  <text x={pad.l - 10} y={yOf(v) + 4} textAnchor="end" fontSize={11} fill="var(--muted)" fontFamily="var(--mono)">{v.toFixed(1)}</text>
                </g>
              ))}
              {xTicks.map(v => (
                <g key={v}>
                  <line x1={xOf(v)} y1={pad.t} x2={xOf(v)} y2={H - pad.b} stroke="var(--chart-grid)" />
                  <text x={xOf(v)} y={H - pad.b + 18} textAnchor="middle" fontSize={11} fill="var(--muted)" fontFamily="var(--mono)">${v}/h</text>
                </g>
              ))}
              <line x1={pad.l} y1={pad.t} x2={pad.l} y2={H - pad.b} stroke="var(--line-strong)" />
              <line x1={pad.l} y1={H - pad.b} x2={W - pad.r} y2={H - pad.b} stroke="var(--line-strong)" />
              <text x={pad.l + plotW / 2} y={H - 6} textAnchor="middle" fontSize={11.5} fill="var(--muted)">
                {lang === "zh" ? "串行回放估算小时成本（USD/h，对数坐标）" : "Estimated Replay Hourly Cost (USD/hr, log scale)"}
              </text>
              <text x={18} y={pad.t + plotH / 2} textAnchor="middle" fontSize={11.5} fill="var(--muted)" transform={`rotate(-90 18 ${pad.t + plotH / 2})`}>
                {t.colComposite}
              </text>
              {frontier && (
                <polyline points={frontier} fill="none" stroke="var(--accent)" strokeWidth={1.8} strokeDasharray="5 4" opacity={0.75} />
              )}
              {entries.map((entry, idx) => {
                const cx = xOf(entry.core.replayHourlyUsd);
                const cy = yOf(entry.core.compositeScore);
                const color = modelColor(entry);
                const labelAbove = idx % 2 === 1 || entry.core.compositeScore >= 94.85;
                const labelY = labelAbove ? cy - 14 : cy + 20;
                const anchor = cx > W - 150 ? "end" : "middle";
                return (
                  <g key={entry.id}>
                    {renderMarker(
                      entry, cx, cy, color, entry.core.paretoOptimal,
                      () => setHover({ entry, xPct: (cx / W) * 100, yPx: Math.max(12, cy - 20) }),
                      () => setHover(null),
                      () => onSelectModel(entry),
                    )}
                    <text x={anchor === "end" ? cx - 8 : cx} y={labelY} textAnchor={anchor} fontSize={11.5} fontWeight={600} fill="var(--ink)" style={{ pointerEvents: "none" }}>
                      {shortModelLabel(entry)} · {entry.core.compositeScore.toFixed(2)}
                    </text>
                  </g>
                );
              })}
            </svg>
          );
        })()}

        {entries.length > 0 && tab === "latency" && (() => {
          const { minX, maxX, minY, maxY } = latBounds;
          const xOf = (ms: number) => pad.l + ((ms - minX) / Math.max(1, maxX - minX)) * plotW;
          const yOf = (score: number) => pad.t + ((maxY - score) / (maxY - minY)) * plotH;
          const yTicks = linearTicks(minY, maxY, 4);
          const xTicks = linearTicks(minX, maxX, 4);

          return (
            <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ width: "100%", height: "auto", display: "block" }}>
              {yTicks.map(v => (
                <g key={v}>
                  <line x1={pad.l} y1={yOf(v)} x2={W - pad.r} y2={yOf(v)} stroke="var(--chart-grid)" />
                  <text x={pad.l - 10} y={yOf(v) + 4} textAnchor="end" fontSize={11} fill="var(--muted)" fontFamily="var(--mono)">{v.toFixed(1)}</text>
                </g>
              ))}
              {xTicks.map(v => (
                <g key={v}>
                  <line x1={xOf(v)} y1={pad.t} x2={xOf(v)} y2={H - pad.b} stroke="var(--chart-grid)" />
                  <text x={xOf(v)} y={H - pad.b + 18} textAnchor="middle" fontSize={11} fill="var(--muted)" fontFamily="var(--mono)">{(v / 1000).toFixed(1)}s</text>
                </g>
              ))}
              <line x1={pad.l} y1={pad.t} x2={pad.l} y2={H - pad.b} stroke="var(--line-strong)" />
              <line x1={pad.l} y1={H - pad.b} x2={W - pad.r} y2={H - pad.b} stroke="var(--line-strong)" />
              <text x={pad.l + plotW / 2} y={H - 6} textAnchor="middle" fontSize={11.5} fill="var(--muted)">
                {latencyMetric === "p90" ? t.latencyP90 : t.latencyP50} (s)
              </text>
              {entries.map((entry, idx) => {
                const ms = latencyMetric === "p90" ? entry.core.latencyP90Ms : entry.core.latencyP50Ms;
                const cx = xOf(ms);
                const cy = yOf(entry.core.compositeScore);
                const color = modelColor(entry);
                const anchor = cx > W - 160 ? "end" : "middle";
                const dy = idx % 2 === 0 ? -13 : 20;
                return (
                  <g key={entry.id}>
                    {renderMarker(
                      entry, cx, cy, color, true,
                      () => setHover({ entry, xPct: (cx / W) * 100, yPx: Math.max(12, cy - 20) }),
                      () => setHover(null),
                      () => onSelectModel(entry),
                    )}
                    <text x={anchor === "end" ? cx - 8 : cx} y={cy + dy} textAnchor={anchor} fontSize={11.5} fontWeight={600} fill="var(--ink)" style={{ pointerEvents: "none" }}>
                      {shortModelLabel(entry)} ({formatLatencySec(ms)})
                    </text>
                  </g>
                );
              })}
            </svg>
          );
        })()}

        {entries.length > 0 && tab === "cache" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: "4px 4px 8px" }}>
            {entries.map(entry => {
              const color = modelColor(entry);
              const maxSteh = Math.max(...entries.map(e => e.core.stehMPerHr), 15);
              return (
                <div
                  key={entry.id}
                  tabIndex={0}
                  role="button"
                  onClick={() => onSelectModel(entry)}
                  onKeyDown={e => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectModel(entry);
                    }
                  }}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "185px 1fr 1fr 130px",
                    gap: 16,
                    alignItems: "center",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 13 }}>
                    <span className="dot" style={{ background: color }} />
                    <span>{entry.displayName}</span>
                  </div>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "var(--muted)", marginBottom: 4 }}>
                      <span>{t.colCacheHit}</span>
                      <strong style={{ fontFamily: "var(--mono)", color: "var(--ink)" }}>{entry.core.replayCacheHitRate.toFixed(1)}%</strong>
                    </div>
                    <div style={{ height: 9, background: "var(--fill)", borderRadius: 5, overflow: "hidden" }}>
                      <div style={{ width: `${entry.core.replayCacheHitRate}%`, height: "100%", background: color, borderRadius: 5 }} />
                    </div>
                  </div>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "var(--muted)", marginBottom: 4 }}>
                      <span>STEH</span>
                      <strong style={{ fontFamily: "var(--mono)", color: "var(--ink)" }}>{entry.core.stehMPerHr.toFixed(2)} M/h</strong>
                    </div>
                    <div style={{ height: 9, background: "var(--fill)", borderRadius: 5, overflow: "hidden" }}>
                      <div style={{ width: `${(entry.core.stehMPerHr / maxSteh) * 100}%`, height: "100%", background: "var(--sky)", borderRadius: 5, opacity: 0.78 }} />
                    </div>
                  </div>
                  <div style={{ textAlign: "right", fontFamily: "var(--mono)", fontSize: 11.5, color: "var(--muted)" }}>
                    {entry.core.steadyWriteK.toFixed(1)}k wr · {entry.core.cacheCliffs} cliff
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {entries.length > 0 && customChart && customChart.type === "quadrant" && (() => {
          const valid = entries.filter(e => typeof e.metrics[customChart.xKey] === "number" && typeof e.metrics[customChart.yKey] === "number");
          const xs = valid.map(e => Number(e.metrics[customChart.xKey]));
          const ys = valid.map(e => Number(e.metrics[customChart.yKey]));
          const minX = xs.length ? Math.max(0, Math.floor((Math.min(...xs) - 6) / 5) * 5) : 0;
          const maxX = xs.length ? Math.min(104, Math.ceil((Math.max(...xs) + 4) / 5) * 5) : 100;
          const minY = ys.length ? Math.max(0, Math.floor((Math.min(...ys) - 6) / 5) * 5) : 0;
          const maxY = ys.length ? Math.min(104, Math.ceil((Math.max(...ys) + 4) / 5) * 5) : 100;
          const xOf = (v: number) => pad.l + ((v - minX) / Math.max(1, maxX - minX)) * plotW;
          const yOf = (v: number) => pad.t + ((maxY - v) / Math.max(1, maxY - minY)) * plotH;
          const midX = xOf((minX + maxX) / 2);
          const midY = yOf((minY + maxY) / 2);
          const xTicks = linearTicks(minX, Math.min(100, maxX), 4);
          const yTicks = linearTicks(minY, Math.min(100, maxY), 4);

          return (
            <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ width: "100%", height: "auto", display: "block" }}>
              {/* Ideal top-right zone tint */}
              <rect x={midX} y={pad.t} width={W - pad.r - midX} height={midY - pad.t} fill="var(--positive-soft)" opacity={0.55} />
              {xTicks.map(v => (
                <g key={v}>
                  <line x1={xOf(v)} y1={pad.t} x2={xOf(v)} y2={H - pad.b} stroke="var(--chart-grid)" />
                  <text x={xOf(v)} y={H - pad.b + 18} textAnchor="middle" fontSize={11} fill="var(--muted)" fontFamily="var(--mono)">{v.toFixed(0)}</text>
                </g>
              ))}
              {yTicks.map(v => (
                <g key={v}>
                  <line x1={pad.l} y1={yOf(v)} x2={W - pad.r} y2={yOf(v)} stroke="var(--chart-grid)" />
                  <text x={pad.l - 10} y={yOf(v) + 4} textAnchor="end" fontSize={11} fill="var(--muted)" fontFamily="var(--mono)">{v.toFixed(0)}</text>
                </g>
              ))}
              <line x1={midX} y1={pad.t} x2={midX} y2={H - pad.b} stroke="var(--line-strong)" strokeDasharray="4 4" />
              <line x1={pad.l} y1={midY} x2={W - pad.r} y2={midY} stroke="var(--line-strong)" strokeDasharray="4 4" />
              <line x1={pad.l} y1={pad.t} x2={pad.l} y2={H - pad.b} stroke="var(--line-strong)" />
              <line x1={pad.l} y1={H - pad.b} x2={W - pad.r} y2={H - pad.b} stroke="var(--line-strong)" />
              <text x={W - pad.r - 8} y={pad.t + 16} textAnchor="end" fontSize={11} fontWeight={600} fill="var(--positive)">
                {lang === "zh" ? "理想均衡区" : "Ideal Calibrated Zone"}
              </text>
              <text x={pad.l + 8} y={pad.t + 16} textAnchor="start" fontSize={11} fill="var(--warning)">
                {lang === "zh" ? "偏保守 / 低推进区" : "Low-Action / Cautious Zone"}
              </text>
              <text x={pad.l + plotW / 2} y={H - 6} textAnchor="middle" fontSize={11.5} fill="var(--muted)">
                {pickText(customChart.xLabel, lang)}
              </text>
              <text x={18} y={pad.t + plotH / 2} textAnchor="middle" fontSize={11.5} fill="var(--muted)" transform={`rotate(-90 18 ${pad.t + plotH / 2})`}>
                {pickText(customChart.yLabel, lang)}
              </text>
              {valid.map((entry, idx) => {
                const xv = Number(entry.metrics[customChart.xKey]);
                const yv = Number(entry.metrics[customChart.yKey]);
                const overlapIdx = valid.slice(0, idx).filter(o => o.metrics[customChart.xKey] === xv && o.metrics[customChart.yKey] === yv).length;
                const cx = xOf(xv) + (overlapIdx ? overlapIdx * 14 : 0);
                const cy = yOf(yv);
                const color = modelColor(entry);
                const dy = overlapIdx ? 20 : -14;
                const anchor = cx > W - 160 ? "end" : "middle";
                return (
                  <g key={entry.id}>
                    {renderMarker(
                      entry, cx, cy, color, true,
                      () => setHover({ entry, xPct: (cx / W) * 100, yPx: Math.max(12, cy - 20) }),
                      () => setHover(null),
                      () => onSelectModel(entry),
                    )}
                    <text x={anchor === "end" ? cx - 6 : cx} y={cy + dy} textAnchor={anchor} fontSize={11.5} fontWeight={600} fill="var(--ink)" style={{ pointerEvents: "none" }}>
                      {shortModelLabel(entry)} ({xv.toFixed(0)}/{yv.toFixed(0)})
                    </text>
                  </g>
                );
              })}
            </svg>
          );
        })()}

        {hover && (
          <div
            className="svg-tooltip"
            style={{
              left: hover.xPct > 65 ? undefined : `calc(${hover.xPct}% + 16px)`,
              right: hover.xPct > 65 ? `calc(${100 - hover.xPct}% + 16px)` : undefined,
              top: hover.yPx,
            }}
          >
            <div className="svg-tooltip-title">{hover.entry.displayName}</div>
            <div className="svg-tooltip-row"><span>{t.colComposite}</span><strong>{hover.entry.core.compositeScore.toFixed(2)}</strong></div>
            <div className="svg-tooltip-row"><span>{t.colHourlyUsd}</span><strong>${hover.entry.core.replayHourlyUsd.toFixed(2)}/h</strong></div>
            <div className="svg-tooltip-row"><span>{t.colLatency}</span><strong>{formatLatencySec(hover.entry.core.latencyP50Ms)} / {formatLatencySec(hover.entry.core.latencyP90Ms)}</strong></div>
            <div className="svg-tooltip-row"><span>{t.colCacheHit}</span><strong>{hover.entry.core.replayCacheHitRate.toFixed(1)}%</strong></div>
            {typeof hover.entry.metrics.calibScore === "number" && (
              <div className="svg-tooltip-row"><span>{t.colCalib}</span><strong>{hover.entry.metrics.calibScore.toFixed(1)}</strong></div>
            )}
          </div>
        )}

        <div className="chart-legend">
          <div className="legend-items">
            {providersInChart.map(prov => (
              <span key={prov} className="legend-item">
                <span
                  className={/deepseek/i.test(prov) ? "diamond" : "dot"}
                  style={{ background: /deepseek/i.test(prov) ? "var(--gold)" : "var(--accent)" }}
                />
                {prov}
              </span>
            ))}
            <span className="legend-item" style={{ color: "var(--accent-ink)" }}>
              {lang === "zh" ? "点击任意数据点查看模型详情" : "Click any data point to inspect model details"}
            </span>
          </div>
          <span style={{ fontFamily: "var(--mono)", fontSize: 11.5 }}>
            {lang === "zh"
              ? `${totalCliffs} 次缓存悬崖 · 最大 Flex 回退 ${maxFallbackPct.toFixed(1)}%`
              : `${totalCliffs} Cache Cliffs · ${maxFallbackPct.toFixed(1)}% Max Flex Fallback`}
          </span>
        </div>
      </div>
    </section>
  );
}
