import { Fragment, useMemo, useState } from "react";
import type { ActionInspectorFocus, Lang, ModelEntry, ReflexEpisodeSummary } from "../types";
import { summarizeAdapterAction } from "../utils/actionSummary";
import { formatLatencySec, modelColor, shortModelLabel } from "../utils/format";
import { ProviderLogo, ProviderSvgGlyph } from "./ProviderLogo";

interface ReflexSectionProps {
  entries: ModelEntry[];
  lang: Lang;
  onSelectModel: (entry: ModelEntry, focus?: ActionInspectorFocus) => void;
}

const TIERS: ReadonlyArray<{ key: "R1" | "R2" | "R3" | "R4" | "R5"; zh: string; en: string }> = [
  { key: "R1", zh: "R1 贴脸瞬杀", en: "R1 Instant Kill" },
  { key: "R2", zh: "R2 单挑遇袭", en: "R2 1v1 Ambush" },
  { key: "R3", zh: "R3 远程夹击", en: "R3 Ranged/Pincer" },
  { key: "R4", zh: "R4 残血求生", en: "R4 Critical HP" },
  { key: "R5", zh: "R5 长对话突袭", en: "R5 Long Context" },
];

function heatClass(score: number | null): string {
  if (score === null) return "";
  if (score >= 85) return "heat-high";
  if (score >= 65) return "heat-mid";
  if (score >= 40) return "heat-warn";
  return "heat-low";
}

function statusBadge(status: ReflexEpisodeSummary["status"], lang: Lang): { label: string; cls: string } {
  switch (status) {
    case "eliminated":
      return { label: lang === "zh" ? "击杀" : "Kill", cls: "reflex-badge-good" };
    case "safely_disengaged":
      return { label: lang === "zh" ? "脱离" : "Retreat", cls: "reflex-badge-info" };
    case "fortified":
      return { label: lang === "zh" ? "掩体" : "Fortify", cls: "reflex-badge-info" };
    case "hazard_cleared":
      return { label: lang === "zh" ? "脱险" : "Cleared", cls: "reflex-badge-good" };
    case "timeout":
      return { label: lang === "zh" ? "超时存活" : "Timeout", cls: "reflex-badge-warn" };
    case "dead":
      return { label: lang === "zh" ? "阵亡" : "Dead", cls: "reflex-badge-dead" };
  }
}

function deathCauseLabel(ep: ReflexEpisodeSummary, lang: Lang): string | null {
  if (ep.status !== "dead") return null;
  const t0Lat = ep.turn0LatencyMs ? formatLatencySec(ep.turn0LatencyMs) : null;
  const fatalLat = ep.fatalTurnLatencyMs ? formatLatencySec(ep.fatalTurnLatencyMs) : t0Lat;
  switch (ep.deathCause) {
    case "latency_before_action":
      return lang === "zh"
        ? `首轮等响应超时阵亡${t0Lat ? ` (${t0Lat})` : ""} · 指令本身正确`
        : `Died waiting on Turn 1${t0Lat ? ` (${t0Lat})` : ""} · Valid action`;
    case "latency_between_turns":
      return lang === "zh"
        ? `续轮等响应超时阵亡${fatalLat ? ` (${fatalLat})` : ""} · 指令本身正确`
        : `Died waiting on Turn ${ep.turnsTaken}${fatalLat ? ` (${fatalLat})` : ""} · Valid action`;
    case "provider_error":
      return lang === "zh" ? "接口报错期间阵亡" : "Died during provider error";
    case "tactical_or_stall":
      return lang === "zh" ? "未及时有效应对（空转/指令异常）" : "Stalled or invalid action under threat";
    default:
      return null;
  }
}

function compactReflexLabel(entry: ModelEntry): string {
  const base = entry.model
    .replace(/^gpt-/, "")
    .replace(/^claude-/, "")
    .replace(/^gemini-/, "gem-")
    .replace(/-preview$/i, "")
    .replace(/^DeepSeek-V4\.1-Flash-1017$/i, "DS-V4.1-Flash");
  return entry.serviceTier === "flex" ? `${base} (flex)` : base;
}

export function ReflexSection({ entries, lang, onSelectModel }: ReflexSectionProps) {
  const [chartTab, setChartTab] = useState<"bars" | "scatter">("bars");
  const [barScope, setBarScope] = useState<"top12" | "all">("top12");
  const [hovered, setHovered] = useState<{ entry: ModelEntry; xPct: number; yPx: number } | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const reflexEntries = useMemo(
    () => entries
      .filter((e): e is ModelEntry & { reflex: NonNullable<ModelEntry["reflex"]> } => e.reflex !== undefined)
      .sort((a, b) => b.reflex.reflexScore - a.reflex.reflexScore),
    [entries],
  );

  if (reflexEntries.length === 0) return null;

  // Full-width visual chart geometry (clean vertical columns OR wide scatter, stacked above the data table)
  const CW = 1060;
  const CH = 368;

  // Scatter geometry
  const sPad = { top: 28, right: 32, bottom: 44, left: 54 };
  const sPlotW = CW - sPad.left - sPad.right;
  const sPlotH = CH - sPad.top - sPad.bottom;
  const latencies = reflexEntries
    .map(e => e.reflex.firstReflexP50Ms)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0);
  const maxLatMs = Math.max(4500, Math.ceil((Math.max(...latencies, 4000) + 400) / 500) * 500);
  const sx = (ms: number) => sPad.left + (Math.max(0, Math.min(maxLatMs, ms)) / maxLatMs) * sPlotW;
  const sy = (score: number) => sPad.top + ((100 - Math.max(0, Math.min(100, score))) / 100) * sPlotH;
  const fuseX = sx(2800);
  const xTicks: number[] = [];
  const tickStep = maxLatMs <= 6000 ? 1000 : 1000;
  for (let v = 0; v <= maxLatMs; v += tickStep) xTicks.push(v);

  // Vertical column geometry
  const barEntries = barScope === "top12" && reflexEntries.length > 14 ? reflexEntries.slice(0, 12) : reflexEntries;
  const bPad = { l: 50, r: 22, t: 30, b: 108 };
  const bPlotW = CW - bPad.l - bPad.r;
  const bPlotH = CH - bPad.t - bPad.b;
  const baseLineY = bPad.t + bPlotH;
  const slotW = bPlotW / Math.max(1, barEntries.length);
  const barW = Math.max(16, Math.min(44, slotW * 0.56));
  const by = (score: number) => baseLineY - (Math.max(0, Math.min(100, score)) / 100) * bPlotH;

  return (
    <section id="reflex" className="page-band">
      <div className="container">
        <div className="sec-head">
          <div>
            <h2 className="sec-title">
              {lang === "zh" ? "遇敌反应与实时生存" : "Combat Reflex & Real-Time Survival"}
            </h2>
            <p className="sec-desc">
              {lang === "zh"
                ? "在 100ms 实时战斗模拟中，模型思考越久，苦力怕越快引爆、怪物攻击次数越多。击杀、撤离、筑墙防御或脱离岩浆都同等计分。"
                : "In a 100ms real-time combat simulation, monsters hit and creepers tick down while the model thinks. Fighting, retreating, fortifying, and escaping hazards all score equally."}
            </p>
          </div>
          <div className="reflex-formula-chips">
            <span className="reflex-chip">{lang === "zh" ? "存活 40 分 (阵亡≤20)" : "40 Survival (Dead ≤ 20)"}</span>
            <span className="reflex-chip">{lang === "zh" ? "解除威胁 30 分" : "30 Threat Resolved"}</span>
            <span className="reflex-chip">{lang === "zh" ? "反应速度 20 分" : "20 Speed & Tempo"}</span>
            <span className="reflex-chip">{lang === "zh" ? "战损与规范 10 分" : "10 HP & Hygiene"}</span>
          </div>
        </div>

        {/* Top: Full-Width Visual Chart (Vertical Survival Columns | Reaction Time vs Survival Scatter) */}
        <div className="plot-block" onMouseLeave={() => setHovered(null)}>
          <div className="plot-head" style={{ marginBottom: 12 }}>
            <div className="seg-tabs" role="group" aria-label={lang === "zh" ? "切换图表视图" : "Switch chart view"}>
              <button
                type="button"
                aria-pressed={chartTab === "bars"}
                className={`seg-tab ${chartTab === "bars" ? "active" : ""}`}
                onClick={() => { setChartTab("bars"); setHovered(null); }}
              >
                {lang === "zh" ? "生存得分柱状图" : "Survival Score Bars"}
              </button>
              <button
                type="button"
                aria-pressed={chartTab === "scatter"}
                className={`seg-tab ${chartTab === "scatter" ? "active" : ""}`}
                onClick={() => { setChartTab("scatter"); setHovered(null); }}
              >
                {lang === "zh" ? "反应时间 vs 生存分" : "Reaction Time vs. Score"}
              </button>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              {chartTab === "bars" && reflexEntries.length > 14 && (
                <div className="seg-tabs">
                  <button type="button" className={`seg-tab ${barScope === "top12" ? "active" : ""}`} onClick={() => setBarScope("top12")}>
                    Top 12
                  </button>
                  <button type="button" className={`seg-tab ${barScope === "all" ? "active" : ""}`} onClick={() => setBarScope("all")}>
                    {lang === "zh" ? `全部 (${reflexEntries.length})` : `All (${reflexEntries.length})`}
                  </button>
                </div>
              )}
              <span className="plot-sub">
                {chartTab === "bars"
                  ? (lang === "zh" ? "10 个危机场景均分 (0–100) · 悬停查看存活率与战术分布" : "Mean across 10 crisis scenarios (0–100) · hover for survival & tactics")
                  : (lang === "zh" ? "越靠左上越强 · 红色虚线为贴脸苦力怕 2.8s 引爆红线" : "Top-left is best · red dashed line = 2.8s creeper fuse")}
              </span>
            </div>
          </div>

          <div style={{ position: "relative" }}>
            {chartTab === "bars" ? (
              <svg viewBox={`0 0 ${CW} ${CH}`} style={{ width: "100%", height: "auto", display: "block" }}>
                {[0, 25, 50, 75, 100].map(v => {
                  const y = by(v);
                  return (
                    <g key={v}>
                      <line x1={bPad.l} y1={y} x2={CW - bPad.r} y2={y} stroke={v === 0 ? "var(--line-strong)" : "var(--chart-grid)"} />
                      <text x={bPad.l - 8} y={y + 4} textAnchor="end" fontSize={10.5} fill="var(--muted)" fontFamily="var(--mono)">
                        {v}
                      </text>
                    </g>
                  );
                })}
                {barEntries.map((entry, idx) => {
                  const r = entry.reflex;
                  const color = modelColor(entry);
                  const cx = bPad.l + slotW * idx + slotW / 2;
                  const x = cx - barW / 2;
                  const barTop = by(r.reflexScore);
                  const barH = Math.max(4, baseLineY - barTop);
                  const dimmed = hovered !== null && hovered.entry.id !== entry.id;
                  return (
                    <g
                      key={entry.id}
                      tabIndex={0}
                      role="button"
                      aria-label={`${entry.displayName}: ${r.reflexScore.toFixed(1)} (${r.survivalRate.toFixed(0)}%)`}
                      style={{ cursor: "pointer", opacity: dimmed ? 0.42 : 1, transition: "opacity 120ms ease", outline: "none" }}
                      onMouseEnter={() => setHovered({ entry, xPct: (cx / CW) * 100, yPx: Math.max(12, barTop - 10) })}
                      onFocus={() => setHovered({ entry, xPct: (cx / CW) * 100, yPx: Math.max(12, barTop - 10) })}
                      onBlur={() => setHovered(null)}
                      onClick={() => onSelectModel(entry)}
                      onKeyDown={e => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectModel(entry);
                        }
                      }}
                    >
                      <rect x={cx - slotW / 2} y={bPad.t} width={slotW} height={bPlotH + 92} fill="transparent" />
                      <rect x={x} y={barTop} width={barW} height={barH} rx={4} fill={color} fillOpacity={0.9} />
                      <text x={cx} y={barTop - 7} textAnchor="middle" fontSize={10.5} fontWeight={700} fontFamily="var(--mono)" fill="var(--ink)">
                        {r.reflexScore.toFixed(1)}
                      </text>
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
                        {compactReflexLabel(entry)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            ) : (
              <svg viewBox={`0 0 ${CW} ${CH}`} style={{ width: "100%", height: "auto", display: "block" }}>
                <rect
                  x={fuseX}
                  y={sPad.top}
                  width={Math.max(0, sPad.left + sPlotW - fuseX)}
                  height={sPlotH}
                  fill="var(--critical)"
                  fillOpacity={0.05}
                />
                {[0, 25, 50, 75, 100].map(v => {
                  const y = sy(v);
                  return (
                    <g key={v}>
                      <line x1={sPad.left} y1={y} x2={sPad.left + sPlotW} y2={y} stroke="var(--chart-grid)" />
                      <text x={sPad.left - 8} y={y + 4} textAnchor="end" fontSize={10.5} fill="var(--muted)" fontFamily="var(--mono)">
                        {v}
                      </text>
                    </g>
                  );
                })}
                {xTicks.map(v => {
                  const x = sx(v);
                  return (
                    <g key={v}>
                      <line x1={x} y1={sPad.top} x2={x} y2={sPad.top + sPlotH} stroke="var(--chart-grid)" />
                      <text x={x} y={sPad.top + sPlotH + 16} textAnchor="middle" fontSize={10.5} fill="var(--muted)" fontFamily="var(--mono)">
                        {(v / 1000).toFixed(1)}s
                      </text>
                    </g>
                  );
                })}
                <line x1={fuseX} y1={sPad.top} x2={fuseX} y2={sPad.top + sPlotH} stroke="var(--critical)" strokeWidth={1.5} strokeDasharray="4 3" opacity={0.75} />
                <text x={fuseX + 6} y={sPad.top + 14} fontSize={11} fontWeight={600} fill="var(--critical)">
                  {lang === "zh" ? "2.8s 苦力怕引爆红线" : "2.8s Creeper Fuse"}
                </text>
                <text x={sPad.left + sPlotW / 2} y={CH - 8} textAnchor="middle" fontSize={11} fill="var(--muted)">
                  {lang === "zh" ? "首次有效反应时间 P50（秒，越左越快）" : "First Valid Reaction Time P50 (sec, lower = faster)"}
                </text>
                <text x={15} y={sPad.top + sPlotH / 2} textAnchor="middle" fontSize={11} fill="var(--muted)" transform={`rotate(-90 15 ${sPad.top + sPlotH / 2})`}>
                  {lang === "zh" ? "实时生存得分" : "Survival Score"}
                </text>
                {reflexEntries.map(entry => {
                  const lat = entry.reflex.firstReflexP50Ms;
                  if (lat === null) return null;
                  const cx = sx(lat);
                  const cy = sy(entry.reflex.reflexScore);
                  const color = modelColor(entry);
                  return (
                    <g
                      key={entry.id}
                      tabIndex={0}
                      role="button"
                      aria-label={`${entry.displayName}: ${entry.reflex.reflexScore.toFixed(1)} (${formatLatencySec(lat)})`}
                      style={{ cursor: "pointer", outline: "none" }}
                      onMouseEnter={() => setHovered({ entry, xPct: (cx / CW) * 100, yPx: Math.max(12, cy - 18) })}
                      onFocus={() => setHovered({ entry, xPct: (cx / CW) * 100, yPx: Math.max(12, cy - 18) })}
                      onBlur={() => setHovered(null)}
                      onClick={() => onSelectModel(entry)}
                      onKeyDown={e => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectModel(entry);
                        }
                      }}
                    >
                      <circle cx={cx} cy={cy} r={11.5} fill="var(--panel)" stroke={color} strokeWidth={1.8} />
                      <ProviderSvgGlyph provider={entry.provider} cx={cx} cy={cy} size={13.5} color={color} />
                      <text x={cx} y={cy - 15} textAnchor="middle" fontSize={10.5} fontWeight={600} fill="var(--ink)" style={{ pointerEvents: "none" }}>
                        {compactReflexLabel(entry)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}

            {hovered && hovered.entry.reflex && (
              <div
                className="svg-tooltip"
                style={{
                  left: hovered.xPct > 62 ? undefined : `calc(${hovered.xPct}% + 12px)`,
                  right: hovered.xPct > 62 ? `calc(${100 - hovered.xPct}% + 12px)` : undefined,
                  top: Math.min(180, Math.max(12, hovered.yPx)),
                }}
              >
                <div className="svg-tooltip-title">{hovered.entry.displayName}</div>
                <div className="svg-tooltip-row">
                  <span>{lang === "zh" ? "实时生存得分" : "Survival Score"}</span>
                  <strong>{hovered.entry.reflex.reflexScore.toFixed(2)}</strong>
                </div>
                <div className="svg-tooltip-row">
                  <span>{lang === "zh" ? "存活 / 化解" : "Surv / Resolve"}</span>
                  <strong>{hovered.entry.reflex.survivalRate.toFixed(0)}% / {hovered.entry.reflex.resolutionRate.toFixed(0)}%</strong>
                </div>
                <div className="svg-tooltip-row">
                  <span>{lang === "zh" ? "首动 P50 / P90" : "First P50 / P90"}</span>
                  <strong>
                    {hovered.entry.reflex.firstReflexP50Ms !== null ? formatLatencySec(hovered.entry.reflex.firstReflexP50Ms) : "—"}
                    {" / "}
                    {hovered.entry.reflex.firstReflexP90Ms !== null ? formatLatencySec(hovered.entry.reflex.firstReflexP90Ms) : "—"}
                  </strong>
                </div>
                <div className="svg-tooltip-row">
                  <span>{lang === "zh" ? "应对方式" : "Tactics"}</span>
                  <strong>
                    {lang === "zh"
                      ? `击杀 ${hovered.entry.reflex.outcomeMix.eliminated} · 脱离 ${hovered.entry.reflex.outcomeMix.safely_disengaged + hovered.entry.reflex.outcomeMix.fortified} · 阵亡 ${hovered.entry.reflex.outcomeMix.dead}`
                      : `Kill ${hovered.entry.reflex.outcomeMix.eliminated} · Retreat ${hovered.entry.reflex.outcomeMix.safely_disengaged + hovered.entry.reflex.outcomeMix.fortified} · Dead ${hovered.entry.reflex.outcomeMix.dead}`}
                  </strong>
                </div>
                <div className="svg-tooltip-row">
                  <span>{lang === "zh" ? "平均思考承伤" : "Avg Think Dmg"}</span>
                  <strong>{hovered.entry.reflex.avgThinkDamageHp.toFixed(1)} HP</strong>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom: Full-Width R1-R5 Crisis Tier Matrix + Expandable 10-Scenario Drilldown */}
        <div className="plot-block" style={{ marginTop: 18, padding: 0, overflow: "hidden" }}>
          <div className="plot-head" style={{ padding: "14px 16px 10px", marginBottom: 0, borderBottom: "1px solid var(--line)" }}>
            <div>
              <h3 className="plot-title">
                {lang === "zh" ? "5 类危机场景得分明细" : "Scores by Crisis Type (R1–R5)"}
              </h3>
              <div className="plot-sub">
                {lang === "zh" ? "点击任意模型行，展开查看全部 10 个危机场景的血量、反应耗时与首回合操作" : "Click any row to expand all 10 scenarios with remaining HP, reaction time, and first action"}
              </div>
            </div>
            <div className="reflex-legend-inline">
              <span className="reflex-badge reflex-badge-good">{lang === "zh" ? "击杀/脱险" : "Kill/Clear"}</span>
              <span className="reflex-badge reflex-badge-info">{lang === "zh" ? "脱离/掩体" : "Retreat/Fort"}</span>
              <span className="reflex-badge reflex-badge-warn">{lang === "zh" ? "超时" : "Timeout"}</span>
              <span className="reflex-badge reflex-badge-dead">{lang === "zh" ? "阵亡" : "Dead"}</span>
            </div>
          </div>

          <div className="table-scroll">
            <table className="lb-table reflex-tier-table">
              <thead>
                <tr>
                  <th className="left">{lang === "zh" ? "模型" : "Model"}</th>
                  <th>{lang === "zh" ? "实时分" : "Score"}</th>
                  <th>{lang === "zh" ? "决策分" : "Tactics"}</th>
                  <th>{lang === "zh" ? "存活率" : "Survival"}</th>
                  <th>{lang === "zh" ? "化解率" : "Resolved"}</th>
                  <th>{lang === "zh" ? "首动 P50" : "First P50"}</th>
                  <th>{lang === "zh" ? "思考承伤" : "Think Dmg"}</th>
                  <th>{lang === "zh" ? "结果分布" : "Outcomes"}</th>
                  {TIERS.map(tier => (
                    <th key={tier.key}>{lang === "zh" ? tier.zh : tier.en}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {reflexEntries.map(entry => {
                  const r = entry.reflex;
                  const color = modelColor(entry);
                  const isOpen = expandedId === entry.id;
                  const resolvedGood = r.outcomeMix.eliminated + r.outcomeMix.hazard_cleared;
                  const resolvedSafe = r.outcomeMix.safely_disengaged + r.outcomeMix.fortified;
                  return (
                    <Fragment key={entry.id}>
                      <tr
                        tabIndex={0}
                        role="button"
                        aria-expanded={isOpen}
                        onClick={() => setExpandedId(prev => (prev === entry.id ? null : entry.id))}
                        onKeyDown={e => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setExpandedId(prev => (prev === entry.id ? null : entry.id));
                          }
                        }}
                      >
                        <td className="left">
                          <div className="model-cell">
                            <span className="reflex-chevron">{isOpen ? "▾" : "▸"}</span>
                            <ProviderLogo provider={entry.provider} size={15} color={color} />
                            <strong>{shortModelLabel(entry)}</strong>
                          </div>
                        </td>
                        <td><strong>{r.reflexScore.toFixed(2)}</strong></td>
                        <td className={typeof r.tacticalScore === "number" && r.tacticalScore >= 90 ? "val-good" : ""}>
                          {typeof r.tacticalScore === "number" ? r.tacticalScore.toFixed(0) : "—"}
                        </td>
                        <td className={r.survivalRate >= 80 ? "val-good" : r.survivalRate >= 60 ? "val-warn" : "val-bad"}>
                          {r.survivalRate.toFixed(0)}%
                        </td>
                        <td>{r.resolutionRate.toFixed(0)}%</td>
                        <td className={r.firstReflexP50Ms !== null && r.firstReflexP50Ms <= 2200 ? "val-good" : ""}>
                          {r.firstReflexP50Ms !== null ? formatLatencySec(r.firstReflexP50Ms) : "—"}
                        </td>
                        <td>{r.avgThinkDamageHp.toFixed(1)} HP</td>
                        <td>
                          <div className="reflex-outcome-pills" aria-label="Outcome counts">
                            {resolvedGood > 0 && <span className="reflex-badge reflex-badge-good">{resolvedGood}</span>}
                            {resolvedSafe > 0 && <span className="reflex-badge reflex-badge-info">{resolvedSafe}</span>}
                            {r.outcomeMix.timeout > 0 && <span className="reflex-badge reflex-badge-warn">{r.outcomeMix.timeout}</span>}
                            {r.outcomeMix.dead > 0 && <span className="reflex-badge reflex-badge-dead">{r.outcomeMix.dead}</span>}
                          </div>
                        </td>
                        {TIERS.map(tier => {
                          const val = r.byCategory[tier.key];
                          return (
                            <td key={tier.key} className={`heat ${heatClass(val)}`}>
                              {val !== null ? val.toFixed(1) : "—"}
                            </td>
                          );
                        })}
                      </tr>
                      {isOpen && (
                        <tr className="reflex-detail-row">
                          <td colSpan={8 + TIERS.length} className="left" style={{ padding: 14, background: "var(--fill-subtle)" }}>
                            <div className="reflex-episode-grid">
                              {r.episodes.map(ep => {
                                const badge = statusBadge(ep.status, lang);
                                const tone = badge.cls.replace("reflex-badge-", "") as "good" | "info" | "warn" | "dead";
                                const firstLat = ep.firstReflexLatencyMs !== null ? formatLatencySec(ep.firstReflexLatencyMs) : "—";
                                const causeNote = deathCauseLabel(ep, lang);
                                return (
                                  <button
                                    key={ep.scenarioId}
                                    type="button"
                                    className="reflex-ep-card ep-card-clickable"
                                    onClick={() => onSelectModel(entry, {
                                      source: "reflex",
                                      scenarioId: ep.scenarioId,
                                      title: ep.title,
                                      badgeLabel: badge.label,
                                      badgeTone: tone,
                                      metaLine: [
                                        `HP ${ep.finalHp}/${ep.initialHp}`,
                                        `${lang === "zh" ? "首动" : "1st"} ${firstLat}`,
                                        `${lang === "zh" ? "承伤" : "Dmg"} ${ep.damageDuringThinkingHp.toFixed(1)}`,
                                        `${lang === "zh" ? "得分" : "Score"} ${ep.scoreTotal.toFixed(1)}`,
                                        ...(causeNote ? [causeNote] : []),
                                      ].join(" · "),
                                      rawAction: ep.firstTurnAction,
                                    })}
                                  >
                                    <div className="reflex-ep-top">
                                      <span className="reflex-ep-id">{ep.scenarioId.split("-").slice(0, 2).join("-")}</span>
                                      <span className={`reflex-badge ${badge.cls}`}>{badge.label}</span>
                                      <strong className="reflex-ep-score">{ep.scoreTotal.toFixed(1)}</strong>
                                    </div>
                                    <div className="reflex-ep-title">{ep.title}</div>
                                    <div className="reflex-ep-metrics">
                                      <span>HP {ep.finalHp}/{ep.initialHp}</span>
                                      <span>{lang === "zh" ? "首动" : "1st"} {firstLat}</span>
                                      <span>{lang === "zh" ? "承伤" : "Dmg"} {ep.damageDuringThinkingHp.toFixed(1)}</span>
                                    </div>
                                    {causeNote && (
                                      <div style={{ fontSize: 11, color: "var(--warning)", fontWeight: 600 }}>
                                        ⏱ {causeNote}
                                      </div>
                                    )}
                                    <div className="ep-summary">{summarizeAdapterAction(ep.firstTurnAction, lang)}</div>
                                    <div className="ep-trace-hint">
                                      <span className="ep-trace-code">{ep.firstTurnAction}</span>
                                      <span className="ep-trace-link">{lang === "zh" ? "原始指令 ↗" : "Trace ↗"}</span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
