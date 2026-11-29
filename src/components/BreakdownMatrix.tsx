import { useMemo } from "react";
import { pickText } from "../i18n";
import type { ActionInspectorFocus, AdapterDataset, Lang, ModelEntry } from "../types";
import { summarizeAdapterAction } from "../utils/actionSummary";
import { formatLatencySec, formatMetric, modelColor, shortModelLabel } from "../utils/format";
import { ProviderLogo } from "./ProviderLogo";

interface BreakdownMatrixProps {
  adapter: AdapterDataset;
  entries: ModelEntry[];
  lang: Lang;
  onSelectModel: (entry: ModelEntry, focus?: ActionInspectorFocus) => void;
  onOpenCompare: () => void;
}

function heatBg(value: number | null | undefined, higherIsBetter: boolean, format: string): string | undefined {
  if (value === null || value === undefined || !Number.isFinite(value)) return undefined;
  if (format === "score" || format === "pct") {
    if (higherIsBetter) {
      if (value >= 95) return "var(--heat-high)";
      if (value >= 85) return "var(--heat-mid)";
      if (value >= 75) return "var(--heat-warn)";
      return "var(--heat-low)";
    }
  }
  return undefined;
}

export function BreakdownMatrix({ adapter, entries, lang, onSelectModel, onOpenCompare }: BreakdownMatrixProps) {
  // Automatically select 4 highest-divergence cases across models for the on-page evidence showcase
  const spotlightCases = useMemo(() => {
    if (entries.length < 2) return [];
    const caseMap = new Map<string, { key: string; caseId: string; category: string; pack: string; scores: number[]; callVariants: Set<string> }>();
    for (const entry of entries) {
      for (const c of entry.caseSamples) {
        const key = `${c.pack}:${c.caseId}`;
        const item = caseMap.get(key) ?? { key, caseId: c.caseId, category: c.category, pack: c.pack, scores: [], callVariants: new Set() };
        item.scores.push(c.score);
        item.callVariants.add(c.calls);
        caseMap.set(key, item);
      }
    }
    return [...caseMap.values()]
      .filter(item => item.scores.length === entries.length)
      .map(item => ({
        ...item,
        spread: Math.max(...item.scores) - Math.min(...item.scores),
        variety: item.callVariants.size,
      }))
      .sort((a, b) => b.spread - a.spread || b.variety - a.variety)
      .slice(0, 4);
  }, [entries]);

  if (entries.length === 0) return null;

  return (
    <>
      {/* Full Capability Breakdown Heatmap Matrix */}
      {adapter.columnGroups.length > 0 && (
        <section className="page-band" id="matrix">
          <div className="container">
            <div className="sec-head">
              <div>
                <h2 className="sec-title">{lang === "zh" ? "各题型细分得分" : "Score Breakdown by Category"}</h2>
                <p className="sec-desc">
                  {lang === "zh"
                    ? "一眼查看各模型在所有评测子项上的强弱表现，点击任意行查看完整记录。"
                    : "See each model's strengths and weaknesses across every evaluation category at a glance. Click any row for details."}
                </p>
              </div>
            </div>

            <div className="table-frame">
              <div className="table-scroll">
                <table className="lb-table">
                  <thead>
                    <tr className="group-row">
                      <th />
                      {adapter.columnGroups.map(group => (
                        <th key={group.id} colSpan={group.columns.length}>{pickText(group.label, lang)}</th>
                      ))}
                    </tr>
                    <tr>
                      <th className="left">{lang === "zh" ? "模型配置" : "Model"}</th>
                      {adapter.columnGroups.flatMap(g =>
                        g.columns.map(col => (
                          <th key={col.key}>{pickText(col.label, lang)}</th>
                        )),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map(entry => {
                      const color = modelColor(entry);
                      return (
                        <tr
                          key={entry.id}
                          tabIndex={0}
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
                          {adapter.columnGroups.flatMap(g =>
                            g.columns.map(col => {
                              const raw = entry.metrics[col.key];
                              return (
                                <td
                                  key={col.key}
                                  className="heat"
                                  style={{ background: heatBg(raw, col.higherIsBetter, col.format) }}
                                >
                                  {formatMetric(raw, col.format, col.denominator)}
                                </td>
                              );
                            }),
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Representative Real Case Tool-Call Evidence */}
      {spotlightCases.length > 0 && (
        <section className="page-band" id="evidence">
          <div className="container">
            <div className="sec-head">
              <div>
                <h2 className="sec-title">{lang === "zh" ? "真实操作案例对比" : "Real Gameplay Examples"}</h2>
                <p className="sec-desc">
                  {lang === "zh"
                    ? "自动挑出模型分差最大的真实局面，直接展示同一画面下不同模型实际发出的操作指令。"
                    : "Highlights real situations with the widest score spread, showing the exact actions each model chose on the same screen."}
                </p>
              </div>
              <button type="button" className="toggle-pill" onClick={onOpenCompare}>
                {lang === "zh" ? "在对比页查看全部题目 →" : "Compare All Cases →"}
              </button>
            </div>

            <div className="evidence-grid">
              {spotlightCases.map(item => (
                <div key={item.key} className="evidence-card">
                  <div className="evidence-head">
                    <span className="case-id">[{item.category}] {item.caseId}</span>
                    <span style={{ fontFamily: "var(--mono)", fontSize: 11, color: "var(--muted)" }}>{item.pack}</span>
                  </div>
                  <div className="evidence-rows">
                    {entries.map(entry => {
                      const sample = entry.caseSamples.find(c => `${c.pack}:${c.caseId}` === item.key);
                      if (!sample) return null;
                      const focusPayload: ActionInspectorFocus = {
                        source: "case",
                        scenarioId: `[${sample.category}] ${sample.caseId}`,
                        title: `${sample.pack} · ${sample.caseId}`,
                        badgeLabel: `${sample.passed ? "PASS" : "FAIL"} ${sample.score}`,
                        badgeTone: sample.passed ? (sample.score === 100 ? "good" : "warn") : "dead",
                        metaLine: `${lang === "zh" ? "耗时" : "Latency"} ${formatLatencySec(sample.latencyMs)}`,
                        rawAction: sample.calls,
                        failures: sample.failures,
                      };
                      return (
                        <div
                          key={entry.id}
                          className="evidence-row evidence-row-btn"
                          role="button"
                          tabIndex={0}
                          onClick={() => onSelectModel(entry, focusPayload)}
                          onKeyDown={e => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onSelectModel(entry, focusPayload);
                            }
                          }}
                        >
                          <span style={{ fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
                            <ProviderLogo provider={entry.provider} size={14} color={modelColor(entry)} />
                            {shortModelLabel(entry)}
                          </span>
                          <span className="evidence-action-col">
                            <span className="case-summary">{summarizeAdapterAction(sample.calls, lang)}</span>
                            <span className="case-calls-muted">{sample.calls}</span>
                          </span>
                          <span
                            style={{ textAlign: "right", fontFamily: "var(--mono)", fontSize: 11.5 }}
                            className={sample.passed ? (sample.score === 100 ? "val-good" : "val-warn") : "val-bad"}
                          >
                            {sample.passed ? "PASS" : "FAIL"} {sample.score}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
