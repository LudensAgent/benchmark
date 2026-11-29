import { dict } from "../i18n";
import type { Lang, PageView, Theme } from "../types";

interface TopNavProps {
  lang: Lang;
  theme: Theme;
  view: PageView;
  compareCount: number;
  onChangeView: (view: PageView) => void;
  onToggleLang: () => void;
  onToggleTheme: () => void;
}

export function TopNav({
  lang,
  theme,
  view,
  compareCount,
  onChangeView,
  onToggleLang,
  onToggleTheme,
}: TopNavProps) {
  const t = dict[lang];

  return (
    <header className="topnav">
      <div className="topnav-inner">
        <div className="brand-group">
          <button type="button" className="brand-btn" onClick={() => onChangeView("leaderboard")}>
            <img src="./logo.png" alt="Ludens" className="brand-logo" />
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
  );
}
