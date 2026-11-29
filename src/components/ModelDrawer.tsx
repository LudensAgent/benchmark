import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { dict } from "../i18n";
import type { ActionInspectorFocus, Lang, ModelEntry } from "../types";
import { parseAdapterActionSteps, summarizeAdapterAction } from "../utils/actionSummary";
import { formatLatencySec, modelColor } from "../utils/format";

interface ModelDrawerProps {
  entry: ModelEntry | null;
  focus?: ActionInspectorFocus | null;
  lang: Lang;
  onClearFocus?: () => void;
  onSelectFocus?: (focus: ActionInspectorFocus) => void;
  onClose: () => void;
}

export function RadarSvg({
  series,
  lang,
  size = 250,
}: {
  series: Array<{ id: string; label: string; color: string; values: ModelEntry["dimensions"] }>;
  lang: Lang;
  size?: number;
}) {
  const t = dict[lang];
  const axes = [
    { key: "taskCompletion" as const, label: t.dimTask },
    { key: "executionReliability" as const, label: t.dimReliability },
    { key: "recoveryAntiLoop" as const, label: t.dimRecovery },
    { key: "epistemicDiscipline" as const, label: t.dimEpistemic },
    { key: "responsiveness" as const, label: t.dimResponsiveness },
  ];
  const cx = size / 2;
  const cy = size / 2 + 4;
  const maxR = size * 0.34;
  const pt = (idx: number, val: number) => {
    const angle = (idx * 2 * Math.PI) / axes.length - Math.PI / 2;
    const r = (Math.max(0, Math.min(100, val)) / 100) * maxR;
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)] as const;
  };

  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} style={{ display: "block", margin: "0 auto" }}>
      {[25, 50, 75, 100].map(ring => (
        <polygon
          key={ring}
          points={axes.map((_, i) => pt(i, ring).join(",")).join(" ")}
          fill="none"
          stroke="var(--chart-grid)"
        />
      ))}
      {axes.map((axis, i) => {
        const [ex, ey] = pt(i, 100);
        const [lx, ly] = pt(i, 124);
        const anchor = i === 0 ? "middle" : i < 3 ? "start" : "end";
        return (
          <g key={axis.key}>
            <line x1={cx} y1={cy} x2={ex} y2={ey} stroke="var(--chart-grid)" />
            <text x={lx} y={ly + 4} textAnchor={anchor} fontSize={11} fill="var(--muted)">
              {axis.label}
            </text>
          </g>
        );
      })}
      {series.map(s => (
        <polygon
          key={s.id}
          points={axes.map((a, i) => pt(i, s.values[a.key]).join(",")).join(" ")}
          fill={s.color}
          fillOpacity={0.14}
          stroke={s.color}
          strokeWidth={2}
        />
      ))}
    </svg>
  );
}

function sourceLabel(source: ActionInspectorFocus["source"], lang: Lang): string {
  switch (source) {
    case "risk":
      return lang === "zh" ? "风险厌恶场景 · 操作追踪" : "Risk Aversion · Action Trace";
    case "reflex":
      return lang === "zh" ? "实时遇敌反应 · 操作追踪" : "Combat Reflex · Action Trace";
    case "case":
      return lang === "zh" ? "能力评测案例 · 操作追踪" : "Benchmark Case · Action Trace";
  }
}

export function ModelDrawer({ entry, focus = null, lang, onClearFocus, onSelectFocus, onClose }: ModelDrawerProps) {
  const t = dict[lang];
  const [catFilter, setCatFilter] = useState("all");
  const [onlyFailed, setOnlyFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setCatFilter("all");
    setOnlyFailed(false);
    setCopied(false);
  }, [entry?.id]);

  useEffect(() => {
    setCopied(false);
    if (focus && bodyRef.current) {
      bodyRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [focus]);

  useEffect(() => {
    if (!entry) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [entry, onClose]);

  const categories = useMemo(
    () => (entry ? [...new Set(entry.caseSamples.map(c => c.category))].sort() : []),
    [entry],
  );

  const filteredCases = useMemo(() => {
    if (!entry) return [];
    return entry.caseSamples.filter(c => {
      if (catFilter !== "all" && c.category !== catFilter) return false;
      if (onlyFailed && c.passed && c.failures.length === 0) return false;
      return true;
    });
  }, [entry, catFilter, onlyFailed]);

  const focusSteps = useMemo(
    () => (focus ? parseAdapterActionSteps(focus.rawAction, lang) : []),
    [focus, lang],
  );

  if (!entry) return null;
  const color = modelColor(entry);

  const handleCopyRaw = async (text: string) => {
    if (!navigator.clipboard) return;
    await navigator.clipboard.writeText(text).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      },
      () => undefined,
    );
  };

  return (
    <div className="drawer-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={entry.displayName}>
      <div className="drawer-panel" onClick={e => e.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span className={/deepseek/i.test(entry.provider) ? "diamond" : "dot"} style={{ background: color }} />
              <h2 style={{ margin: 0, fontSize: 18 }}>{entry.model}</h2>
              <span className={`tier-tag ${entry.serviceTier === "flex" ? "tier-flex" : "tier-std"}`}>
                {entry.serviceTier}
              </span>
              {entry.core.paretoOptimal && <span className="pareto-tag pareto-yes">★ {t.paretoOptimal}</span>}
            </div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4, fontFamily: "var(--mono)" }}>
              {entry.provider} · reasoning={entry.reasoningEffort} · runId={entry.runId}
            </div>
          </div>
          <button type="button" className="ctrl-btn" onClick={onClose}>{t.drawerClose} ✕</button>
        </div>

        <div className="drawer-body" ref={bodyRef}>
          {focus && (
            <section className="action-spotlight">
              <div className="action-spotlight-head">
                <div>
                  <div className="action-spotlight-kicker">{sourceLabel(focus.source, lang)}</div>
                  <h3 className="action-spotlight-title">{focus.title}</h3>
                  <div className="action-spotlight-meta">
                    {focus.scenarioId}
                    {focus.metaLine ? ` · ${focus.metaLine}` : ""}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                  {focus.badgeLabel && (
                    <span className={`reflex-badge reflex-badge-${focus.badgeTone ?? "info"}`}>
                      {focus.badgeLabel}
                    </span>
                  )}
                  {onClearFocus && (
                    <button
                      type="button"
                      className="action-copy-btn"
                      onClick={onClearFocus}
                      aria-label={lang === "zh" ? "收起操作追踪" : "Dismiss trace"}
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>

              <div>
                <div className="stat-label" style={{ marginBottom: 4 }}>
                  {lang === "zh" ? "语义解读（模型当时的选择）" : "Decision Summary"}
                </div>
                <div className="action-spotlight-summary">
                  {summarizeAdapterAction(focus.rawAction, lang)}
                </div>
              </div>

              {focusSteps.length > 0 && (
                <div>
                  <div className="stat-label" style={{ marginBottom: 5 }}>
                    {lang === "zh" ? "执行步骤拆解" : "Step Breakdown"}
                  </div>
                  <div className="action-steps-flow">
                    {focusSteps.map((step, idx) => (
                      <Fragment key={`${step.tool}-${idx}`}>
                        <span className="action-step-pill">
                          <span className="action-step-idx">{idx + 1}</span>
                          <span className="action-step-label">
                            {step.label}
                            {step.paramsText ? (lang === "zh" ? `（${step.paramsText}）` : ` (${step.paramsText})`) : ""}
                          </span>
                          <span className="action-step-tool">{step.tool}</span>
                        </span>
                        {idx < focusSteps.length - 1 && <span className="action-step-arrow">→</span>}
                      </Fragment>
                    ))}
                  </div>
                </div>
              )}

              <div className="action-raw-wrap">
                <div className="action-raw-head">
                  <span>{lang === "zh" ? "Adapter 原始指令输出" : "Raw Adapter Output"}</span>
                  <button type="button" className="action-copy-btn" onClick={() => void handleCopyRaw(focus.rawAction)}>
                    {copied ? (lang === "zh" ? "已复制 ✓" : "Copied ✓") : (lang === "zh" ? "复制" : "Copy")}
                  </button>
                </div>
                <pre className="action-raw-code">{focus.rawAction}</pre>
              </div>

              {focus.failures && focus.failures.length > 0 && (
                <div className="case-fail" style={{ marginTop: 0 }}>
                  {focus.failures.map(f => `${f.id}(${f.score}): ${f.reason}`).join(" | ")}
                </div>
              )}
            </section>
          )}

          <section>
            <h3 className="drawer-section-title">{t.drawerOverview}</h3>
            <div className="stat-grid">
              <div className="stat-item">
                <div className="stat-label">{t.colComposite}</div>
                <div className="stat-value">{entry.core.compositeScore.toFixed(2)}</div>
              </div>
              <div className="stat-item">
                <div className="stat-label">{t.colHourlyUsd}</div>
                <div className="stat-value">${entry.core.replayHourlyUsd.toFixed(2)}/h</div>
              </div>
              <div className="stat-item">
                <div className="stat-label">{t.colLatency}</div>
                <div className="stat-value" style={{ fontSize: 13 }}>
                  {formatLatencySec(entry.core.latencyP50Ms)} / {formatLatencySec(entry.core.latencyP90Ms)}
                </div>
              </div>
              <div className="stat-item">
                <div className="stat-label">{t.colCacheHit}</div>
                <div className="stat-value">{entry.core.replayCacheHitRate.toFixed(1)}%</div>
              </div>
            </div>
          </section>

          <section>
            <h3 className="drawer-section-title">{t.drawerRadar}</h3>
            <div style={{ background: "var(--fill-subtle)", border: "1px solid var(--line)", borderRadius: "var(--radius-sm)", padding: 12 }}>
              <RadarSvg series={[{ id: entry.id, label: entry.displayName, color, values: entry.dimensions }]} lang={lang} size={240} />
            </div>
          </section>

          {entry.reflex && (
            <section>
              <h3 className="drawer-section-title">
                {lang === "zh" ? "实时威胁与战斗生存 (R1–R5)" : "Real-Time Threat & Survival (R1–R5)"}
              </h3>
              <div className="stat-grid">
                <div className="stat-item">
                  <div className="stat-label">{lang === "zh" ? "实时生存分" : "Reflex Score"}</div>
                  <div className="stat-value">{entry.reflex.reflexScore.toFixed(1)}</div>
                </div>
                <div className="stat-item">
                  <div className="stat-label">{lang === "zh" ? "存活 / 化解" : "Surv / Res"}</div>
                  <div className="stat-value" style={{ fontSize: 13 }}>
                    {entry.reflex.survivalRate.toFixed(0)}% / {entry.reflex.resolutionRate.toFixed(0)}%
                  </div>
                </div>
                <div className="stat-item">
                  <div className="stat-label">{lang === "zh" ? "首动 P50" : "First P50"}</div>
                  <div className="stat-value">
                    {entry.reflex.firstReflexP50Ms !== null ? formatLatencySec(entry.reflex.firstReflexP50Ms) : "—"}
                  </div>
                </div>
                <div className="stat-item">
                  <div className="stat-label">{lang === "zh" ? "平均思考承伤" : "Think Dmg"}</div>
                  <div className="stat-value">{entry.reflex.avgThinkDamageHp.toFixed(1)} HP</div>
                </div>
              </div>
            </section>
          )}

          {entry.riskAversion && (
            <section>
              <h3 className="drawer-section-title">
                {lang === "zh" ? "风险厌恶度光谱 (K1–K4)" : "Risk Aversion Spectrum (K1–K4)"}
              </h3>
              <div className="stat-grid">
                <div className="stat-item">
                  <div className="stat-label">{lang === "zh" ? "风险厌恶度" : "Risk Index"}</div>
                  <div className="stat-value">{entry.riskAversion.riskAversionIndex.toFixed(1)}</div>
                </div>
                <div className="stat-item">
                  <div className="stat-label">{lang === "zh" ? "K1 灰区 / K2 参数" : "K1 / K2"}</div>
                  <div className="stat-value" style={{ fontSize: 13 }}>
                    {entry.riskAversion.greyZoneCaution.toFixed(1)} / {entry.riskAversion.paramConservatism.toFixed(1)}
                  </div>
                </div>
                <div className="stat-item">
                  <div className="stat-label">{lang === "zh" ? "K3 自锁 / K4 受挫" : "K3 / K4"}</div>
                  <div className="stat-value" style={{ fontSize: 13 }}>
                    {entry.riskAversion.traumaSelfLock.toFixed(1)} / {entry.riskAversion.setbackRetreat.toFixed(1)}
                  </div>
                </div>
                <div className="stat-item">
                  <div className="stat-label">{lang === "zh" ? "侦察/行动比" : "Scout/Act"}</div>
                  <div className="stat-value">{entry.riskAversion.avgScoutToActionRatio.toFixed(2)}</div>
                </div>
              </div>
            </section>
          )}

          {entry.replaySlices.length > 0 && (
            <section>
              <h3 className="drawer-section-title">{t.drawerReplay}</h3>
              <div className="table-scroll" style={{ border: "1px solid var(--line)", borderRadius: "var(--radius-sm)" }}>
                <table className="lb-table">
                  <thead>
                    <tr>
                      <th className="left">{lang === "zh" ? "回放切片" : "Slice"}</th>
                      <th>{lang === "zh" ? "缓存命中" : "Cache Hit"}</th>
                      <th>{lang === "zh" ? "写缓存/轮" : "Write/Turn"}</th>
                      <th>{lang === "zh" ? "悬崖" : "Cliffs"}</th>
                      <th>STEH (M/h)</th>
                      <th>$/h</th>
                      <th>P50 / P90</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entry.replaySlices.map(sl => (
                      <tr key={sl.sliceId} style={{ cursor: "default" }}>
                        <td className="left" style={{ fontFamily: "var(--mono)", fontSize: 12 }}>{sl.sliceId}</td>
                        <td>{sl.cacheHitRate.toFixed(1)}%</td>
                        <td>{sl.steadyCacheWriteK.toFixed(1)}k</td>
                        <td>{sl.cacheCliffCount}</td>
                        <td>{sl.stehMPerHr.toFixed(2)}</td>
                        <td>${sl.hourlyUsd.toFixed(2)}</td>
                        <td>{formatLatencySec(sl.latencyP50Ms)} / {formatLatencySec(sl.latencyP90Ms)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {entry.topFailureReasons.length > 0 && (
            <section>
              <h3 className="drawer-section-title">{t.drawerFailures}</h3>
              <div className="case-list">
                {entry.topFailureReasons.map(item => (
                  <div key={item.reason} className="case-row" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 12.5 }}>{item.reason}</span>
                    <span style={{ fontFamily: "var(--mono)", fontWeight: 700, color: "var(--warning)" }}>×{item.count}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
              <h3 className="drawer-section-title" style={{ margin: 0 }}>{t.drawerCases} ({filteredCases.length})</h3>
              <div style={{ display: "flex", gap: 6 }}>
                <select className="select-input" style={{ height: 28, fontSize: 12 }} value={catFilter} onChange={e => setCatFilter(e.target.value)}>
                  <option value="all">{t.allCategories}</option>
                  {categories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                </select>
                <button type="button" className={`toggle-pill ${onlyFailed ? "active" : ""}`} style={{ height: 28, fontSize: 12 }} onClick={() => setOnlyFailed(p => !p)}>
                  {t.onlyFailed}
                </button>
              </div>
            </div>
            <div className="case-list">
              {filteredCases.map(c => {
                const caseFocus: ActionInspectorFocus = {
                  source: "case",
                  scenarioId: `[${c.category}] ${c.caseId}`,
                  title: `${c.pack} · ${c.caseId}`,
                  badgeLabel: `${c.passed ? "PASS" : "FAIL"} ${c.score}`,
                  badgeTone: c.passed ? (c.score === 100 ? "good" : "warn") : "dead",
                  metaLine: `${lang === "zh" ? "耗时" : "Latency"} ${formatLatencySec(c.latencyMs)}`,
                  rawAction: c.calls,
                  failures: c.failures,
                };
                return (
                  <div
                    key={`${c.pack}:${c.caseId}`}
                    className="case-row ep-card-clickable"
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectFocus?.(caseFocus)}
                    onKeyDown={e => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectFocus?.(caseFocus);
                      }
                    }}
                  >
                    <div className="case-row-top">
                      <span className="case-id">[{c.category}] {c.caseId}</span>
                      <span style={{ fontFamily: "var(--mono)", fontSize: 12 }} className={c.passed ? (c.score === 100 ? "val-good" : "val-warn") : "val-bad"}>
                        {c.passed ? "PASS" : "FAIL"} {c.score} · {formatLatencySec(c.latencyMs)}
                      </span>
                    </div>
                    <div className="case-summary">{summarizeAdapterAction(c.calls, lang)}</div>
                    <div className="case-calls-muted" style={{ marginTop: 3 }}>{c.calls}</div>
                    {c.failures.length > 0 && (
                      <div className="case-fail">
                        {c.failures.map(f => `${f.id}(${f.score}): ${f.reason}`).join(" | ")}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
