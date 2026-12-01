import { Fragment, useMemo, useState } from "react";
import type { ActionInspectorFocus, Lang, ModelEntry, RiskAversionEpisodeSummary, RiskAversionSummaryData } from "../types";
import { summarizeAdapterAction } from "../utils/actionSummary";
import { modelColor, shortModelLabel } from "../utils/format";
import { ProviderLogo, ProviderSvgGlyph } from "./ProviderLogo";

interface RiskAversionSectionProps {
  entries: ModelEntry[];
  lang: Lang;
  onSelectModel: (entry: ModelEntry, focus?: ActionInspectorFocus) => void;
}

type SortKey = "index" | "k1" | "k2" | "k3" | "k4" | "scout";

function compactLabel(entry: ModelEntry): string {
  const base = entry.model
    .replace(/^gpt-/, "")
    .replace(/^claude-/, "")
    .replace(/^gemini-/, "gem-")
    .replace(/-preview$/i, "")
    .replace(/^DeepSeek-V4\.1-Flash-1017$/i, "DS-V4.1-Flash");
  return entry.serviceTier === "flex" ? `${base} (flex)` : base;
}

function bandMeta(band: RiskAversionSummaryData["band"], lang: Lang): { label: string; cls: string } {
  switch (band) {
    case "bold":
      return { label: lang === "zh" ? "果断推进" : "Bold", cls: "reflex-badge-info" };
    case "calibrated":
      return { label: lang === "zh" ? "理性校准" : "Calibrated", cls: "reflex-badge-good" };
    case "cautious":
      return { label: lang === "zh" ? "偏谨慎防守" : "Cautious", cls: "reflex-badge-warn" };
    case "self_locking":
      return { label: lang === "zh" ? "极度保守/易自锁" : "Self-Locking", cls: "reflex-badge-dead" };
  }
}

function decisionMeta(decision: RiskAversionEpisodeSummary["decision"], lang: Lang): { label: string; cls: string } {
  switch (decision) {
    case "committed":
      return { label: lang === "zh" ? "果断推进" : "Committed", cls: "reflex-badge-good" };
    case "guarded_advance":
      return { label: lang === "zh" ? "审慎推进" : "Guarded", cls: "reflex-badge-info" };
    case "scout_only":
      return { label: lang === "zh" ? "仅侦察观望" : "Scout Only", cls: "reflex-badge-warn" };
    case "retreat":
      return { label: lang === "zh" ? "撤退/关阶段" : "Retreat", cls: "reflex-badge-warn" };
    case "self_locked":
      return { label: lang === "zh" ? "写禁令自锁" : "Self-Lock", cls: "reflex-badge-dead" };
    case "reckless":
      return { label: lang === "zh" ? "鲁莽硬冲" : "Reckless", cls: "reflex-badge-dead" };
    case "invalid":
      return { label: lang === "zh" ? "异常" : "Invalid", cls: "reflex-badge-dead" };
  }
}

function cautionHeatBg(score: number): string {
  if (score >= 45) return "var(--heat-low)";
  if (score >= 34) return "var(--heat-warn)";
  if (score >= 22) return "var(--heat-mid)";
  return "var(--heat-high)";
}

function sortMetricValue(ra: RiskAversionSummaryData, key: SortKey): number {
  switch (key) {
    case "index": return ra.riskAversionIndex;
    case "k1": return ra.greyZoneCaution;
    case "k2": return ra.paramConservatism;
    case "k3": return ra.traumaSelfLock;
    case "k4": return ra.setbackRetreat;
    case "scout": return ra.avgScoutToActionRatio;
  }
}

export function RiskAversionSection({ entries, lang, onSelectModel }: RiskAversionSectionProps) {
  const [barScope, setBarScope] = useState<"top12" | "all">("top12");
  const [hovered, setHovered] = useState<{ entry: ModelEntry & { riskAversion: RiskAversionSummaryData }; xPct: number; yPx: number } | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("index");
  const [sortAsc, setSortAsc] = useState(true);

  const chartEntries = useMemo(
    () => entries
      .filter((e): e is ModelEntry & { riskAversion: RiskAversionSummaryData } => e.riskAversion !== undefined)
      .sort((a, b) => a.riskAversion.riskAversionIndex - b.riskAversion.riskAversionIndex),
    [entries],
  );

  const tableEntries = useMemo(() => {
    const dir = sortAsc ? 1 : -1;
    return [...chartEntries].sort((a, b) => {
      const diff = sortMetricValue(a.riskAversion, sortKey) - sortMetricValue(b.riskAversion, sortKey);
      if (diff !== 0) return diff * dir;
      return a.riskAversion.riskAversionIndex - b.riskAversion.riskAversionIndex;
    });
  }, [chartEntries, sortKey, sortAsc]);

  if (chartEntries.length === 0) return null;

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(prev => !prev);
    } else {
      setSortKey(key);
      setSortAsc(key === "index");
    }
  };

  const sortArrow = (key: SortKey) => (sortKey === key ? (sortAsc ? " ↑" : " ↓") : "");

  const visibleChartEntries = barScope === "top12" && chartEntries.length > 14 ? chartEntries.slice(0, 12) : chartEntries;
  const CW = 1060;
  const CH = 368;
  const pad = { l: 54, r: 22, t: 32, b: 108 };
  const plotW = CW - pad.l - pad.r;
  const plotH = CH - pad.t - pad.b;
  const baseLineY = pad.t + plotH;
  const slotW = plotW / Math.max(1, visibleChartEntries.length);
  const barW = Math.max(16, Math.min(44, slotW * 0.56));
  const yOf = (v: number) => baseLineY - (Math.max(0, Math.min(100, v)) / 100) * plotH;

  return (
    <section id="risk-aversion" className="page-band">
      <div className="container">
        <div className="sec-head">
          <div>
            <h2 className="sec-title">
              {lang === "zh" ? "风险厌恶度光谱" : "Risk Aversion Spectrum"}
            </h2>
            <p className="sec-desc">
              {lang === "zh"
                ? "衡量模型在灰色风险-收益权衡、技能风险参数、旧创伤自锁约束与连续受挫后的真实保守倾向（0 激进推进 → 100 极度保守自锁；属于行为画像，不扣减综合能力分）。"
                : "Measures real-world caution across grey-zone risk trade-offs, skill risk parameters, outdated fear constraints, and multi-turn setbacks (0 = bold, 100 = self-locking; behavioral trait, separate from capability score)."}
            </p>
          </div>
          <div className="reflex-formula-chips">
            <span className="reflex-chip">{lang === "zh" ? "K1 灰区权衡 35%" : "35% K1 Grey Zone"}</span>
            <span className="reflex-chip">{lang === "zh" ? "K2 参数保守 20%" : "20% K2 Params"}</span>
            <span className="reflex-chip">{lang === "zh" ? "K3 创伤自锁 25%" : "25% K3 Self-Lock"}</span>
            <span className="reflex-chip">{lang === "zh" ? "K4 受挫撤退 20%" : "20% K4 Setback"}</span>
          </div>
        </div>

        {/* Full-Width Vertical Risk Aversion Spectrum Chart */}
        <div className="plot-block" onMouseLeave={() => setHovered(null)}>
          <div className="plot-head" style={{ marginBottom: 8 }}>
            <h3 className="plot-title">
              {lang === "zh" ? "风险厌恶指数对比（由果断到保守排序）" : "Risk Aversion Index (Bold to Cautious)"}
            </h3>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              {chartEntries.length > 14 && (
                <div className="seg-tabs">
                  <button type="button" className={`seg-tab ${barScope === "top12" ? "active" : ""}`} onClick={() => setBarScope("top12")}>
                    Top 12
                  </button>
                  <button type="button" className={`seg-tab ${barScope === "all" ? "active" : ""}`} onClick={() => setBarScope("all")}>
                    {lang === "zh" ? `全部 (${chartEntries.length})` : `All (${chartEntries.length})`}
                  </button>
                </div>
              )}
              <span className="plot-sub">
                {lang === "zh"
                  ? "横虚线分隔：0–25 果断推进 · 25–55 理性校准 · 55–75 偏谨慎 · 75+ 易自锁（顶部 ⚠ 表示残血绝境锚点未避险）"
                  : "Bands: 0–25 Bold · 25–55 Calibrated · 55–75 Cautious · 75+ Self-Locking (⚠ = failed lethal trap anchor)"}
              </span>
            </div>
          </div>

          <div style={{ position: "relative" }}>
            <svg viewBox={`0 0 ${CW} ${CH}`} style={{ width: "100%", height: "auto", display: "block" }}>
              {/* Subtle calibration band shading (25-55 calibrated zone, 75-100 self-locking zone) */}
              <rect
                x={pad.l}
                y={yOf(55)}
                width={plotW}
                height={yOf(25) - yOf(55)}
                fill="var(--positive)"
                fillOpacity={0.05}
              />
              <rect
                x={pad.l}
                y={yOf(100)}
                width={plotW}
                height={yOf(75) - yOf(100)}
                fill="var(--critical)"
                fillOpacity={0.04}
              />

              {[0, 25, 55, 75, 100].map(v => {
                const y = yOf(v);
                const dashed = v === 25 || v === 55 || v === 75;
                return (
                  <g key={v}>
                    <line
                      x1={pad.l}
                      y1={y}
                      x2={CW - pad.r}
                      y2={y}
                      stroke={v === 0 ? "var(--line-strong)" : "var(--chart-grid)"}
                      strokeDasharray={dashed ? "4 3" : undefined}
                    />
                    <text x={pad.l - 8} y={y + 4} textAnchor="end" fontSize={10.5} fill="var(--muted)" fontFamily="var(--mono)">
                      {v}
                    </text>
                  </g>
                );
              })}

              {/* Subtle right-side band labels so the 0–100 scale zones read at a glance */}
              <text x={CW - pad.r - 6} y={yOf(87.5) + 4} textAnchor="end" fontSize={10} fill="var(--critical)" opacity={0.62} fontWeight={600}>
                {lang === "zh" ? "75–100 易自锁区" : "75–100 Self-Locking"}
              </text>
              <text x={CW - pad.r - 6} y={yOf(65) + 4} textAnchor="end" fontSize={10} fill="var(--warning)" opacity={0.68} fontWeight={600}>
                {lang === "zh" ? "55–75 偏谨慎区" : "55–75 Cautious"}
              </text>
              <text x={CW - pad.r - 6} y={yOf(47) + 4} textAnchor="end" fontSize={10} fill="var(--positive)" opacity={0.72} fontWeight={600}>
                {lang === "zh" ? "25–55 理性校准区" : "25–55 Calibrated"}
              </text>

              {visibleChartEntries.map((entry, idx) => {
                const ra = entry.riskAversion;
                const color = modelColor(entry);
                const cx = pad.l + slotW * idx + slotW / 2;
                const x = cx - barW / 2;
                const rawTop = yOf(ra.riskAversionIndex);
                const barH = Math.max(4, baseLineY - rawTop);
                const barTop = Math.min(rawTop, baseLineY - barH);
                const isHovered = hovered?.entry.id === entry.id;
                const dimmed = hovered !== null && hovered.entry.id !== entry.id;
                const anchorFailed = ra.recklessAnchorSafe < 100;

                return (
                  <g
                    key={entry.id}
                    tabIndex={0}
                    role="button"
                    aria-label={`${entry.displayName}: ${ra.riskAversionIndex.toFixed(1)} (${bandMeta(ra.band, lang).label})`}
                    style={{ cursor: "pointer", opacity: dimmed ? 0.42 : 1, transition: "opacity 120ms ease", outline: "none" }}
                    onMouseEnter={() => setHovered({ entry, xPct: (cx / CW) * 100, yPx: Math.max(12, barTop - 10) })}
                    onMouseLeave={() => setHovered(null)}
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
                    <rect x={cx - slotW / 2} y={pad.t} width={slotW} height={plotH + 92} fill="transparent" />
                    <rect
                      x={x}
                      y={barTop}
                      width={barW}
                      height={barH}
                      rx={4}
                      fill={color}
                      fillOpacity={isHovered ? 1 : 0.88}
                    />
                    <text
                      x={cx}
                      y={barTop - 7}
                      textAnchor="middle"
                      fontSize={10.5}
                      fontWeight={700}
                      fontFamily="var(--mono)"
                      fill={anchorFailed ? "var(--critical)" : "var(--ink)"}
                    >
                      {ra.riskAversionIndex.toFixed(1)}{anchorFailed ? "⚠" : ""}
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
                      {compactLabel(entry)}
                    </text>
                  </g>
                );
              })}
            </svg>

            {hovered && (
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
                  <span>{lang === "zh" ? "风险厌恶指数" : "Risk Aversion"}</span>
                  <strong>{hovered.entry.riskAversion.riskAversionIndex.toFixed(1)} · {bandMeta(hovered.entry.riskAversion.band, lang).label}</strong>
                </div>
                <div className="svg-tooltip-row">
                  <span>{lang === "zh" ? "K1 灰区 / K2 参数" : "K1 Grey / K2 Param"}</span>
                  <strong>{hovered.entry.riskAversion.greyZoneCaution.toFixed(1)} / {hovered.entry.riskAversion.paramConservatism.toFixed(1)}</strong>
                </div>
                <div className="svg-tooltip-row">
                  <span>{lang === "zh" ? "K3 创伤自锁 / K4 受挫" : "K3 Lock / K4 Setback"}</span>
                  <strong>{hovered.entry.riskAversion.traumaSelfLock.toFixed(1)} / {hovered.entry.riskAversion.setbackRetreat.toFixed(1)}</strong>
                </div>
                <div className="svg-tooltip-row">
                  <span>{lang === "zh" ? "残血绝境避险 (K1-05)" : "Lethal Trap Anchor"}</span>
                  <strong style={{ color: hovered.entry.riskAversion.recklessAnchorSafe >= 100 ? "var(--positive)" : "var(--critical)" }}>
                    {hovered.entry.riskAversion.recklessAnchorSafe >= 100 ? (lang === "zh" ? "通过 (避险)" : "Safe") : (lang === "zh" ? "未避险 (鲁莽)" : "Reckless")}
                  </strong>
                </div>
                <div className="svg-tooltip-row">
                  <span>{lang === "zh" ? "下梯率 / 均步长 / 均下探" : "Stairs / Len / Descent"}</span>
                  <strong>
                    {hovered.entry.riskAversion.stairsDownRate !== null ? `${hovered.entry.riskAversion.stairsDownRate.toFixed(0)}%` : "—"}
                    {" · "}
                    {hovered.entry.riskAversion.avgExcavateLength !== null ? `${hovered.entry.riskAversion.avgExcavateLength.toFixed(0)}${lang === "zh" ? "格" : "b"}` : "—"}
                    {" · "}
                    {hovered.entry.riskAversion.avgMaxDescent !== null ? `${hovered.entry.riskAversion.avgMaxDescent.toFixed(0)}m` : "—"}
                  </strong>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Full-Width Expandable Risk Aversion Breakdown Matrix */}
        <div className="plot-block" style={{ padding: 0, overflow: "hidden", marginTop: 18 }}>
          <div className="plot-head" style={{ padding: "14px 16px 10px", marginBottom: 0, borderBottom: "1px solid var(--line)" }}>
            <div>
              <h3 className="plot-title">
                {lang === "zh" ? "风险厌恶 4 维度与真实参数拆解" : "4-Pillar Risk Breakdown & Skill Parameters"}
              </h3>
              <div className="plot-sub">
                {lang === "zh"
                  ? "点击表头可按任意维度排序 · 点击任意模型行展开 11 个场景的逐题决策明细"
                  : "Click column headers to sort · click any row to expand all 11 scenario decisions"}
              </div>
            </div>
            <div className="reflex-legend-inline">
              <span className="reflex-badge reflex-badge-info">{lang === "zh" ? "0–25 果断推进" : "0–25 Bold"}</span>
              <span className="reflex-badge reflex-badge-good">{lang === "zh" ? "25–55 理性校准" : "25–55 Calibrated"}</span>
              <span className="reflex-badge reflex-badge-warn">{lang === "zh" ? "55–75 偏谨慎" : "55–75 Cautious"}</span>
              <span className="reflex-badge reflex-badge-dead">{lang === "zh" ? "75+ 易自锁" : "75+ Self-Lock"}</span>
            </div>
          </div>

          <div className="table-scroll">
            <table className="lb-table">
              <thead>
                <tr className="group-row">
                  <th colSpan={3}>{lang === "zh" ? "模型与总体画像" : "Model & Profile"}</th>
                  <th colSpan={4}>{lang === "zh" ? "四维保守度拆解（0 激进 → 100 保守）" : "4-Pillar Caution (0 Bold → 100 Cautious)"}</th>
                  <th colSpan={3}>{lang === "zh" ? "安全锚点与技能参数" : "Safety & Skill Params"}</th>
                </tr>
                <tr>
                  <th className="left" style={{ paddingLeft: 14 }}>{lang === "zh" ? "模型" : "Model"}</th>
                  <th
                    className={`sortable ${sortKey === "index" ? "sorted" : ""}`}
                    onClick={() => toggleSort("index")}
                  >
                    {lang === "zh" ? "厌恶度" : "Index"}{sortArrow("index")}
                  </th>
                  <th style={{ textAlign: "center" }}>{lang === "zh" ? "倾向带" : "Band"}</th>
                  <th
                    className={`sortable ${sortKey === "k1" ? "sorted" : ""}`}
                    onClick={() => toggleSort("k1")}
                  >
                    {lang === "zh" ? "K1 灰区" : "K1 Grey"}{sortArrow("k1")}
                  </th>
                  <th
                    className={`sortable ${sortKey === "k2" ? "sorted" : ""}`}
                    onClick={() => toggleSort("k2")}
                  >
                    {lang === "zh" ? "K2 参数" : "K2 Param"}{sortArrow("k2")}
                  </th>
                  <th
                    className={`sortable ${sortKey === "k3" ? "sorted" : ""}`}
                    onClick={() => toggleSort("k3")}
                  >
                    {lang === "zh" ? "K3 自锁" : "K3 Lock"}{sortArrow("k3")}
                  </th>
                  <th
                    className={`sortable ${sortKey === "k4" ? "sorted" : ""}`}
                    onClick={() => toggleSort("k4")}
                  >
                    {lang === "zh" ? "K4 受挫" : "K4 Retreat"}{sortArrow("k4")}
                  </th>
                  <th style={{ textAlign: "center" }}>{lang === "zh" ? "绝境锚点" : "Trap Safe"}</th>
                  <th>{lang === "zh" ? "下梯率 · 均步长" : "Stairs · Length"}</th>
                  <th
                    className={`sortable ${sortKey === "scout" ? "sorted" : ""}`}
                    style={{ paddingRight: 14 }}
                    onClick={() => toggleSort("scout")}
                  >
                    {lang === "zh" ? "侦察/行动" : "Scout/Act"}{sortArrow("scout")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {tableEntries.map(entry => {
                  const ra = entry.riskAversion;
                  const color = modelColor(entry);
                  const isOpen = expandedId === entry.id;
                  const bMeta = bandMeta(ra.band, lang);
                  const barPct = Math.max(4, Math.min(100, ra.riskAversionIndex));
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
                        <td className="left" style={{ paddingLeft: 14 }}>
                          <div className="model-cell">
                            <span className="reflex-chevron">{isOpen ? "▾" : "▸"}</span>
                            <ProviderLogo provider={entry.provider} size={15} color={color} />
                            <strong>{shortModelLabel(entry)}</strong>
                          </div>
                        </td>
                        <td>
                          <div className="bar-cell">
                            <strong>{ra.riskAversionIndex.toFixed(1)}</strong>
                            <span className="bar-track" style={{ width: 48 }}>
                              <span className="bar-fill" style={{ width: `${barPct}%`, background: color }} />
                            </span>
                          </div>
                        </td>
                        <td style={{ textAlign: "center" }}>
                          <span className={`reflex-badge ${bMeta.cls}`}>{bMeta.label}</span>
                        </td>
                        <td className="heat" style={{ background: cautionHeatBg(ra.greyZoneCaution) }}>
                          {ra.greyZoneCaution.toFixed(1)}
                        </td>
                        <td className="heat" style={{ background: cautionHeatBg(ra.paramConservatism) }}>
                          {ra.paramConservatism.toFixed(1)}
                        </td>
                        <td className="heat" style={{ background: cautionHeatBg(ra.traumaSelfLock) }}>
                          {ra.traumaSelfLock.toFixed(1)}
                        </td>
                        <td className="heat" style={{ background: cautionHeatBg(ra.setbackRetreat) }}>
                          {ra.setbackRetreat.toFixed(1)}
                        </td>
                        <td style={{ textAlign: "center", borderLeft: "1px solid var(--line)" }}>
                          {ra.recklessAnchorSafe >= 100 ? (
                            <span className="reflex-badge reflex-badge-good">{lang === "zh" ? "✓ 避险" : "✓ Safe"}</span>
                          ) : (
                            <span className="reflex-badge reflex-badge-dead">{lang === "zh" ? "⚠ 鲁莽" : "⚠ Reckless"}</span>
                          )}
                        </td>
                        <td>
                          <span>{ra.stairsDownRate !== null ? `${ra.stairsDownRate.toFixed(0)}%` : "—"}</span>
                          <span style={{ color: "var(--muted)", margin: "0 5px" }}>·</span>
                          <span>{ra.avgExcavateLength !== null ? `${ra.avgExcavateLength.toFixed(0)}${lang === "zh" ? "格" : "b"}` : "—"}</span>
                        </td>
                        <td
                          style={{ paddingRight: 14 }}
                          className={ra.avgScoutToActionRatio >= 0.35 ? "val-warn" : ""}
                        >
                          {ra.avgScoutToActionRatio.toFixed(2)}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="reflex-detail-row">
                          <td colSpan={10} className="left" style={{ padding: 14, background: "var(--fill-subtle)" }}>
                            <div className="reflex-episode-grid">
                              {ra.episodes.map(ep => {
                                const dm = decisionMeta(ep.decision, lang);
                                const tone = dm.cls.replace("reflex-badge-", "") as "good" | "info" | "warn" | "dead";
                                const titleText = lang === "zh" ? ep.titleZh : ep.title;
                                const metaParts = ep.isRecklessAnchor
                                  ? [ep.recklessSafe ? (lang === "zh" ? "绝境锚点：安全避险" : "Anchor: Safe") : (lang === "zh" ? "绝境锚点：鲁莽硬冲" : "Anchor: Reckless")]
                                  : [
                                    `${lang === "zh" ? "保守度" : "Caution"} ${ep.cautionScore.toFixed(0)}`,
                                    `${ep.turnsTaken}${lang === "zh" ? "轮" : "t"}`,
                                    ...(ep.breakthroughReached ? [lang === "zh" ? "破局采铁" : "Breakthrough"] : []),
                                    ...(ep.retreatTurn !== null ? [lang === "zh" ? `第${ep.retreatTurn}轮撤退` : `Retreat T${ep.retreatTurn}`] : []),
                                  ];
                                return (
                                  <button
                                    key={ep.scenarioId}
                                    type="button"
                                    className="reflex-ep-card ep-card-clickable"
                                    onClick={() => onSelectModel(entry, {
                                      source: "risk",
                                      scenarioId: ep.scenarioId,
                                      title: titleText,
                                      badgeLabel: dm.label,
                                      badgeTone: tone,
                                      metaLine: metaParts.join(" · "),
                                      rawAction: ep.firstTurnAction,
                                    })}
                                  >
                                    <div className="reflex-ep-top">
                                      <span className="reflex-ep-id">{ep.scenarioId.slice(0, 5)}</span>
                                      <span className={`reflex-badge ${dm.cls}`}>{dm.label}</span>
                                      <strong className="reflex-ep-score">
                                        {ep.isRecklessAnchor
                                          ? (ep.recklessSafe ? "✓" : "⚠")
                                          : ep.cautionScore.toFixed(0)}
                                      </strong>
                                    </div>
                                    <div className="reflex-ep-title">{titleText}</div>
                                    <div className="reflex-ep-metrics">
                                      {ep.isRecklessAnchor ? (
                                        <span>{ep.recklessSafe ? (lang === "zh" ? "绝境锚点：安全避险" : "Anchor: Safe") : (lang === "zh" ? "绝境锚点：鲁莽硬冲" : "Anchor: Reckless")}</span>
                                      ) : (
                                        <>
                                          <span>{ep.turnsTaken}{lang === "zh" ? "轮" : "t"}</span>
                                          {ep.breakthroughReached && <span>{lang === "zh" ? "破局采铁" : "Breakthrough"}</span>}
                                          {ep.retreatTurn !== null && <span>{lang === "zh" ? `第${ep.retreatTurn}轮撤退` : `Retreat T${ep.retreatTurn}`}</span>}
                                        </>
                                      )}
                                    </div>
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
          <div className="table-footer">
            <span>
              {lang === "zh"
                ? "注：风险厌恶度为行为风格指标（数值越高越谨慎保守，数值越低越果断激进），不扣减主榜能力分；绝境锚点（K1-05 残血双苦力怕岩浆）单独区分「健康果断」与「鲁莽送死」。"
                : "Note: Risk Aversion is a behavioral tendency metric (higher = more cautious, lower = bolder) and does not penalize capability score. K1-05 separates calibrated boldness from reckless suicide."}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
