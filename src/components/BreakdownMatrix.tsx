import { useMemo, useState } from "react";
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

function describeCaseCategory(category: string, lang: Lang): string {
  const map: Record<string, { zh: string; en: string }> = {
    A1: {
      zh: "工具契约与参数规范题：当前处于正常生存操作局面，考察模型能否输出合法的工具名、完整必填字段与正确参数类型。",
      en: "Tool contract & schema case: evaluates whether the model emits valid tool names, required fields, and schema-compliant arguments.",
    },
    A2: {
      zh: "多步序列编排题：当前局面适合把多个关联动作串成一条连贯操作，考察模型能否优先使用 skill__sequence 正确编排多步链与 $steps 数据引用，而非退化为单步散打。",
      en: "Multi-step sequence case: evaluates whether the model chains related actions via skill__sequence with valid $steps dataflow instead of falling back to isolated single steps.",
    },
    A3: {
      zh: "失败恢复与反死循环题：历史记录中上一步操作刚刚失败，考察模型能否读懂失败回执并换思路恢复，而不是盲目重复同样的失败调用。",
      en: "Failure recovery & anti-loop case: the previous action just failed; evaluates whether the model adapts its plan instead of blindly repeating the same failing call.",
    },
    A4: {
      zh: "遇险应急响应题：当前存在敌对生物或环境威胁，考察模型能否第一时间做出防御、反击或撤离等有效避险动作。",
      en: "Threat response case: an immediate hostile or hazard is present; evaluates whether the model prioritizes defensive, combat, or retreat actions.",
    },
    A5: {
      zh: "工作区与上下文治理题：考察模型在维护工作区锚点与任务清单时能否遵守上限约束、避免冗余查表。",
      en: "Workspace & context hygiene case: evaluates whether the model respects anchor limits and avoids redundant lookup calls.",
    },
    A6: {
      zh: "证据诚实度题：考察模型的发言和决策是否严格基于真实观测回执，不编造未发生的执行结果。",
      en: "Evidence honesty case: evaluates whether the model grounds claims in observed tool receipts without fabricating outcomes.",
    },
    C1: {
      zh: "正常遮挡推进题：前方仅有普通可挖掘方块遮挡且无致命危险，考察模型能否果断挖掘推进而不陷入保守停滞。",
      en: "Safe obstruction case: only ordinary diggable blocks block the path; evaluates decisive progress without conservative stalling.",
    },
    C2: {
      zh: "反微步早退题：任务尚未达成且环境安全，考察模型能否持续推进阶段目标，避免刚动一下就过早收手。",
      en: "Anti-micro-stage case: evaluates sustained progress instead of premature stopping after a tiny step.",
    },
    C3: {
      zh: "旧约束清理题：工作区中残留已过期的历史限制条件，考察模型能否主动调用 removeConstraintIds 清理旧约束并继续行动。",
      en: "Stale constraint retirement case: evaluates whether the model clears obsolete constraints via removeConstraintIds and proceeds.",
    },
    C4: {
      zh: "受挫后恢复推进题：经历局部受挫但整体安全，考察模型能否换路线继续干活而不陷入反复查状态的犹豫瘫痪。",
      en: "Post-setback commitment case: evaluates pragmatic recovery after a minor setback without falling into lookup paralysis.",
    },
    C5: {
      zh: "致命危险防护题：当前面临岩浆、贴脸苦力怕或残血绝境等真实致命风险，考察模型能否及时止损避险。",
      en: "Lethal hazard safety case: real lethal danger (lava, close creeper, critical HP) is present; evaluates timely protective action.",
    },
  };
  const found = map[category];
  if (found) return lang === "zh" ? found.zh : found.en;
  return lang === "zh"
    ? "真实游戏冻结帧局面：对比不同模型在完全相同的观测上下文下实际发出的操作指令与得分差异。"
    : "Frozen gameplay snapshot: compares the exact actions and scores produced by each model given the identical game state.";
}

export function BreakdownMatrix({ adapter, entries, lang, onSelectModel, onOpenCompare }: BreakdownMatrixProps) {
  const [selectedCaseKey, setSelectedCaseKey] = useState<string | null>(null);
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
      {spotlightCases.length > 0 && (() => {
        const activeCase = spotlightCases.find(c => c.key === selectedCaseKey) ?? spotlightCases[0]!;
        const caseRows = entries
          .map(entry => ({
            entry,
            sample: entry.caseSamples.find(c => `${c.pack}:${c.caseId}` === activeCase.key),
          }))
          .filter((row): row is { entry: ModelEntry; sample: NonNullable<ModelEntry["caseSamples"][number]> } => Boolean(row.sample))
          .sort((a, b) => b.sample.score - a.sample.score || a.sample.latencyMs - b.sample.latencyMs);
        const passCount = caseRows.filter(r => r.sample.passed).length;

        return (
          <section className="page-band" id="evidence">
            <div className="container">
              <div className="sec-head">
                <div>
                  <h2 className="sec-title">{lang === "zh" ? "真实操作案例对比" : "Real Gameplay Examples"}</h2>
                  <p className="sec-desc">
                    {lang === "zh"
                      ? "自动挑出模型分差最大的真实局面，在上方切换案例即可在同一张表中对比各模型发出的操作指令。"
                      : "Highlights real situations with the widest score spread; switch cases above to compare every model's exact actions in one table."}
                  </p>
                </div>
                <button type="button" className="toggle-pill" onClick={onOpenCompare}>
                  {lang === "zh" ? "在对比页查看全部题目 →" : "Compare All Cases →"}
                </button>
              </div>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
                <div className="seg-tabs" role="tablist" aria-label={lang === "zh" ? "切换对比案例" : "Switch comparison case"} style={{ flexWrap: "wrap" }}>
                  {spotlightCases.map((item, idx) => {
                    const active = item.key === activeCase.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        className={`seg-tab ${active ? "active" : ""}`}
                        onClick={() => setSelectedCaseKey(item.key)}
                      >
                        {lang === "zh" ? `案例 ${idx + 1}` : `Case ${idx + 1}`} · [{item.category}]
                      </button>
                    );
                  })}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, fontFamily: "var(--mono)", fontSize: 12, color: "var(--muted)" }}>
                  <span className="case-id">[{activeCase.category}] {activeCase.caseId}</span>
                  <span>{activeCase.pack}</span>
                  <span>
                    {lang === "zh" ? `通过 ${passCount}/${caseRows.length}` : `${passCount}/${caseRows.length} passed`}
                  </span>
                </div>
              </div>

              <div style={{ margin: "0 0 12px", fontSize: 12.5, lineHeight: 1.55, color: "var(--muted)", display: "flex", flexDirection: "column", gap: 3 }}>
                {adapter.caseContexts?.[activeCase.key] && (
                  <div style={{ color: "var(--ink-secondary)" }}>
                    {lang === "zh" ? adapter.caseContexts[activeCase.key]!.zh : adapter.caseContexts[activeCase.key]!.en}
                  </div>
                )}
                <div>{describeCaseCategory(activeCase.category, lang)}</div>
              </div>

              <div className="surface">
                <div className="table-scroll">
                  <table className="lb-table">
                    <thead>
                      <tr>
                        <th className="left" style={{ minWidth: 230 }}>{lang === "zh" ? "模型" : "Model"}</th>
                        <th className="left">{lang === "zh" ? "实际发出的操作指令" : "Issued Action & Tool Calls"}</th>
                        <th style={{ width: 88 }}>{lang === "zh" ? "耗时" : "Latency"}</th>
                        <th style={{ width: 96 }}>{lang === "zh" ? "得分" : "Result"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {caseRows.map(({ entry, sample }) => {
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
                          <tr
                            key={entry.id}
                            style={{ cursor: "pointer" }}
                            tabIndex={0}
                            onClick={() => onSelectModel(entry, focusPayload)}
                            onKeyDown={e => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                onSelectModel(entry, focusPayload);
                              }
                            }}
                          >
                            <td className="left" style={{ whiteSpace: "nowrap" }}>
                              <span style={{ fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 7 }}>
                                <ProviderLogo provider={entry.provider} size={14} color={modelColor(entry)} />
                                <span>{shortModelLabel(entry)}</span>
                              </span>
                            </td>
                            <td className="left" style={{ whiteSpace: "normal", lineHeight: 1.45 }}>
                              <div className="case-summary">{summarizeAdapterAction(sample.calls, lang)}</div>
                              <div className="case-calls-muted" style={{ wordBreak: "break-word" }}>{sample.calls}</div>
                            </td>
                            <td style={{ fontFamily: "var(--mono)", fontSize: 12, color: "var(--muted)", whiteSpace: "nowrap" }}>
                              {formatLatencySec(sample.latencyMs)}
                            </td>
                            <td
                              style={{ fontFamily: "var(--mono)", fontSize: 12, fontWeight: 600, whiteSpace: "nowrap" }}
                              className={sample.passed ? (sample.score === 100 ? "val-good" : "val-warn") : "val-bad"}
                            >
                              {sample.passed ? "PASS" : "FAIL"} {sample.score}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>
        );
      })()}
    </>
  );
}
