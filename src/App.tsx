import { useEffect, useMemo, useState } from "react";
import { BehavioralFingerprintSection } from "./components/BehavioralFingerprintSection";
import { BreakdownMatrix } from "./components/BreakdownMatrix";
import { ChartsSection } from "./components/ChartsSection";
import { ComparePage } from "./components/ComparePage";
import { LeaderboardTable } from "./components/LeaderboardTable";
import { ModelDrawer } from "./components/ModelDrawer";
import { OverviewPage } from "./components/OverviewPage";
import { ReflexSection } from "./components/ReflexSection";
import { TopNav } from "./components/TopNav";
import { dict, pickText } from "./i18n";
import { formatLatencySec, shortModelLabel } from "./utils/format";
import type { AdapterDataset, BenchmarkRegistry, Lang, ModelEntry, PageView, Theme } from "./types";

export function App() {
  const [lang, setLang] = useState<Lang>("zh");
  const [theme, setTheme] = useState<Theme>("light");
  const [view, setView] = useState<PageView>("leaderboard");
  const [registry, setRegistry] = useState<BenchmarkRegistry | null>(null);
  const [datasets, setDatasets] = useState<Record<string, AdapterDataset>>({});
  const [activeAdapterId, setActiveAdapterId] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [provider, setProvider] = useState("all");
  const [tier, setTier] = useState("all");
  const [paretoOnly, setParetoOnly] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [inspected, setInspected] = useState<ModelEntry | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  }, [lang]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("./data/registry.json");
        if (!res.ok) throw new Error(`Failed to load registry.json (HTTP ${res.status})`);
        const reg = (await res.json()) as BenchmarkRegistry;
        if (cancelled) return;
        setRegistry(reg);
        setActiveAdapterId(reg.defaultAdapterId);

        const loadedEntries = await Promise.all(
          reg.adapters.map(async item => {
            const dsRes = await fetch(`./${item.dataPath}`);
            if (!dsRes.ok) throw new Error(`Failed to load ${item.dataPath} (HTTP ${dsRes.status})`);
            const ds = (await dsRes.json()) as AdapterDataset;
            return [item.id, ds] as const;
          }),
        );
        if (cancelled) return;
        setDatasets(Object.fromEntries(loadedEntries));
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  const activeAdapter = activeAdapterId ? datasets[activeAdapterId] : undefined;

  const filteredEntries = useMemo(() => {
    if (!activeAdapter) return [];
    const q = search.trim().toLowerCase();
    return activeAdapter.entries.filter(entry => {
      if (q && !`${entry.model} ${entry.provider} ${entry.serviceTier}`.toLowerCase().includes(q)) return false;
      if (provider !== "all" && entry.provider !== provider) return false;
      if (tier !== "all" && entry.serviceTier !== tier) return false;
      if (paretoOnly && !entry.core.paretoOptimal) return false;
      return true;
    });
  }, [activeAdapter, search, provider, tier, paretoOnly]);

  const leaders = useMemo(() => {
    if (!activeAdapter || activeAdapter.entries.length === 0) return null;
    const all = activeAdapter.entries;
    const topScore = [...all].sort((a, b) => b.core.compositeScore - a.core.compositeScore)[0]!;
    const cheapest = [...all].sort((a, b) => a.core.replayHourlyUsd - b.core.replayHourlyUsd)[0]!;
    const fastestP90 = [...all].sort((a, b) => a.core.latencyP90Ms - b.core.latencyP90Ms)[0]!;
    const topCache = [...all].sort((a, b) => b.core.replayCacheHitRate - a.core.replayCacheHitRate)[0]!;
    const totalCases = all[0]?.caseSamples.length ?? 0;
    const sliceCount = all[0]?.replaySlices.length ?? 0;
    return { topScore, cheapest, fastestP90, topCache, totalCases, sliceCount };
  }, [activeAdapter]);

  function toggleCompare(id: string) {
    setCompareIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : prev.length < 4 ? [...prev, id] : prev));
  }

  function openAdapter(id: string) {
    setActiveAdapterId(id);
    setView("leaderboard");
    setSearch("");
    setProvider("all");
    setTier("all");
    setParetoOnly(false);
    setCompareIds([]);
  }

  const t = dict[lang];

  return (
    <>
      <TopNav
        lang={lang}
        theme={theme}
        view={view}
        compareCount={compareIds.length}
        onChangeView={setView}
        onToggleLang={() => setLang(l => (l === "zh" ? "en" : "zh"))}
        onToggleTheme={() => setTheme(th => (th === "light" ? "dark" : "light"))}
      />

      {error && (
        <main className="page">
          <div className="surface" style={{ padding: 24, color: "var(--critical)" }}>
            Error loading benchmark dataset: {error}
          </div>
        </main>
      )}

      {!error && (!registry || !activeAdapter) && (
        <main className="page">
          <div className="surface" style={{ padding: 36, textAlign: "center", color: "var(--muted)" }}>
            Loading Ludens Benchmark datasets...
          </div>
        </main>
      )}

      {registry && activeAdapter && view === "leaderboard" && (
        <main>
          {/* Band 1: Compact Neutral Header + Inline Reference Strip + Rich Main Leaderboard ABOVE THE FOLD */}
          <section className="page-band">
            <div className="container">
              <div className="hero-compact">
                <div>
                  <h1 className="page-title">
                    {pickText(activeAdapter.meta.name, lang)} — {t.navLeaderboard}
                  </h1>
                  <p className="page-desc">{pickText(activeAdapter.meta.description, lang)}</p>
                </div>
                <nav className="anchor-nav" aria-label="Page sections">
                  <a className="anchor-link" href="#leaderboard">{lang === "zh" ? "模型榜单" : "Rankings"}</a>
                  <a className="anchor-link" href="#frontiers">{lang === "zh" ? "帕累托前沿" : "Frontiers"}</a>
                  <a className="anchor-link" href="#economics">{lang === "zh" ? "成本与缓存" : "Economics"}</a>
                  {activeAdapter.customCharts.length > 0 && (
                    <a className="anchor-link" href="#conservatism">{lang === "zh" ? "保守度校准" : "Calibration"}</a>
                  )}
                  {activeAdapter.entries.some(e => e.reflex) && (
                    <a className="anchor-link" href="#reflex">{lang === "zh" ? "实时生存" : "Reflex"}</a>
                  )}
                  {activeAdapter.entries.some(e => e.behavioralProfile) && (
                    <a className="anchor-link" href="#personality">{lang === "zh" ? "性格画像" : "Fingerprint"}</a>
                  )}
                  <a className="anchor-link" href="#matrix">{lang === "zh" ? "能力矩阵" : "Matrix"}</a>
                  <a className="anchor-link" href="#evidence">{lang === "zh" ? "真实案例" : "Evidence"}</a>
                </nav>
              </div>

              {leaders && (
                <div className="summary-strip">
                  <div className="summary-cell">
                    <span className="summary-k">{lang === "zh" ? "最高综合分" : "Top Composite"}</span>
                    <span className="summary-v">{shortModelLabel(leaders.topScore)}</span>
                    <span className="summary-sub">
                      {leaders.topScore.core.compositeScore.toFixed(2)} · {leaders.topScore.core.schemaErrorRate.toFixed(0)}% {lang === "zh" ? "错误率" : "err"}
                    </span>
                  </div>
                  <div className="summary-cell">
                    <span className="summary-k">{lang === "zh" ? "最低持续成本" : "Lowest Cost"}</span>
                    <span className="summary-v">{shortModelLabel(leaders.cheapest)}</span>
                    <span className="summary-sub">${leaders.cheapest.core.replayHourlyUsd.toFixed(2)}/h</span>
                  </div>
                  <div className="summary-cell">
                    <span className="summary-k">{lang === "zh" ? "最快 P90 延迟" : "Fastest P90"}</span>
                    <span className="summary-v">{shortModelLabel(leaders.fastestP90)}</span>
                    <span className="summary-sub">{formatLatencySec(leaders.fastestP90.core.latencyP90Ms)}</span>
                  </div>
                  <div className="summary-cell">
                    <span className="summary-k">{lang === "zh" ? "最高缓存命中" : "Top Cache Hit"}</span>
                    <span className="summary-v">{shortModelLabel(leaders.topCache)}</span>
                    <span className="summary-sub">
                      {leaders.topCache.core.replayCacheHitRate.toFixed(1)}% · {leaders.topCache.core.cacheCliffs} {lang === "zh" ? "次断崖" : "cliffs"}
                    </span>
                  </div>
                  <div className="summary-cell">
                    <span className="summary-k">{lang === "zh" ? "单模型样本量" : "Samples / Model"}</span>
                    <span className="summary-v">
                      {leaders.totalCases} {lang === "zh" ? "冻结题" : "cases"}
                      {leaders.sliceCount > 0 ? ` + ${leaders.sliceCount} ${lang === "zh" ? "段回放" : "slices"}` : ""}
                    </span>
                    <span className="summary-sub">
                      {activeAdapter.meta.packs.length} {lang === "zh" ? "套题包" : "packs"} · {registry.generatedAt.slice(0, 10)}
                    </span>
                  </div>
                </div>
              )}

              <LeaderboardTable
                adapters={registry.adapters}
                activeAdapterId={activeAdapterId}
                onSelectAdapter={openAdapter}
                adapter={activeAdapter}
                entries={filteredEntries}
                lang={lang}
                search={search}
                provider={provider}
                tier={tier}
                paretoOnly={paretoOnly}
                compareIds={compareIds}
                onSearchChange={setSearch}
                onProviderChange={setProvider}
                onTierChange={setTier}
                onParetoOnlyChange={setParetoOnly}
                onToggleCompare={toggleCompare}
                onOpenCompare={() => setView("compare")}
                onSelectModel={setInspected}
              />
            </div>
          </section>

          {/* Bands 2, 3, 4: Full-Width Visual Gallery (Frontiers, Economics Bars, Behavioral Quadrant) */}
          <ChartsSection
            adapter={activeAdapter}
            entries={filteredEntries}
            lang={lang}
            onSelectModel={setInspected}
          />

          {/* Band 4.5: Real-Time Threat & Combat Survival Simulator (R1-R5) */}
          <ReflexSection
            entries={filteredEntries}
            lang={lang}
            onSelectModel={setInspected}
          />

          {/* Band 5: 6-Axis Bidirectional Behavioral Fingerprint (Non-Ranking Style Profile) */}
          <BehavioralFingerprintSection
            entries={filteredEntries}
            lang={lang}
            onSelectModel={setInspected}
          />

          {/* Bands 6, 7: Per-Category Heatmap Matrix + High-Divergence Live Tool-Call Showcase */}
          <BreakdownMatrix
            adapter={activeAdapter}
            entries={filteredEntries}
            lang={lang}
            onSelectModel={setInspected}
            onOpenCompare={() => setView("compare")}
          />
        </main>
      )}

      {registry && view === "overview" && (
        <main className="page">
          <OverviewPage
            lang={lang}
            registry={registry}
            datasets={datasets}
            onOpenAdapter={openAdapter}
          />
        </main>
      )}

      {activeAdapter && view === "compare" && (
        <main className="page">
          <ComparePage
            adapter={activeAdapter}
            lang={lang}
            selectedIds={compareIds}
            onSetIds={setCompareIds}
          />
        </main>
      )}

      <footer className="site-footer">
        Ludens Benchmark · Schema-Driven Multi-Adapter Autonomous Agent Evaluation Showcase
      </footer>

      <ModelDrawer entry={inspected} lang={lang} onClose={() => setInspected(null)} />
    </>
  );
}
