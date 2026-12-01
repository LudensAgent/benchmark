import { useEffect, useMemo, useState } from "react";
import { BehavioralFingerprintSection } from "./components/BehavioralFingerprintSection";
import { BreakdownMatrix } from "./components/BreakdownMatrix";
import { ChartsSection } from "./components/ChartsSection";
import { ComparePage } from "./components/ComparePage";
import { LeaderboardTable } from "./components/LeaderboardTable";
import { ModelDrawer } from "./components/ModelDrawer";
import { OverviewPage } from "./components/OverviewPage";
import { ProviderLogo } from "./components/ProviderLogo";
import { ReflexSection } from "./components/ReflexSection";
import { RiskAversionSection } from "./components/RiskAversionSection";
import { TopNav } from "./components/TopNav";
import { dict, pickText } from "./i18n";
import { formatLatencySec, providerAccentColor, shortModelLabel } from "./utils/format";
import type { ActionInspectorFocus, AdapterDataset, BenchmarkRegistry, Lang, ModelEntry, PageView, Theme } from "./types";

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
  const [spotlightProvider, setSpotlightProvider] = useState<string | null>(null);
  const [tier, setTier] = useState("all");
  const [paretoOnly, setParetoOnly] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [inspected, setInspected] = useState<{ entry: ModelEntry; focus?: ActionInspectorFocus } | null>(null);
  const [activeSection, setActiveSection] = useState<string>("leaderboard");

  const handleSelectModel = (entry: ModelEntry, focus?: ActionInspectorFocus) => {
    setInspected({ entry, focus });
  };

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

  const sectionItems = useMemo(() => {
    if (!activeAdapter) return [];
    const items: Array<{ id: string; label: string }> = [
      { id: "leaderboard", label: lang === "zh" ? "模型榜单" : "Leaderboard" },
      { id: "frontiers", label: lang === "zh" ? "性价比与速度" : "Cost & Speed" },
      { id: "economics", label: lang === "zh" ? "花费与效率" : "Cost & Efficiency" },
    ];
    if (activeAdapter.customCharts.length > 0) {
      items.push({ id: "conservatism", label: lang === "zh" ? "行动与避险" : "Risk Balance" });
    }
    if (activeAdapter.entries.some(e => e.reflex)) {
      items.push({ id: "reflex", label: lang === "zh" ? "遇敌反应" : "Combat Reflex" });
    }
    if (activeAdapter.entries.some(e => e.riskAversion)) {
      items.push({ id: "risk-aversion", label: lang === "zh" ? "风险厌恶度" : "Risk Aversion" });
    }
    if (activeAdapter.entries.some(e => e.behavioralProfile)) {
      items.push({ id: "personality", label: lang === "zh" ? "玩法偏好" : "Play Style" });
    }
    if (activeAdapter.columnGroups.length > 0) {
      items.push({ id: "matrix", label: lang === "zh" ? "各题型得分" : "Score Matrix" });
    }
    items.push({ id: "evidence", label: lang === "zh" ? "真实操作案例" : "Live Examples" });
    return items;
  }, [activeAdapter, lang]);

  useEffect(() => {
    if (view !== "leaderboard" || sectionItems.length === 0) return;
    const observer = new IntersectionObserver(
      entries => {
        const visible = entries
          .filter(e => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id);
        }
      },
      { rootMargin: "-72px 0px -65% 0px", threshold: 0 },
    );
    for (const item of sectionItems) {
      const el = document.getElementById(item.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [view, sectionItems]);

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

  const providersInBoard = useMemo(
    () => [...new Set(filteredEntries.map(e => e.provider))],
    [filteredEntries],
  );

  function openAdapter(id: string) {
    setActiveAdapterId(id);
    setView("leaderboard");
    setSearch("");
    setProvider("all");
    setSpotlightProvider(null);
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
        adapters={registry?.adapters ?? []}
        activeAdapterId={activeAdapterId}
        compareCount={compareIds.length}
        onChangeView={setView}
        onSelectAdapter={openAdapter}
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
        <div className="bench-shell">
          <aside className="side-toc" aria-label={lang === "zh" ? "页面导航" : "On this page"}>
            <div className="side-toc-title">{lang === "zh" ? "目录导航" : "Sections"}</div>
            <nav className="side-toc-list">
              {sectionItems.map(item => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className={`side-toc-link ${activeSection === item.id ? "active" : ""}`}
                  onClick={() => setActiveSection(item.id)}
                >
                  {item.label}
                </a>
              ))}
            </nav>
          </aside>

          <main className="bench-content">
            {/* Hero Header */}
            <div className="hero-band">
              <div className="container">
                <div className="hero-compact" style={{ marginBottom: 0 }}>
                  <div>
                    <h1 className="page-title">
                      {pickText(activeAdapter.meta.name, lang)}
                    </h1>
                    <p className="page-desc">{pickText(activeAdapter.meta.description, lang)}</p>
                  </div>
                  {activeAdapter.meta.repoUrl && (
                    <a
                      className="repo-link-btn"
                      href={activeAdapter.meta.repoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <svg viewBox="0 0 16 16" width={15} height={15} fill="currentColor" aria-hidden="true">
                        <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
                      </svg>
                      <span>{lang === "zh" ? "评测仓库 (GitHub)" : "Benchmark Repo"}</span>
                    </a>
                  )}
                </div>
              </div>
            </div>

            {/* Sticky Frosted-Glass Vendor Spotlight Bar */}
            {providersInBoard.length > 1 && (
              <div className="vendor-spotlight-bar" role="region" aria-label={lang === "zh" ? "厂商聚光灯" : "Vendor spotlight"}>
                <div className="container vendor-spotlight-inner">
                  <button
                    type="button"
                    className={`vendor-spotlight-chip ${spotlightProvider === null ? "active" : ""}`}
                    style={spotlightProvider === null ? { borderColor: "var(--accent)" } : undefined}
                    onClick={() => setSpotlightProvider(null)}
                  >
                    {lang === "zh" ? `全部 (${filteredEntries.length})` : `All (${filteredEntries.length})`}
                  </button>
                  {providersInBoard.map(prov => {
                    const selected = spotlightProvider === prov;
                    const provColor = providerAccentColor(prov);
                    const count = filteredEntries.filter(e => e.provider === prov).length;
                    return (
                      <button
                        key={prov}
                        type="button"
                        className={`vendor-spotlight-chip ${selected ? "active" : ""} ${spotlightProvider !== null && !selected ? "dimmed" : ""}`}
                        style={selected ? { borderColor: provColor } : undefined}
                        onClick={() => setSpotlightProvider(prev => (prev === prov ? null : prov))}
                      >
                        <ProviderLogo provider={prov} size={14} color={provColor} />
                        <span>{prov}</span>
                        <span style={{ fontSize: 10.5, color: "var(--muted)", fontFamily: "var(--mono)" }}>{count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Section 1: Inline Reference Strip + Main Leaderboard */}
            <section className="page-band" id="leaderboard">
              <div className="container">

                {leaders && (
                  <div className="summary-strip">
                    <div className="summary-cell">
                      <span className="summary-k">{lang === "zh" ? "最高综合分" : "Top Score"}</span>
                      <span className="summary-v">{shortModelLabel(leaders.topScore)}</span>
                      <span className="summary-sub">
                        {leaders.topScore.core.compositeScore.toFixed(2)} · {leaders.topScore.core.schemaErrorRate.toFixed(0)}% {lang === "zh" ? "格式错" : "err"}
                      </span>
                    </div>
                    <div className="summary-cell">
                      <span className="summary-k">{lang === "zh" ? "最低每小时成本" : "Lowest Cost"}</span>
                      <span className="summary-v">{shortModelLabel(leaders.cheapest)}</span>
                      <span className="summary-sub">${leaders.cheapest.core.replayHourlyUsd.toFixed(2)}/h</span>
                    </div>
                    <div className="summary-cell">
                      <span className="summary-k">{lang === "zh" ? "最快响应 (P90)" : "Fastest (P90)"}</span>
                      <span className="summary-v">{shortModelLabel(leaders.fastestP90)}</span>
                      <span className="summary-sub">{formatLatencySec(leaders.fastestP90.core.latencyP90Ms)}</span>
                    </div>
                    <div className="summary-cell">
                      <span className="summary-k">{lang === "zh" ? "最高缓存命中" : "Top Cache Hit"}</span>
                      <span className="summary-v">{shortModelLabel(leaders.topCache)}</span>
                      <span className="summary-sub">
                        {leaders.topCache.core.replayCacheHitRate.toFixed(1)}% · {leaders.topCache.core.cacheCliffs} {lang === "zh" ? "次失效" : "drops"}
                      </span>
                    </div>
                    <div className="summary-cell">
                      <span className="summary-k">{lang === "zh" ? "单模型测试量" : "Tests / Model"}</span>
                      <span className="summary-v">
                        {leaders.totalCases} {lang === "zh" ? "场景题" : "cases"}
                        {leaders.sliceCount > 0 ? ` + ${leaders.sliceCount} ${lang === "zh" ? "段回放" : "replays"}` : ""}
                      </span>
                      <span className="summary-sub">
                        {activeAdapter.meta.packs.length} {lang === "zh" ? "套题包" : "packs"} · {registry.generatedAt.slice(0, 10)}
                      </span>
                    </div>
                  </div>
                )}

                <LeaderboardTable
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
                  onSelectModel={handleSelectModel}
                />
              </div>
            </section>

            <ChartsSection
              adapter={activeAdapter}
              entries={filteredEntries}
              lang={lang}
              activeProvider={spotlightProvider}
              onSelectModel={handleSelectModel}
            />

            <ReflexSection
              entries={filteredEntries}
              lang={lang}
              onSelectModel={handleSelectModel}
            />

            <RiskAversionSection
              entries={filteredEntries}
              lang={lang}
              onSelectModel={handleSelectModel}
            />

            <BehavioralFingerprintSection
              entries={filteredEntries}
              lang={lang}
              onSelectModel={handleSelectModel}
            />

            <BreakdownMatrix
              adapter={activeAdapter}
              entries={filteredEntries}
              lang={lang}
              onSelectModel={handleSelectModel}
              onOpenCompare={() => setView("compare")}
            />
          </main>
        </div>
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

      <ModelDrawer
        entry={inspected?.entry ?? null}
        focus={inspected?.focus ?? null}
        lang={lang}
        onClearFocus={() => setInspected(prev => (prev ? { entry: prev.entry } : null))}
        onSelectFocus={focus => setInspected(prev => (prev ? { entry: prev.entry, focus } : null))}
        onClose={() => setInspected(null)}
      />
    </>
  );
}
