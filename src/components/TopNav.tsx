import { dict, pickText } from "../i18n";
import type { BenchmarkRegistry, Lang, PageView, Theme } from "../types";

interface TopNavProps {
  lang: Lang;
  theme: Theme;
  view: PageView;
  registry: BenchmarkRegistry | null;
  activeAdapterId: string;
  compareCount: number;
  onChangeView: (view: PageView) => void;
  onSelectAdapter: (id: string) => void;
  onToggleLang: () => void;
  onToggleTheme: () => void;
}

export function TopNav({
  lang,
  theme,
  view,
  registry,
  activeAdapterId,
  compareCount,
  onChangeView,
  onSelectAdapter,
  onToggleLang,
  onToggleTheme,
}: TopNavProps) {
  const t = dict[lang];
  const updatedDate = registry ? registry.generatedAt.slice(0, 10) : "—";

  return (
    <>
      <header className="topnav">
        <div className="topnav-inner">
          <div className="brand-group">
            <button type="button" className="brand-btn" onClick={() => onChangeView("leaderboard")}>
              <span className="brand-mark">L</span>
              <span>{t.brand}</span>
            </button>
            <nav className="nav-tabs" aria-label="Primary">
              <button
                type="button"
                className={`nav-tab ${view === "leaderboard" ? "active" : ""}`}
                onClick={() => onChangeView("leaderboard")}
              >
                {t.navLeaderboard}
              </button>
              <button
                type="button"
                className={`nav-tab ${view === "overview" ? "active" : ""}`}
                onClick={() => onChangeView("overview")}
              >
                {t.navOverview}
              </button>
              <button
                type="button"
                className={`nav-tab ${view === "compare" ? "active" : ""}`}
                onClick={() => onChangeView("compare")}
              >
                {t.navCompare}
                {compareCount > 0 ? ` (${compareCount})` : ""}
              </button>
              <button
                type="button"
                className={`nav-tab ${view === "methodology" ? "active" : ""}`}
                onClick={() => onChangeView("methodology")}
              >
                {t.navMethodology}
              </button>
            </nav>
          </div>
          <div className="nav-controls">
            <button type="button" className="ctrl-btn" onClick={onToggleLang}>
              {lang === "zh" ? "EN" : "简体中文"}
            </button>
            <button type="button" className="ctrl-btn" onClick={onToggleTheme}>
              {theme === "light" ? `🌙 ${t.themeDark}` : `☀️ ${t.themeLight}`}
            </button>
          </div>
        </div>
      </header>

      {view === "leaderboard" && registry && (
        <div className="adapter-strip">
          <div className="adapter-strip-inner">
            <div className="adapter-list">
              <span className="adapter-kicker">{t.adapterLabel}</span>
              {registry.adapters.map(adapter => (
                <button
                  key={adapter.id}
                  type="button"
                  className={`adapter-pill ${adapter.id === activeAdapterId ? "active" : ""}`}
                  onClick={() => onSelectAdapter(adapter.id)}
                >
                  <span>{pickText(adapter.name, lang)}</span>
                  <span className="count-badge">{adapter.entryCount}</span>
                </button>
              ))}
              <span className="adapter-slot-future">+ {t.futureAdapterHint}</span>
            </div>
            <div className="strip-meta">
              {t.updatedAt} {updatedDate}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
