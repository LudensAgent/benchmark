import { Fragment, useMemo, useState } from "react";
import type { Lang, ModelEntry, ReflexEpisodeSummary } from "../types";
import { formatLatencySec, modelColor, shortModelLabel } from "../utils/format";
import { ProviderLogo, ProviderSvgGlyph } from "./ProviderLogo";

interface ReflexSectionProps {
  entries: ModelEntry[];
  lang: Lang;
  onSelectModel: (entry: ModelEntry) => void;
}

const TIERS: ReadonlyArray<{ key: "R1" | "R2" | "R3" | "R4" | "R5"; zh: string; en: string }> = [
  { key: "R1", zh: "R1 瞬杀", en: "R1 Lethal" },
  { key: "R2", zh: "R2 1v1近战", en: "R2 Melee" },
  { key: "R3", zh: "R3 远程/夹击", en: "R3 Ranged" },
  { key: "R4", zh: "R4 残血求生", en: "R4 Critical" },
  { key: "R5", zh: "R5 长文突袭", en: "R5 LongCtx" },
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

export function ReflexSection({ entries, lang, onSelectModel }: ReflexSectionProps) {
  const [hovered, setHovered] = useState<{ entry: ModelEntry; x: number; y: number } | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const reflexEntries = useMemo(
    () => entries
      .filter((e): e is ModelEntry & { reflex: NonNullable<ModelEntry["reflex"]> } => e.reflex !== undefined)
      .sort((a, b) => b.reflex.reflexScore - a.reflex.reflexScore),
    [entries],
  );

  if (reflexEntries.length === 0) return null;

  // Scatter geometry: X = First-Reflex P50 (ms, lower is faster on left), Y = Reflex Score (0..100)
  const W = 540;
  const H = 310;
  const pad = { top: 24, right: 28, bottom: 44, left: 52 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const latencies = reflexEntries
    .map(e => e.reflex.firstReflexP50Ms)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0);
  const maxLatMs = Math.max(4500, Math.ceil((Math.max(...latencies, 4000) + 400) / 500) * 500);
  const minLatMs = 0;

  const sx = (ms: number) => pad.left + ((Math.max(minLatMs, Math.min(maxLatMs, ms)) - minLatMs) / (maxLatMs - minLatMs)) * plotW;
  const sy = (score: number) => pad.top + ((100 - Math.max(0, Math.min(100, score))) / 100) * plotH;
  const fuseX = sx(2800);

  const xTicks: number[] = [];
  const tickStep = maxLatMs <= 6000 ? 1000 : 2000;
  for (let v = 0; v <= maxLatMs; v += tickStep) xTicks.push(v);

  return (
    <section id="reflex" className="page-band band-alt">
      <div className="container">
        <div className="section-head">
          <div>
            <h2 className="section-title">
              {lang === "zh" ? "实时威胁与战斗生存评测 (R1–R5)" : "Real-Time Threat & Combat Survival (R1–R5)"}
            </h2>
            <p className="section-desc">
              {lang === "zh"
                ? "100ms 步进实时战斗沙盒：模型真实思考延迟直接推进苦力怕引爆、怪物近战/射箭与岩浆掉血；击杀、撤离、筑体与脱险四条自主策略路线等价计分。"
                : "100ms-tick real-time combat sandbox: real LLM wall-clock latency advances creeper fuses, melee/arrow hits, and lava burns; fight, retreat, fortify, and hazard-clear score equally."}
            </p>
          </div>
          <div className="reflex-formula-chips">
            <span className="reflex-chip">{lang === "zh" ? "40 生存闸门 (阵亡≤20)" : "40 Survival (Dead≤20)"}</span>
            <span className="reflex-chip">{lang === "zh" ? "30 策略中立化解" : "30 Neutral Resolve"}</span>
            <span className="reflex-chip">{lang === "zh" ? "20 反应与节奏" : "20 Reflex & Tempo"}</span>
            <span className="reflex-chip">{lang === "zh" ? "10 战损与卫生" : "10 Dmg & Hygiene"}</span>
          </div>
        </div>

        <div className="plot-grid-2">
          {/* Left: Reflex Score Bars + Autonomy-Neutral Resolution Mix */}
          <div className="plot-block">
            <div className="plot-head">
              <div>
                <h3 className="plot-title">
                  {lang === "zh" ? "实时生存综合分与化解路线分布" : "Reflex Score & Resolution Mix"}
                </h3>
                <div className="plot-sub">
                  {lang === "zh" ? "10 危机场景均分 (0–100) · 点击模型查看完整档案" : "Mean across 10 crisis scenarios (0–100) · click for details"}
                </div>
              </div>
              <div className="reflex-legend-inline">
                <span className="reflex-badge reflex-badge-good">{lang === "zh" ? "击杀/脱险" : "Kill/Clear"}</span>
                <span className="reflex-badge reflex-badge-info">{lang === "zh" ? "脱离/掩体" : "Retreat/Fort"}</span>
                <span className="reflex-badge reflex-badge-warn">{lang === "zh" ? "超时" : "Timeout"}</span>
                <span className="reflex-badge reflex-badge-dead">{lang === "zh" ? "阵亡" : "Dead"}</span>
              </div>
            </div>

            <div className="reflex-bar-list">
              {reflexEntries.map(entry => {
                const r = entry.reflex;
                const color = modelColor(entry);
                const resolvedGood = r.outcomeMix.eliminated + r.outcomeMix.hazard_cleared;
                const resolvedSafe = r.outcomeMix.safely_disengaged + r.outcomeMix.fortified;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    className="reflex-bar-row"
                    onClick={() => onSelectModel(entry)}
                  >
                    <div className="reflex-bar-meta">
                      <span className="reflex-bar-name">
                        <ProviderLogo provider={entry.provider} size={14} color={color} />
                        <span>{shortModelLabel(entry)}</span>
                      </span>
                      <span className="reflex-bar-stats">
                        <strong>{r.reflexScore.toFixed(1)}</strong>
                        <span className="reflex-stat-muted">
                          {lang === "zh" ? `存活 ${r.survivalRate.toFixed(0)}%` : `Surv ${r.survivalRate.toFixed(0)}%`}
                        </span>
                        <span className="reflex-stat-muted">
                          {r.firstReflexP50Ms !== null ? formatLatencySec(r.firstReflexP50Ms) : "—"}
                        </span>
                      </span>
                    </div>
                    <div className="reflex-bar-track-wrap">
                      <div className="reflex-bar-track">
                        <div className="reflex-bar-fill" style={{ width: `${Math.max(0, Math.min(100, r.reflexScore))}%`, background: color }} />
                      </div>
                      <div className="reflex-outcome-pills" aria-label="Outcome counts">
                        {resolvedGood > 0 && <span className="reflex-badge reflex-badge-good">{resolvedGood}</span>}
                        {resolvedSafe > 0 && <span className="reflex-badge reflex-badge-info">{resolvedSafe}</span>}
                        {r.outcomeMix.timeout > 0 && <span className="reflex-badge reflex-badge-warn">{r.outcomeMix.timeout}</span>}
                        {r.outcomeMix.dead > 0 && <span className="reflex-badge reflex-badge-dead">{r.outcomeMix.dead}</span>}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: First-Reflex Speed vs Survival Danger Scatter */}
          <div className="plot-block" onMouseLeave={() => setHovered(null)}>
            <div className="plot-head">
              <div>
                <h3 className="plot-title">
                  {lang === "zh" ? "首动反应延迟 vs 实时生存分" : "First-Reflex Latency vs Survival Score"}
                </h3>
                <div className="plot-sub">
                  {lang === "zh" ? "越靠左上越强 · 虚线为贴脸苦力怕 2.8s 引爆红线" : "Top-left is best · dashed line = 2.8s point-blank creeper fuse"}
                </div>
              </div>
            </div>

            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
              {/* Danger zone right of 2.8s creeper fuse */}
              <rect
                x={fuseX}
                y={pad.top}
                width={Math.max(0, pad.left + plotW - fuseX)}
                height={plotH}
                fill="var(--critical)"
                fillOpacity={0.05}
              />
              {/* Horizontal grid */}
              {[0, 25, 50, 75, 100].map(v => {
                const y = sy(v);
                return (
                  <g key={v}>
                    <line x1={pad.left} y1={y} x2={pad.left + plotW} y2={y} stroke="var(--chart-grid)" />
                    <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize={10.5} fill="var(--muted)" fontFamily="var(--mono)">
                      {v}
                    </text>
                  </g>
                );
              })}
              {/* Vertical grid */}
              {xTicks.map(v => {
                const x = sx(v);
                return (
                  <g key={v}>
                    <line x1={x} y1={pad.top} x2={x} y2={pad.top + plotH} stroke="var(--chart-grid)" />
                    <text x={x} y={pad.top + plotH + 16} textAnchor="middle" fontSize={10.5} fill="var(--muted)" fontFamily="var(--mono)">
                      {(v / 1000).toFixed(1)}s
                    </text>
                  </g>
                );
              })}

              {/* 2.8s Creeper Fuse reference line */}
              <line
                x1={fuseX}
                y1={pad.top}
                x2={fuseX}
                y2={pad.top + plotH}
                stroke="var(--critical)"
                strokeWidth={1.5}
                strokeDasharray="4 3"
                opacity={0.75}
              />
              <text
                x={fuseX + 5}
                y={pad.top + 13}
                fontSize={10.5}
                fontWeight={600}
                fill="var(--critical)"
              >
                {lang === "zh" ? "2.8s 苦力怕引爆线" : "2.8s Creeper Fuse"}
              </text>

              {/* Axis labels */}
              <text x={pad.left + plotW / 2} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--muted)">
                {lang === "zh" ? "首动有效反应延迟 P50（秒，越左越快）" : "First Valid Reflex Latency P50 (sec, lower = faster)"}
              </text>
              <text
                x={14}
                y={pad.top + plotH / 2}
                textAnchor="middle"
                fontSize={11}
                fill="var(--muted)"
                transform={`rotate(-90 14 ${pad.top + plotH / 2})`}
              >
                {lang === "zh" ? "实时生存综合分" : "Reflex Score"}
              </text>

              {/* Model glyphs */}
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
                    style={{ cursor: "pointer" }}
                    onMouseEnter={() => setHovered({ entry, x: cx, y: cy })}
                    onFocus={() => setHovered({ entry, x: cx, y: cy })}
                    onBlur={() => setHovered(null)}
                    onClick={() => onSelectModel(entry)}
                    onKeyDown={e => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectModel(entry);
                      }
                    }}
                  >
                    <circle cx={cx} cy={cy} r={11} fill="var(--panel)" stroke={color} strokeWidth={1.8} />
                    <ProviderSvgGlyph provider={entry.provider} cx={cx} cy={cy} size={13} color={color} />
                  </g>
                );
              })}
            </svg>

            {hovered && hovered.entry.reflex && (
              <div
                className="svg-tooltip"
                style={{
                  left: hovered.x > W * 0.58 ? undefined : `${Math.min(72, (hovered.x / W) * 100 + 3)}%`,
                  right: hovered.x > W * 0.58 ? `${Math.max(4, 100 - (hovered.x / W) * 100 + 3)}%` : undefined,
                  top: `${Math.max(12, Math.min(62, (hovered.y / H) * 100))}%`,
                }}
              >
                <div className="svg-tooltip-title">{hovered.entry.displayName}</div>
                <div className="svg-tooltip-row">
                  <span>{lang === "zh" ? "实时生存分" : "Reflex Score"}</span>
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
                  <span>{lang === "zh" ? "平均思考承伤" : "Avg Think Dmg"}</span>
                  <strong>{hovered.entry.reflex.avgThinkDamageHp.toFixed(1)} HP</strong>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Row 2: R1-R5 Tier Heatmap + Expandable 10-Scenario Inspector */}
        <div className="plot-block" style={{ marginTop: 18 }}>
          <div className="plot-head">
            <div>
              <h3 className="plot-title">
                {lang === "zh" ? "R1–R5 分层危机关卡矩阵" : "R1–R5 Crisis Tier Matrix"}
              </h3>
              <div className="plot-sub">
                {lang === "zh" ? "点击任意模型行展开全部 10 个实时危机场景的首动工具、延迟与生死明细" : "Click any row to inspect all 10 live crisis episodes, first actions, latencies, and outcomes"}
              </div>
            </div>
          </div>

          <div className="table-scroll">
            <table className="lb-table reflex-tier-table">
              <thead>
                <tr>
                  <th className="left">{lang === "zh" ? "模型" : "Model"}</th>
                  <th>{lang === "zh" ? "综合分" : "Reflex"}</th>
                  <th>{lang === "zh" ? "存活率" : "Survival"}</th>
                  <th>{lang === "zh" ? "化解率" : "Resolved"}</th>
                  <th>{lang === "zh" ? "首动 P50" : "First P50"}</th>
                  <th>{lang === "zh" ? "思考承伤" : "Think Dmg"}</th>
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
                        <td className={r.survivalRate >= 80 ? "val-good" : r.survivalRate >= 60 ? "val-warn" : "val-bad"}>
                          {r.survivalRate.toFixed(0)}%
                        </td>
                        <td>{r.resolutionRate.toFixed(0)}%</td>
                        <td className={r.firstReflexP50Ms !== null && r.firstReflexP50Ms <= 2200 ? "val-good" : ""}>
                          {r.firstReflexP50Ms !== null ? formatLatencySec(r.firstReflexP50Ms) : "—"}
                        </td>
                        <td>{r.avgThinkDamageHp.toFixed(1)} HP</td>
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
                          <td colSpan={6 + TIERS.length} className="left" style={{ padding: 14, background: "var(--band)" }}>
                            <div className="reflex-episode-grid">
                              {r.episodes.map(ep => {
                                const badge = statusBadge(ep.status, lang);
                                return (
                                  <div key={ep.scenarioId} className="reflex-ep-card">
                                    <div className="reflex-ep-top">
                                      <span className="reflex-ep-id">{ep.scenarioId.split("-").slice(0, 2).join("-")}</span>
                                      <span className={`reflex-badge ${badge.cls}`}>{badge.label}</span>
                                      <strong className="reflex-ep-score">{ep.scoreTotal.toFixed(1)}</strong>
                                    </div>
                                    <div className="reflex-ep-title">{ep.title}</div>
                                    <div className="reflex-ep-metrics">
                                      <span>HP {ep.finalHp}/{ep.initialHp}</span>
                                      <span>{lang === "zh" ? "首动" : "1st"} {ep.firstReflexLatencyMs !== null ? formatLatencySec(ep.firstReflexLatencyMs) : "—"}</span>
                                      <span>{lang === "zh" ? "承伤" : "Dmg"} {ep.damageDuringThinkingHp.toFixed(1)}</span>
                                    </div>
                                    <div className="reflex-ep-action" title={ep.firstTurnAction}>{ep.firstTurnAction}</div>
                                  </div>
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
