import { dict, pickText } from "../i18n";
import type { AdapterDataset, BenchmarkRegistry, Lang } from "../types";
import { formatLatencySec, modelColor } from "../utils/format";

interface OverviewPageProps {
  lang: Lang;
  registry: BenchmarkRegistry;
  datasets: Record<string, AdapterDataset>;
  onOpenAdapter: (id: string) => void;
}

export function OverviewPage({ lang, registry, datasets, onOpenAdapter }: OverviewPageProps) {
  const t = dict[lang];

  // Aggregate across all loaded adapters by (model, serviceTier, reasoningEffort)
  const loadedAdapters = registry.adapters.map(a => datasets[a.id]).filter((d): d is AdapterDataset => Boolean(d));
  const byModel = new Map<string, {
    id: string;
    displayName: string;
    model: string;
    provider: string;
    serviceTier: "standard" | "flex" | "priority" | "auto";
    adapterScores: Record<string, number>;
    hourlyUsdSum: number;
    p90Sum: number;
    cacheSum: number;
    count: number;
  }>();

  for (const ds of loadedAdapters) {
    for (const entry of ds.entries) {
      const existing = byModel.get(entry.id) ?? {
        id: entry.id,
        displayName: entry.displayName,
        model: entry.model,
        provider: entry.provider,
        serviceTier: entry.serviceTier,
        adapterScores: {},
        hourlyUsdSum: 0,
        p90Sum: 0,
        cacheSum: 0,
        count: 0,
      };
      existing.adapterScores[ds.id] = entry.core.compositeScore;
      existing.hourlyUsdSum += entry.core.replayHourlyUsd;
      existing.p90Sum += entry.core.latencyP90Ms;
      existing.cacheSum += entry.core.replayCacheHitRate;
      existing.count++;
      byModel.set(entry.id, existing);
    }
  }

  const rows = [...byModel.values()]
    .map(row => {
      const scores = Object.values(row.adapterScores);
      const indexScore = scores.reduce((a, b) => a + b, 0) / Math.max(1, scores.length);
      return {
        ...row,
        indexScore,
        avgHourlyUsd: row.hourlyUsdSum / Math.max(1, row.count),
        avgP90Ms: row.p90Sum / Math.max(1, row.count),
        avgCacheHit: row.cacheSum / Math.max(1, row.count),
      };
    })
    .sort((a, b) => b.indexScore - a.indexScore || a.avgHourlyUsd - b.avgHourlyUsd);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.overviewTitle}</h1>
          <p className="page-desc">{t.overviewSub}</p>
        </div>
      </div>

      <section className="surface">
        <div className="table-scroll">
          <table className="lb-table">
            <thead>
              <tr>
                <th style={{ width: 42, textAlign: "center" }}>#</th>
                <th className="left">{t.colModel}</th>
                <th>Ludens Index</th>
                {loadedAdapters.map(ds => (
                  <th key={ds.id}>{pickText(ds.meta.shortName, lang)}</th>
                ))}
                <th>{t.colCacheHit}</th>
                <th>{t.colHourlyUsd}</th>
                <th>P90</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => {
                const color = modelColor(row);
                const targetAdapterId = Object.keys(row.adapterScores)[0] ?? registry.defaultAdapterId;
                return (
                  <tr
                    key={row.id}
                    tabIndex={0}
                    onClick={() => onOpenAdapter(targetAdapterId)}
                    onKeyDown={e => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onOpenAdapter(targetAdapterId);
                      }
                    }}
                  >
                    <td className="rank-cell">{i + 1}</td>
                    <td className="left">
                      <div className="model-cell">
                        <span className={/deepseek/i.test(row.provider) ? "diamond" : "dot"} style={{ background: color }} />
                        <div className="model-name-wrap">
                          <div className="model-primary">
                            <span>{row.model}</span>
                            <span className={`tier-tag ${row.serviceTier === "flex" ? "tier-flex" : "tier-std"}`}>
                              {row.serviceTier === "flex" ? "flex" : "std"}
                            </span>
                          </div>
                          <div className="model-sub">
                            {row.provider} · {lang === "zh" ? `已覆盖 ${row.count}/${loadedAdapters.length} 个 Adapter` : `${row.count}/${loadedAdapters.length} adapter(s)`}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="bar-cell">
                        <span className="bar-track">
                          <span className="bar-fill" style={{ width: `${row.indexScore}%`, background: color }} />
                        </span>
                        <strong>{row.indexScore.toFixed(2)}</strong>
                      </span>
                    </td>
                    {loadedAdapters.map(ds => (
                      <td key={ds.id}>{row.adapterScores[ds.id]?.toFixed(2) ?? "—"}</td>
                    ))}
                    <td>{row.avgCacheHit.toFixed(1)}%</td>
                    <td>${row.avgHourlyUsd.toFixed(2)}/h</td>
                    <td>{formatLatencySec(row.avgP90Ms)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <h2 style={{ margin: "28px 0 12px", fontSize: 16, fontWeight: 700 }}>{t.overviewAdapters}</h2>
      <div className="adapter-cards">
        {registry.adapters.map(adapter => (
          <div
            key={adapter.id}
            tabIndex={0}
            role="button"
            className="adapter-card"
            onClick={() => onOpenAdapter(adapter.id)}
            onKeyDown={e => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onOpenAdapter(adapter.id);
              }
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 15 }}>{pickText(adapter.name, lang)}</strong>
              <span className="tier-tag tier-flex">{adapter.status.toUpperCase()}</span>
            </div>
            <div style={{ fontSize: 13, color: "var(--muted)" }}>{pickText(adapter.summary, lang)}</div>
            <div style={{ fontFamily: "var(--mono)", fontSize: 12, color: "var(--accent-ink)", marginTop: "auto" }}>
              {adapter.entryCount} {t.modelsUnit} · {adapter.packCount} {t.packsUnit} →
            </div>
          </div>
        ))}
        <div className="adapter-card dashed">
          <strong style={{ fontSize: 14, color: "var(--muted)" }}>
            + {lang === "zh" ? "扩展新 Adapter 评测频道" : "Add a New Adapter Benchmark"}
          </strong>
          <div style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.55 }}>
            {t.overviewExtensible}
          </div>
        </div>
      </div>
    </div>
  );
}
