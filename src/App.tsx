import { useEffect, useMemo, useState } from "react";
import { ChartsSection } from "./components/ChartsSection";
import { ComparePage } from "./components/ComparePage";
import { LeaderboardTable } from "./components/LeaderboardTable";
import { MethodologyPage } from "./components/MethodologyPage";
import { ModelDrawer } from "./components/ModelDrawer";
import { OverviewPage } from "./components/OverviewPage";
import { TopNav } from "./components/TopNav";
import { dict, pickText } from "./i18n";
import type { AdapterDataset, BenchmarkRegistry, Lang, ModelEntry, PageView, Theme } from "./types";

export function App() {
  const [lang, setLang] = useState<Lang>("zh");
  const [theme, setTheme] = useState<Theme>("light");
  const [view, setView] = useState<PageView>("leaderboard");
  const [registry, setRegistry] = useState<BenchmarkRegistry | null>(null);
  const [datasets, setDatasets] = useState<Record<string, AdapterDataset>>({});
  const [activeAdapterId, setActiveAdapterId] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  // Filters & interactive selections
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
        registry={registry}
        activeAdapterId={activeAdapterId}
        compareCount={compareIds.length}
        onChangeView={setView}
        onSelectAdapter={openAdapter}
        onToggleLang={() => setLang(l => (l === "zh" ? "en" : "zh"))}
        onToggleTheme={() => setTheme(th => (th === "light" ? "dark" : "light"))}
      />

      <main className="page">
        {error && (
          <div className="surface" style={{ padding: 24, color: "var(--critical)" }}>
            Error loading benchmark dataset: {error}
          </div>
        )}

        {!error && (!registry || !activeAdapter) && (
          <div className="surface" style={{ padding: 36, textAlign: "center", color: "var(--muted)" }}>
            Loading Ludens Benchmark datasets...
          </div>
        )}

        {registry && activeAdapter && view === "leaderboard" && (
          <>
            <div className="page-header">
              <div>
                <h1 className="page-title">
                  {pickText(activeAdapter.meta.name, lang)} — {t.navLeaderboard}
                </h1>
                <p className="page-desc">{pickText(activeAdapter.meta.description, lang)}</p>
              </div>
              <div className="pack-chips">
                {activeAdapter.meta.packs.map(p => (
                  <span key={`${p.packId}@${p.version}`} className="pack-chip">
                    {p.packId}@{p.version}
                  </span>
                ))}
              </div>
            </div>

            <ChartsSection
              adapter={activeAdapter}
              entries={filteredEntries}
              lang={lang}
              onSelectModel={setInspected}
            />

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
              onSelectModel={setInspected}
            />
          </>
        )}

        {registry && view === "overview" && (
          <OverviewPage
            lang={lang}
            registry={registry}
            datasets={datasets}
            onOpenAdapter={openAdapter}
          />
        )}

        {activeAdapter && view === "compare" && (
          <ComparePage
            adapter={activeAdapter}
            lang={lang}
            selectedIds={compareIds}
            onSetIds={setCompareIds}
          />
        )}

        {activeAdapter && view === "methodology" && (
          <MethodologyPage adapter={activeAdapter} lang={lang} />
        )}
      </main>

      <footer className="site-footer">
        Ludens Benchmark · Schema-Driven Multi-Adapter Autonomous Agent Evaluation Showcase
      </footer>

      <ModelDrawer entry={inspected} lang={lang} onClose={() => setInspected(null)} />
    </>
  );
}
