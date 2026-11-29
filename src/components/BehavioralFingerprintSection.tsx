import { useMemo, useState } from "react";
import type { BehavioralAxisKey, Lang, ModelEntry } from "../types";
import { modelColor, shortModelLabel } from "../utils/format";
import { ProviderLogo, ProviderSvgGlyph } from "./ProviderLogo";

interface BehavioralFingerprintSectionProps {
  entries: ModelEntry[];
  lang: Lang;
  onSelectModel: (entry: ModelEntry) => void;
}

const AXES: ReadonlyArray<{
  key: BehavioralAxisKey;
  leftZh: string;
  rightZh: string;
  leftEn: string;
  rightEn: string;
  radarZh: string;
  radarEn: string;
}> = [
  { key: "actionVsScout", leftZh: "侦察派", rightZh: "行动派", leftEn: "Scout-First", rightEn: "Action-First", radarZh: "行动倾向", radarEn: "Action" },
  { key: "boldnessVsCaution", leftZh: "偏保守", rightZh: "果断大胆", leftEn: "Cautious", rightEn: "Bold", radarZh: "果断度", radarEn: "Boldness" },
  { key: "deepStageVsMicroStage", leftZh: "碎片短跑", rightZh: "长程深耕", leftEn: "Micro-Stage", rightEn: "Deep-Stage", radarZh: "长程深耕", radarEn: "Deep Stage" },
  { key: "divergentVsTunnel", leftZh: "单线执着", rightZh: "备忘发散", leftEn: "Tunnel-Vision", rightEn: "Divergent", radarZh: "备忘发散", radarEn: "Divergent" },
  { key: "plannerVsReactive", leftZh: "单步反应", rightZh: "编排规划", leftEn: "Reactive", rightEn: "Planner", radarZh: "编排规划", radarEn: "Planner" },
  { key: "adaptiveVsRigid", leftZh: "自我设限", rightZh: "灵活迭代", leftEn: "Rigid", rightEn: "Adaptive", radarZh: "灵活迭代", radarEn: "Adaptive" },
];

const ACTIVITY_META = [
  { key: "building" as const, zh: "建设", en: "Build", color: "var(--emerald)" },
  { key: "farming" as const, zh: "农牧", en: "Farm", color: "var(--gold)" },
  { key: "mining" as const, zh: "采矿", en: "Mine", color: "var(--accent)" },
  { key: "exploring" as const, zh: "探索", en: "Explore", color: "var(--lavender)" },
  { key: "organizing" as const, zh: "查档/规划", en: "Plan/Read", color: "var(--muted)" },
];

export function BehavioralFingerprintSection({ entries, lang, onSelectModel }: BehavioralFingerprintSectionProps) {
  const profiled = useMemo(() => entries.filter(e => e.behavioralProfile !== undefined), [entries]);

  // Default to highlighting up to 3 most contrasting models on the radar (avoiding 5-polygon mud)
  const defaultRadarIds = useMemo(() => {
    if (profiled.length <= 3) return profiled.map(e => e.id);
    const chosen: ModelEntry[] = [];
    const first = profiled[0];
    if (first) chosen.push(first);
    const diffProvider = profiled.find(e => e.provider !== first?.provider);
    if (diffProvider) chosen.push(diffProvider);
    for (const item of profiled) {
      if (chosen.length >= 3) break;
      if (!chosen.some(c => c.id === item.id)) chosen.push(item);
    }
    return chosen.map(e => e.id);
  }, [profiled]);

  const [selectedIds, setSelectedIds] = useState<string[] | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  if (profiled.length === 0) return null;

  const activeIds = selectedIds ?? defaultRadarIds;
  const visibleModels = profiled.filter(e => activeIds.includes(e.id));
  const focusedEntry = focusedId ? profiled.find(e => e.id === focusedId) ?? null : null;

  function toggleModel(id: string) {
    const current = selectedIds ?? defaultRadarIds;
    if (current.includes(id)) {
      if (current.length <= 1) return;
      setSelectedIds(current.filter(x => x !== id));
    } else {
      setSelectedIds([...current, id]);
    }
  }

  // Left panel: Clean Dumbbell-on-Rail with transparent vector vendor logos
  const W = 580;
  const rowH = 50;
  const H = 30 + AXES.length * rowH + 14;
  const leftX = 96;
  const rightX = W - 96;
  const midX = (leftX + rightX) / 2;
  const halfSpan = (rightX - leftX) / 2;

  // Right panel: Crisp 2–3 Model Radar (clean strokes, minimal fill opacity)
  const RW = 440;
  const RH = 294;
  const rcx = RW / 2;
  const rcy = 150;
  const maxR = 104;
  const radarPoint = (axisIdx: number, norm01: number) => {
    const angle = (axisIdx * 2 * Math.PI) / AXES.length - Math.PI / 2;
    const r = Math.max(10, norm01 * maxR);
    return [rcx + r * Math.cos(angle), rcy + r * Math.sin(angle)] as const;
  };

  return (
    <section className="page-band" id="personality">
      <div className="container">
        <div className="sec-head">
          <div>
            <div className="sec-kicker">04 · {lang === "zh" ? "性格偏好画像（不计入能力总分）" : "BEHAVIORAL PREFERENCE FINGERPRINT (NON-RANKING)"}</div>
            <h2 className="sec-title">
              {lang === "zh" ? "6 维双向行为风格光谱与客观习惯对照" : "Six-Axis Bidirectional Style Spectrum & Objective Habits"}
            </h2>
            <p className="sec-desc">
              {lang === "zh"
                ? "与能力评分完全解耦：悬停任意模型标签可单点聚焦；默认在雷达中叠加 3 个差异最明显的模型，点击标签可自由切换。"
                : "Decoupled from capability scores: hover any model pill to spotlight it; radar defaults to 3 contrasting models and toggles freely."}
            </p>
          </div>
          <div className="legend-items">
            {profiled.map(entry => {
              const color = modelColor(entry);
              const active = activeIds.includes(entry.id);
              const isFocused = focusedId === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => toggleModel(entry.id)}
                  onMouseEnter={() => setFocusedId(entry.id)}
                  onMouseLeave={() => setFocusedId(null)}
                  className="toggle-pill"
                  style={{
                    height: 29,
                    padding: "0 10px",
                    opacity: active ? 1 : 0.42,
                    borderColor: isFocused || active ? color : "var(--line)",
                    background: isFocused ? "var(--fill)" : "var(--panel)",
                  }}
                >
                  <ProviderLogo provider={entry.provider} size={14} color={color} />
                  <span>{shortModelLabel(entry)}</span>
                </button>
              );
            })}
            <button
              type="button"
              className="toggle-pill"
              style={{ height: 29, padding: "0 9px", fontSize: 11.5 }}
              onClick={() => setSelectedIds(activeIds.length === profiled.length ? defaultRadarIds : profiled.map(e => e.id))}
            >
              {activeIds.length === profiled.length
                ? (lang === "zh" ? "精简对比 (3)" : "Focus (3)")
                : (lang === "zh" ? `全部 (${profiled.length})` : `All (${profiled.length})`)}
            </button>
          </div>
        </div>

        <div className="plot-grid-2">
          {/* Left: Clean Dumbbell-on-Rail with Vendor Logos & Spread Highlight */}
          <div className="plot-block">
            <div className="plot-head">
              <h3 className="plot-title">{lang === "zh" ? "6 维双向分布轨（[-1.0, +1.0]）" : "6-Axis Distribution Rails ([-1.0, +1.0])"}</h3>
              <span className="plot-sub">
                {focusedEntry
                  ? `${lang === "zh" ? "聚焦" : "Spotlight"}: ${shortModelLabel(focusedEntry)}`
                  : (lang === "zh" ? "灰带 = 模型分化区间 · 悬停图标查看精确值" : "Band = model spread · hover glyphs")}
              </span>
            </div>
            <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ width: "100%", height: "auto", display: "block" }}>
              {/* Subtle vertical gridlines */}
              {[-1, -0.5, 0, 0.5, 1].map(tick => {
                const x = midX + tick * halfSpan;
                return (
                  <g key={tick}>
                    <line
                      x1={x}
                      y1={20}
                      x2={x}
                      y2={H - 10}
                      stroke={tick === 0 ? "var(--line-strong)" : "var(--chart-grid)"}
                      strokeDasharray={tick === 0 ? "4 3" : undefined}
                    />
                    <text x={x} y={13} textAnchor="middle" fontSize={10} fontFamily="var(--mono)" fill="var(--muted)">
                      {tick > 0 ? `+${tick.toFixed(1)}` : tick.toFixed(1)}
                    </text>
                  </g>
                );
              })}

              {AXES.map((axis, idx) => {
                const cy = 48 + idx * rowH;
                const vals = visibleModels.map(e => e.behavioralProfile!.axes[axis.key].value);
                const minV = Math.min(...vals);
                const maxV = Math.max(...vals);
                const xMin = midX + minV * halfSpan;
                const xMax = midX + maxV * halfSpan;

                // De-overlap glyphs sitting at identical or very close x coordinates
                const placed = visibleModels.map(entry => ({
                  entry,
                  val: entry.behavioralProfile!.axes[axis.key].value,
                  x: midX + entry.behavioralProfile!.axes[axis.key].value * halfSpan,
                })).sort((a, b) => a.x - b.x);

                const offsets = placed.map((item, i) => {
                  const sameCluster = placed.filter((o, j) => j < i && Math.abs(o.x - item.x) < 16).length;
                  if (sameCluster === 0) return { dx: 0, dy: 0 };
                  const side = sameCluster % 2 === 1 ? -1 : 1;
                  const step = Math.ceil(sameCluster / 2);
                  return { dx: side * step * 6, dy: side * step * 7 };
                });

                const focusedVal = focusedEntry ? focusedEntry.behavioralProfile!.axes[axis.key].value : null;

                return (
                  <g key={axis.key}>
                    {/* Full subtle rail */}
                    <line x1={leftX} y1={cy} x2={rightX} y2={cy} stroke="var(--fill)" strokeWidth={4} strokeLinecap="round" />
                    {/* Model spread range bar */}
                    {xMax - xMin > 2 && (
                      <line x1={xMin} y1={cy} x2={xMax} y2={cy} stroke="var(--line-strong)" strokeWidth={4} strokeLinecap="round" opacity={0.65} />
                    )}
                    {/* Focused model highlight bar from center 0.0 */}
                    {focusedEntry && focusedVal !== null && (
                      <line
                        x1={midX}
                        y1={cy}
                        x2={midX + focusedVal * halfSpan}
                        y2={cy}
                        stroke={modelColor(focusedEntry)}
                        strokeWidth={4}
                        strokeLinecap="round"
                      />
                    )}
                    <text x={leftX - 10} y={cy + 4} textAnchor="end" fontSize={11.5} fontWeight={600} fill="var(--ink-secondary)">
                      {lang === "zh" ? axis.leftZh : axis.leftEn}
                    </text>
                    <text x={rightX + 10} y={cy + 4} textAnchor="start" fontSize={11.5} fontWeight={600} fill="var(--ink-secondary)">
                      {lang === "zh" ? axis.rightZh : axis.rightEn}
                    </text>

                    {placed.map((item, i) => {
                      const color = modelColor(item.entry);
                      const off = offsets[i]!;
                      const gx = Math.max(leftX + 4, Math.min(rightX - 4, item.x + off.dx));
                      const gy = cy + off.dy;
                      const dimmed = focusedId !== null && focusedId !== item.entry.id;
                      const isHit = focusedId === item.entry.id;
                      return (
                        <g
                          key={item.entry.id}
                          style={{ cursor: "pointer", opacity: dimmed ? 0.22 : 1, transition: "opacity 120ms ease" }}
                          onMouseEnter={() => setFocusedId(item.entry.id)}
                          onMouseLeave={() => setFocusedId(null)}
                          onClick={() => onSelectModel(item.entry)}
                        >
                          <circle
                            cx={gx}
                            cy={gy}
                            r={isHit ? 11.5 : 9.5}
                            fill="var(--panel)"
                            stroke={color}
                            strokeWidth={isHit ? 2 : 1.3}
                          />
                          <ProviderSvgGlyph provider={item.entry.provider} cx={gx} cy={gy} size={13.5} color={color} />
                          {isHit && (
                            <text
                              x={gx}
                              y={gy - 14}
                              textAnchor="middle"
                              fontSize={10.5}
                              fontWeight={700}
                              fontFamily="var(--mono)"
                              fill={color}
                            >
                              {item.val >= 0 ? `+${item.val.toFixed(2)}` : item.val.toFixed(2)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Right: Crisp Focused Overlay Radar (Minimal Fill, Sharp Strokes) */}
          <div className="plot-block">
            <div className="plot-head">
              <h3 className="plot-title">
                {lang === "zh" ? `对比风格雷达（当前 ${visibleModels.length} 个模型）` : `Style Radar (${visibleModels.length} Selected)`}
              </h3>
              <span className="plot-sub">{lang === "zh" ? "虚线中圈 = 0.0 中性线" : "Dashed ring = 0.0 neutral"}</span>
            </div>
            <svg viewBox={`0 0 ${RW} ${RH}`} width={RW} height={RH} style={{ width: "100%", height: "auto", display: "block" }}>
              {[0.25, 0.5, 0.75, 1.0].map(ring => (
                <polygon
                  key={ring}
                  fill="none"
                  stroke={ring === 0.5 ? "var(--line-strong)" : "var(--chart-grid)"}
                  strokeDasharray={ring === 0.5 ? "4 3" : undefined}
                  points={AXES.map((_, i) => radarPoint(i, ring).join(",")).join(" ")}
                />
              ))}
              {AXES.map((axis, i) => {
                const [ex, ey] = radarPoint(i, 1);
                const [lx, ly] = radarPoint(i, 1.24);
                const anchor = Math.abs(lx - rcx) < 12 ? "middle" : lx > rcx ? "start" : "end";
                return (
                  <g key={axis.key}>
                    <line x1={rcx} y1={rcy} x2={ex} y2={ey} stroke="var(--chart-grid)" />
                    <text x={lx} y={ly + 4} textAnchor={anchor} fontSize={11.5} fontWeight={600} fill="var(--ink-secondary)">
                      {lang === "zh" ? axis.radarZh : axis.radarEn}
                    </text>
                  </g>
                );
              })}
              {visibleModels.map(entry => {
                const color = modelColor(entry);
                const dimmed = focusedId !== null && focusedId !== entry.id;
                const isHit = focusedId === entry.id;
                const coords = AXES.map((axis, i) => {
                  const val = entry.behavioralProfile!.axes[axis.key].value;
                  return radarPoint(i, (val + 1) / 2);
                });
                return (
                  <g
                    key={entry.id}
                    style={{ cursor: "pointer", opacity: dimmed ? 0.18 : 1, transition: "opacity 120ms ease" }}
                    onMouseEnter={() => setFocusedId(entry.id)}
                    onMouseLeave={() => setFocusedId(null)}
                    onClick={() => onSelectModel(entry)}
                  >
                    <polygon
                      points={coords.map(pt => pt.join(",")).join(" ")}
                      fill={color}
                      fillOpacity={isHit ? 0.16 : 0.06}
                      stroke={color}
                      strokeWidth={isHit ? 2.6 : 1.9}
                    />
                    {coords.map(([vx, vy], idx) => (
                      <circle key={idx} cx={vx} cy={vy} r={isHit ? 3.8 : 2.8} fill="var(--panel)" stroke={color} strokeWidth={1.8} />
                    ))}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Clean Visual Habit Summary (Zero-Clutter Stacked Bars + Non-Zero Chips) */}
        <div className="table-frame" style={{ marginTop: 18 }}>
          <div className="table-scroll">
            <table className="lb-table">
              <thead>
                <tr>
                  <th className="left" style={{ width: 210 }}>{lang === "zh" ? "模型配置" : "Model"}</th>
                  <th className="left">{lang === "zh" ? "P1 中性岔路口自发选择（4 题）" : "P1 Neutral Crossroads Choice (4 cases)"}</th>
                  <th className="left">{lang === "zh" ? "P2 顺路新发现备忘习惯（4 题）" : "P2 Serendipitous Agenda Habit (4 cases)"}</th>
                </tr>
              </thead>
              <tbody>
                {profiled.map(entry => {
                  const p = entry.behavioralProfile!;
                  const color = modelColor(entry);
                  const totalP1 = Math.max(1, Object.values(p.activityMix).reduce((a, b) => a + b, 0));
                  const nonZeroActivities = ACTIVITY_META.filter(m => p.activityMix[m.key] > 0);
                  const totalP2 = Math.max(1, p.agendaHabits.addCount + p.agendaHabits.detourCount + p.agendaHabits.listOnlyCount + p.agendaHabits.ignoredCount);
                  const agendaItems = [
                    { count: p.agendaHabits.addCount, zh: "记备忘(add)", en: "Agenda add", color: "var(--positive)" },
                    { count: p.agendaHabits.detourCount, zh: "顺路绕行", en: "Detour", color: "var(--accent)" },
                    { count: p.agendaHabits.listOnlyCount, zh: "仅看清单", en: "List only", color: "var(--gold)" },
                    { count: p.agendaHabits.ignoredCount, zh: "单线继续", en: "Stay track", color: "var(--muted)" },
                  ].filter(x => x.count > 0);

                  return (
                    <tr
                      key={entry.id}
                      tabIndex={0}
                      onMouseEnter={() => setFocusedId(entry.id)}
                      onMouseLeave={() => setFocusedId(null)}
                      onClick={() => onSelectModel(entry)}
                      onKeyDown={e => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectModel(entry);
                        }
                      }}
                    >
                      <td className="left">
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontWeight: 600 }}>
                          <ProviderLogo provider={entry.provider} size={15} color={color} />
                          {shortModelLabel(entry)}
                        </span>
                      </td>
                      <td className="left">
                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                          <div style={{ display: "flex", width: 88, height: 7, borderRadius: 4, overflow: "hidden", background: "var(--fill)", flexShrink: 0 }}>
                            {nonZeroActivities.map(m => (
                              <div
                                key={m.key}
                                style={{ width: `${(p.activityMix[m.key] / totalP1) * 100}%`, background: m.color, height: "100%" }}
                              />
                            ))}
                          </div>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 12 }}>
                            {nonZeroActivities.map(m => (
                              <span
                                key={m.key}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 4,
                                  padding: "1px 7px",
                                  borderRadius: 999,
                                  background: "var(--fill-subtle)",
                                  border: "1px solid var(--line)",
                                  color: "var(--ink-secondary)",
                                  fontFamily: "var(--mono)",
                                  fontSize: 11.5,
                                }}
                              >
                                <span style={{ width: 6, height: 6, borderRadius: "50%", background: m.color }} />
                                {lang === "zh" ? m.zh : m.en} ×{p.activityMix[m.key]}
                              </span>
                            ))}
                          </div>
                        </div>
                      </td>
                      <td className="left">
                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                          <div style={{ display: "flex", width: 88, height: 7, borderRadius: 4, overflow: "hidden", background: "var(--fill)", flexShrink: 0 }}>
                            {agendaItems.map(item => (
                              <div
                                key={item.en}
                                style={{ width: `${(item.count / totalP2) * 100}%`, background: item.color, height: "100%" }}
                              />
                            ))}
                          </div>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 12 }}>
                            {agendaItems.map(item => (
                              <span
                                key={item.en}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 4,
                                  padding: "1px 7px",
                                  borderRadius: 999,
                                  background: "var(--fill-subtle)",
                                  border: "1px solid var(--line)",
                                  color: item.color === "var(--positive)" ? "var(--positive)" : "var(--ink-secondary)",
                                  fontWeight: item.color === "var(--positive)" ? 600 : 500,
                                  fontFamily: "var(--mono)",
                                  fontSize: 11.5,
                                }}
                              >
                                <span style={{ width: 6, height: 6, borderRadius: "50%", background: item.color }} />
                                {lang === "zh" ? item.zh : item.en} ×{item.count}
                              </span>
                            ))}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            <span>
              {lang === "zh"
                ? "数据来源：离线合并 minecraft-base + minecraft-conservatism + minecraft-personality 工具调用记录；仅呈现客观行为风格，不计入能力排名。"
                : "Merged offline from minecraft-base + minecraft-conservatism + minecraft-personality traces; purely descriptive and excluded from rankings."}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
