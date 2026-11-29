import { useMemo, useState } from "react";
import { dict, pickText } from "../i18n";
import type { AdapterDataset, Lang } from "../types";
import { summarizeAdapterAction } from "../utils/actionSummary";
import { formatLatencySec, formatMetric, modelColor } from "../utils/format";
import { RadarSvg } from "./ModelDrawer";

interface ComparePageProps {
  adapter: AdapterDataset;
  lang: Lang;
  selectedIds: string[];
  onSetIds: (ids: string[]) => void;
}

export function ComparePage({ adapter, lang, selectedIds, onSetIds }: ComparePageProps) {
  const t = dict[lang];
  const [onlyDiff, setOnlyDiff] = useState(true);
  const [selectedCaseId, setSelectedCaseId] = useState<string>("");

  const activeEntries = useMemo(() => {
    const picked = adapter.entries.filter(e => selectedIds.includes(e.id));
    if (picked.length >= 2) return picked;
    return adapter.entries.slice(0, Math.min(3, adapter.entries.length));
  }, [adapter.entries, selectedIds]);

  function handleToggle(id: string) {
    const currentIds = activeEntries.map(e => e.id);
    if (currentIds.includes(id)) {
      if (currentIds.length <= 2) return;
      onSetIds(currentIds.filter(x => x !== id));
    } else if (currentIds.length < 4) {
      onSetIds([...currentIds, id]);
    }
  }

  const allCases = useMemo(() => {
    const map = new Map<string, { key: string; category: string; caseId: string; pack: string }>();
    for (const entry of activeEntries) {
      for (const c of entry.caseSamples) {
        const key = `${c.pack}:${c.caseId}`;
        if (!map.has(key)) map.set(key, { key, category: c.category, caseId: c.caseId, pack: c.pack });
      }
    }
    const list = [...map.values()];
    if (!onlyDiff) return list;
    return list.filter(item => {
      const outcomes = activeEntries.map(e => {
        const found = e.caseSamples.find(c => `${c.pack}:${c.caseId}` === item.key);
        return found ? `${found.passed}:${found.score}:${found.calls}` : "missing";
      });
      return new Set(outcomes).size > 1;
    });
  }, [activeEntries, onlyDiff]);

  const activeCaseKey = allCases.some(c => c.key === selectedCaseId)
    ? selectedCaseId
    : (allCases[0]?.key ?? "");

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.compareTitle}</h1>
          <p className="page-desc">{t.compareSub}</p>
        </div>
      </div>

      <section className="surface" style={{ padding: "14px 18px", marginBottom: 20 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)", marginBottom: 10 }}>
          {t.comparePickModels}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {adapter.entries.map(entry => {
            const on = activeEntries.some(e => e.id === entry.id);
            const color = modelColor(entry);
            return (
              <button
                key={entry.id}
                type="button"
                className={`toggle-pill ${on ? "active" : ""}`}
                onClick={() => handleToggle(entry.id)}
              >
                <span className={/deepseek/i.test(entry.provider) ? "diamond" : "dot"} style={{ background: color }} />
                <span>{entry.displayName}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="compare-grid">
        <section className="surface" style={{ padding: 18 }}>
          <h3 className="drawer-section-title">{t.drawerRadar}</h3>
          <RadarSvg
            series={activeEntries.map(e => ({ id: e.id, label: e.displayName, color: modelColor(e), values: e.dimensions }))}
            lang={lang}
            size={280}
          />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "center", marginTop: 12, fontSize: 12 }}>
            {activeEntries.map(e => (
              <span key={e.id} className="legend-item">
                <span className="dot" style={{ background: modelColor(e) }} />
                <span>{e.displayName}</span>
              </span>
            ))}
          </div>
        </section>

        <section className="surface">
          <div className="table-scroll">
            <table className="lb-table">
              <thead>
                <tr>
                  <th className="left">{t.compareMetrics}</th>
                  {activeEntries.map(e => (
                    <th key={e.id}>{e.displayName}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr style={{ cursor: "default" }}>
                  <td className="left" style={{ fontWeight: 600 }}>{t.colComposite}</td>
                  {activeEntries.map(e => <td key={e.id}><strong>{e.core.compositeScore.toFixed(2)}</strong></td>)}
                </tr>
                <tr style={{ cursor: "default" }}>
                  <td className="left">{t.colPass}</td>
                  {activeEntries.map(e => <td key={e.id}>{e.core.passCount}/{e.core.totalCases}</td>)}
                </tr>
                <tr style={{ cursor: "default" }}>
                  <td className="left">{t.colSchemaErr}</td>
                  {activeEntries.map(e => <td key={e.id}>{e.core.schemaErrorRate.toFixed(1)}%</td>)}
                </tr>
                <tr style={{ cursor: "default" }}>
                  <td className="left">{t.colCacheHit}</td>
                  {activeEntries.map(e => <td key={e.id}>{e.core.replayCacheHitRate.toFixed(1)}%</td>)}
                </tr>
                <tr style={{ cursor: "default" }}>
                  <td className="left">{t.colHourlyUsd}</td>
                  {activeEntries.map(e => <td key={e.id}>${e.core.replayHourlyUsd.toFixed(2)}/h</td>)}
                </tr>
                <tr style={{ cursor: "default" }}>
                  <td className="left">{t.colLatency}</td>
                  {activeEntries.map(e => <td key={e.id}>{formatLatencySec(e.core.latencyP50Ms)} / {formatLatencySec(e.core.latencyP90Ms)}</td>)}
                </tr>
                <tr style={{ cursor: "default" }}>
                  <td className="left">{t.colSteh}</td>
                  {activeEntries.map(e => <td key={e.id}>{e.core.stehMPerHr.toFixed(2)}</td>)}
                </tr>
                {adapter.columnGroups.flatMap(g => g.columns).map(col => (
                  <tr key={col.key} style={{ cursor: "default" }}>
                    <td className="left">{pickText(col.label, lang)}</td>
                    {activeEntries.map(e => <td key={e.id}>{formatMetric(e.metrics[col.key], col.format, col.denominator)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="surface section-gap" style={{ padding: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
          <h3 className="drawer-section-title" style={{ margin: 0 }}>{t.compareCaseDiff}</h3>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" className={`toggle-pill ${onlyDiff ? "active" : ""}`} onClick={() => setOnlyDiff(p => !p)}>
              {t.compareOnlyDiff}
            </button>
            <select
              className="select-input"
              style={{ maxWidth: 340 }}
              value={activeCaseKey}
              onChange={e => setSelectedCaseId(e.target.value)}
              aria-label={t.compareSelectCase}
            >
              {allCases.map(c => (
                <option key={c.key} value={c.key}>[{c.category}] {c.caseId}</option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: `repeat(${activeEntries.length}, minmax(200px, 1fr))`, gap: 12 }}>
          {activeEntries.map(entry => {
            const sample = entry.caseSamples.find(c => `${c.pack}:${c.caseId}` === activeCaseKey);
            return (
              <div key={entry.id} className="case-row">
                <div className="case-row-top">
                  <span style={{ fontWeight: 700, fontSize: 13 }}>{entry.displayName}</span>
                  {sample && (
                    <span style={{ fontFamily: "var(--mono)", fontSize: 12 }} className={sample.passed ? "val-good" : "val-bad"}>
                      {sample.passed ? "PASS" : "FAIL"} {sample.score}
                    </span>
                  )}
                </div>
                {sample ? (
                  <>
                    <div className="case-summary" style={{ marginTop: 6 }}>{summarizeAdapterAction(sample.calls, lang)}</div>
                    <div className="case-calls-muted" style={{ marginTop: 4 }}>{sample.calls}</div>
                    <div style={{ fontFamily: "var(--mono)", fontSize: 11, color: "var(--muted)", marginTop: 6 }}>
                      {formatLatencySec(sample.latencyMs)}
                    </div>
                    {sample.failures.length > 0 && (
                      <div className="case-fail">{sample.failures.map(f => `${f.id}: ${f.reason}`).join(" | ")}</div>
                    )}
                  </>
                ) : (
                  <div style={{ color: "var(--muted)", fontSize: 12 }}>—</div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
