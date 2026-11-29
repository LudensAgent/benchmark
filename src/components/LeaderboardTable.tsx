import { useMemo, useState } from "react";
import { dict, pickText } from "../i18n";
import type { AdapterDataset, Lang, ModelEntry, RegistryAdapterItem } from "../types";
import { formatLatencySec, formatMetric, modelColor } from "../utils/format";
import { ProviderLogo } from "./ProviderLogo";

interface LeaderboardTableProps {
  adapters: RegistryAdapterItem[];
  activeAdapterId: string;
  onSelectAdapter: (id: string) => void;
  adapter: AdapterDataset;
  entries: ModelEntry[];
  lang: Lang;
  search: string;
  provider: string;
  tier: string;
  paretoOnly: boolean;
  compareIds: string[];
  onSearchChange: (value: string) => void;
  onProviderChange: (value: string) => void;
  onTierChange: (value: string) => void;
  onParetoOnlyChange: (value: boolean) => void;
  onToggleCompare: (id: string) => void;
  onOpenCompare: () => void;
  onSelectModel: (entry: ModelEntry) => void;
}

type SortKey = string;

function sortValue(entry: ModelEntry, key: SortKey): number | null {
  switch (key) {
    case "compositeScore": return entry.core.compositeScore;
    case "passRate": return entry.core.passCount / Math.max(1, entry.core.totalCases);
    case "schemaErrorRate": return entry.core.schemaErrorRate;
    case "replayCacheHitRate": return entry.core.replayCacheHitRate;
    case "replayHourlyUsd": return entry.core.replayHourlyUsd;
    case "latencyP90Ms": return entry.core.latencyP90Ms;
    case "stehMPerHr": return entry.core.stehMPerHr;
    default: {
      const value = entry.metrics[key];
      return typeof value === "number" && Number.isFinite(value) ? value : null;
    }
  }
}

export function LeaderboardTable({
  adapters,
  activeAdapterId,
  onSelectAdapter,
  adapter,
  entries,
  lang,
  search,
  provider,
  tier,
  paretoOnly,
  compareIds,
  onSearchChange,
  onProviderChange,
  onTierChange,
  onParetoOnlyChange,
  onToggleCompare,
  onOpenCompare,
  onSelectModel,
}: LeaderboardTableProps) {
  const t = dict[lang];
  const [sortKey, setSortKey] = useState<SortKey>("compositeScore");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [expanded, setExpanded] = useState(false);

  const providers = useMemo(() => [...new Set(adapter.entries.map(e => e.provider))].sort(), [adapter.entries]);
  const tiers = useMemo(() => [...new Set(adapter.entries.map(e => e.serviceTier))].sort(), [adapter.entries]);

  const sorted = useMemo(() => {
    const list = [...entries];
    list.sort((a, b) => {
      const av = sortValue(a, sortKey);
      const bv = sortValue(b, sortKey);
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      return sortDir === "desc" ? bv - av : av - bv;
    });
    return list;
  }, [entries, sortKey, sortDir]);

  function handleSort(key: SortKey, defaultDir: "desc" | "asc" = "desc") {
    if (sortKey === key) {
      setSortDir(prev => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir(defaultDir);
    }
  }

  function onSortKeyDown(event: React.KeyboardEvent, key: SortKey, defaultDir: "desc" | "asc" = "desc") {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleSort(key, defaultDir);
    }
  }

  const arrow = (key: SortKey) => (sortKey === key ? (sortDir === "desc" ? " ↓" : " ↑") : "");
  const expandedGroups = expanded ? adapter.columnGroups : [];
  const hasCalib = adapter.entries.some(e => typeof e.metrics.calibScore === "number");
  const hasHesitation = adapter.entries.some(e => typeof e.metrics.hesitationCount === "number");
  const hasChains = adapter.entries.some(e => typeof e.metrics.multiStepChains === "number");

  return (
    <div id="leaderboard">
      <div className="table-toolbar">
        <div className="filter-row">
          <select
            className="select-input select-adapter"
            value={activeAdapterId}
            onChange={e => onSelectAdapter(e.target.value)}
            aria-label={t.adapterLabel}
          >
            {adapters.map(item => (
              <option key={item.id} value={item.id}>
                {lang === "zh" ? "环境：" : "Env: "}
                {pickText(item.name, lang)} ({item.entryCount})
              </option>
            ))}
          </select>
          <input
            type="search"
            className="search-input"
            value={search}
            onChange={e => onSearchChange(e.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
          />
          <select className="select-input" value={provider} onChange={e => onProviderChange(e.target.value)} aria-label={t.allProviders}>
            <option value="all">{t.allProviders}</option>
            {providers.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
          <select className="select-input" value={tier} onChange={e => onTierChange(e.target.value)} aria-label={t.allTiers}>
            <option value="all">{t.allTiers}</option>
            {tiers.map(tr => <option key={tr} value={tr}>{tr.toUpperCase()}</option>)}
          </select>
          <button
            type="button"
            className={`toggle-pill ${paretoOnly ? "active" : ""}`}
            onClick={() => onParetoOnlyChange(!paretoOnly)}
          >
            ★ {t.paretoOnly}
          </button>
        </div>
        <div className="filter-row">
          <button
            type="button"
            className={`toggle-pill ${expanded ? "active" : ""}`}
            onClick={() => setExpanded(prev => !prev)}
          >
            {expanded ? `⊟ ${t.collapseColumns}` : `⊞ ${t.expandColumns}`}
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={compareIds.length < 2}
            onClick={onOpenCompare}
          >
            {t.compareSelected} ({compareIds.length}/4)
          </button>
        </div>
      </div>

      <div className="table-frame">
        <div className="table-scroll">
          <table className="lb-table">
            <thead>
              <tr className="group-row">
                <th colSpan={3}>{lang === "zh" ? "模型配置" : "Model"}</th>
                <th colSpan={3}>{lang === "zh" ? "决策质量" : "Decision Quality"}</th>
                <th colSpan={4}>{lang === "zh" ? "缓存、速度与成本" : "Cache, Speed & Cost"}</th>
                {(hasCalib || hasHesitation || hasChains) && (
                  <th colSpan={(hasCalib ? 1 : 0) + (hasHesitation ? 1 : 0) + (hasChains ? 1 : 0)}>
                    {lang === "zh" ? "行为校准" : "Risk & Behavior"}
                  </th>
                )}
                {expandedGroups.map(group => (
                  <th key={group.id} colSpan={group.columns.length}>{pickText(group.label, lang)}</th>
                ))}
              </tr>
              <tr>
                <th style={{ width: 32, textAlign: "center" }} />
                <th style={{ width: 36, textAlign: "center" }}>{t.colRank}</th>
                <th className="left">{t.colModel}</th>
                <th tabIndex={0} role="button" className={`sortable ${sortKey === "compositeScore" ? "sorted" : ""}`} onClick={() => handleSort("compositeScore", "desc")} onKeyDown={e => onSortKeyDown(e, "compositeScore", "desc")}>
                  {t.colComposite}{arrow("compositeScore")}
                </th>
                <th tabIndex={0} role="button" className={`sortable ${sortKey === "passRate" ? "sorted" : ""}`} onClick={() => handleSort("passRate", "desc")} onKeyDown={e => onSortKeyDown(e, "passRate", "desc")}>
                  {t.colPass}{arrow("passRate")}
                </th>
                <th tabIndex={0} role="button" className={`sortable ${sortKey === "schemaErrorRate" ? "sorted" : ""}`} onClick={() => handleSort("schemaErrorRate", "asc")} onKeyDown={e => onSortKeyDown(e, "schemaErrorRate", "asc")}>
                  {t.colSchemaErr}{arrow("schemaErrorRate")}
                </th>
                <th tabIndex={0} role="button" className={`sortable ${sortKey === "replayCacheHitRate" ? "sorted" : ""}`} onClick={() => handleSort("replayCacheHitRate", "desc")} onKeyDown={e => onSortKeyDown(e, "replayCacheHitRate", "desc")}>
                  {t.colCacheHit}{arrow("replayCacheHitRate")}
                </th>
                <th tabIndex={0} role="button" className={`sortable ${sortKey === "replayHourlyUsd" ? "sorted" : ""}`} onClick={() => handleSort("replayHourlyUsd", "asc")} onKeyDown={e => onSortKeyDown(e, "replayHourlyUsd", "asc")}>
                  {t.colHourlyUsd}{arrow("replayHourlyUsd")}
                </th>
                <th tabIndex={0} role="button" className={`sortable ${sortKey === "latencyP90Ms" ? "sorted" : ""}`} onClick={() => handleSort("latencyP90Ms", "asc")} onKeyDown={e => onSortKeyDown(e, "latencyP90Ms", "asc")}>
                  {t.colLatency}{arrow("latencyP90Ms")}
                </th>
                <th tabIndex={0} role="button" className={`sortable ${sortKey === "stehMPerHr" ? "sorted" : ""}`} onClick={() => handleSort("stehMPerHr", "desc")} onKeyDown={e => onSortKeyDown(e, "stehMPerHr", "desc")}>
                  STEH{arrow("stehMPerHr")}
                </th>
                {hasCalib && (
                  <th tabIndex={0} role="button" className={`sortable ${sortKey === "calibScore" ? "sorted" : ""}`} onClick={() => handleSort("calibScore", "desc")} onKeyDown={e => onSortKeyDown(e, "calibScore", "desc")}>
                    {t.colCalib}{arrow("calibScore")}
                  </th>
                )}
                {hasHesitation && (
                  <th tabIndex={0} role="button" className={`sortable ${sortKey === "hesitationCount" ? "sorted" : ""}`} onClick={() => handleSort("hesitationCount", "asc")} onKeyDown={e => onSortKeyDown(e, "hesitationCount", "asc")}>
                    {lang === "zh" ? "犹豫查表" : "Stalls"}{arrow("hesitationCount")}
                  </th>
                )}
                {hasChains && (
                  <th tabIndex={0} role="button" className={`sortable ${sortKey === "multiStepChains" ? "sorted" : ""}`} onClick={() => handleSort("multiStepChains", "desc")} onKeyDown={e => onSortKeyDown(e, "multiStepChains", "desc")}>
                    {lang === "zh" ? "多步链" : "Chains"}{arrow("multiStepChains")}
                  </th>
                )}
                {expandedGroups.flatMap(group =>
                  group.columns.map(col => (
                    <th
                      key={col.key}
                      tabIndex={0}
                      role="button"
                      className={`sortable ${sortKey === col.key ? "sorted" : ""}`}
                      onClick={() => handleSort(col.key, col.higherIsBetter ? "desc" : "asc")}
                      onKeyDown={e => onSortKeyDown(e, col.key, col.higherIsBetter ? "desc" : "asc")}
                    >
                      {pickText(col.label, lang)}{arrow(col.key)}
                    </th>
                  )),
                )}
              </tr>
            </thead>
            <tbody>
              {sorted.length === 0 ? (
                <tr>
                  <td colSpan={24} style={{ textAlign: "center", padding: 36, color: "var(--muted)", fontFamily: "inherit" }}>
                    {t.noMatchingModels}
                  </td>
                </tr>
              ) : (
                sorted.map((entry, index) => {
                  const color = modelColor(entry);
                  const checked = compareIds.includes(entry.id);
                  const schemaClass = entry.core.schemaErrorRate === 0
                    ? "val-good"
                    : entry.core.schemaErrorRate <= 2
                      ? "val-warn"
                      : "val-bad";
                  const hesVal = entry.metrics.hesitationCount;
                  const hesClass = typeof hesVal === "number"
                    ? (hesVal <= 1 ? "val-good" : hesVal <= 3 ? "val-warn" : "val-bad")
                    : "";
                  return (
                    <tr
                      key={entry.id}
                      tabIndex={0}
                      onClick={() => onSelectModel(entry)}
                      onKeyDown={e => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectModel(entry);
                        }
                      }}
                    >
                      <td
                        style={{ textAlign: "center" }}
                        onClick={e => e.stopPropagation()}
                        onKeyDown={e => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!checked && compareIds.length >= 4}
                          onChange={() => onToggleCompare(entry.id)}
                          aria-label={`Compare ${entry.displayName}`}
                        />
                      </td>
                      <td className="rank-cell">{index + 1}</td>
                      <td className="left">
                        <div className="model-cell">
                          <span className="provider-logo-wrap" title={entry.provider}>
                            <ProviderLogo provider={entry.provider} size={18} color={color} />
                          </span>
                          <div className="model-name-wrap">
                            <div className="model-primary">
                              <span>{entry.model}</span>
                              <span className={`tier-tag ${entry.serviceTier === "flex" ? "tier-flex" : "tier-std"}`}>
                                {entry.serviceTier === "flex" ? "flex" : "std"}
                              </span>
                              {entry.core.paretoOptimal && (
                                <span className="pareto-tag pareto-yes">★ {t.paretoOptimal}</span>
                              )}
                            </div>
                            <div className="model-sub">
                              {entry.provider} · reasoning={entry.reasoningEffort}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="bar-cell">
                          <span className="bar-track">
                            <span className="bar-fill" style={{ width: `${entry.core.compositeScore}%`, background: color }} />
                          </span>
                          <strong>{entry.core.compositeScore.toFixed(2)}</strong>
                        </span>
                      </td>
                      <td>{entry.core.passCount}/{entry.core.totalCases}</td>
                      <td className={schemaClass}>{entry.core.schemaErrorRate.toFixed(1)}%</td>
                      <td className={entry.core.replayCacheHitRate >= 95 ? "val-good" : ""}>
                        {entry.core.replayCacheHitRate.toFixed(1)}%
                      </td>
                      <td className={entry.core.replayHourlyUsd <= 5 ? "val-good" : entry.core.replayHourlyUsd >= 20 ? "val-warn" : ""}>
                        ${entry.core.replayHourlyUsd.toFixed(2)}/h
                      </td>
                      <td>
                        {formatLatencySec(entry.core.latencyP50Ms)} /{" "}
                        <span className={entry.core.latencyP90Ms <= 3500 ? "val-good" : ""}>
                          {formatLatencySec(entry.core.latencyP90Ms)}
                        </span>
                      </td>
                      <td>{entry.core.stehMPerHr.toFixed(1)}M</td>
                      {hasCalib && (
                        <td>
                          {typeof entry.metrics.calibScore === "number" ? (
                            <span className="bar-cell">
                              <span className="bar-track">
                                <span className="bar-fill" style={{ width: `${entry.metrics.calibScore}%`, background: "var(--sky)" }} />
                              </span>
                              <span>{entry.metrics.calibScore.toFixed(1)}</span>
                            </span>
                          ) : "—"}
                        </td>
                      )}
                      {hasHesitation && (
                        <td className={hesClass}>
                          {formatMetric(entry.metrics.hesitationCount, "ratio", 12)}
                        </td>
                      )}
                      {hasChains && (
                        <td>{formatMetric(entry.metrics.multiStepChains, "int")}</td>
                      )}
                      {expandedGroups.flatMap(group =>
                        group.columns.map(col => (
                          <td key={col.key}>
                            {formatMetric(entry.metrics[col.key], col.format, col.denominator)}
                          </td>
                        )),
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="table-footer">
          <span>{t.clickRowHint}</span>
          <span style={{ fontFamily: "var(--mono)" }}>
            {sorted.length} / {adapter.entries.length} {t.modelsUnit}
          </span>
        </div>
      </div>
    </div>
  );
}
