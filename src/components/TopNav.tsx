import { useEffect, useRef, useState } from "react";
import { dict, pickText } from "../i18n";
import type { Lang, PageView, RegistryAdapterItem, Theme } from "../types";

interface TopNavProps {
  lang: Lang;
  theme: Theme;
  view: PageView;
  adapters: RegistryAdapterItem[];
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
  adapters,
  activeAdapterId,
  compareCount,
  onChangeView,
  onSelectAdapter,
  onToggleLang,
  onToggleTheme,
}: TopNavProps) {
  const t = dict[lang];
  const [menuOpen, setMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (dropdownRef.current && event.target instanceof Node && !dropdownRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const activeAdapter = adapters.find(item => item.id === activeAdapterId) ?? adapters[0];
  const leaderboardLabel = activeAdapter ? pickText(activeAdapter.name, lang) : t.navLeaderboard;

  return (
    <header className="topnav">
      <div className="topnav-inner">
        <div className="brand-group">
          <button
            type="button"
            className="brand-btn"
            onClick={() => {
              setMenuOpen(false);
              onChangeView("leaderboard");
            }}
          >
            <img src="./logo.png" alt="Ludens" className="brand-logo" />
            <span>{t.brand}</span>
          </button>
          <nav className="nav-tabs" aria-label="Primary">
            <div className="nav-dropdown" ref={dropdownRef}>
              <button
                type="button"
                className={`nav-tab nav-dropdown-trigger ${view === "leaderboard" ? "active" : ""}`}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen(prev => !prev)}
              >
                <span>{leaderboardLabel}</span>
                <svg
                  className={`nav-dropdown-chevron ${menuOpen ? "open" : ""}`}
                  viewBox="0 0 12 12"
                  width={12}
                  height={12}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M2.5 4.5 6 8l3.5-3.5" />
                </svg>
              </button>
              {menuOpen && (
                <div className="nav-dropdown-menu" role="menu" aria-label={t.adapterLabel}>
                  {adapters.map(item => {
                    const selected = item.id === activeAdapterId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        className={`nav-dropdown-item ${selected ? "selected" : ""}`}
                        onClick={() => {
                          onSelectAdapter(item.id);
                          setMenuOpen(false);
                        }}
                      >
                        <span className="nav-dropdown-item-name">{pickText(item.name, lang)}</span>
                        <span className="nav-dropdown-item-meta">
                          {item.entryCount} {lang === "zh" ? "模型" : "models"}
                          {selected ? " ✓" : ""}
                        </span>
                      </button>
                    );
                  })}
                  <div className="nav-dropdown-hint">{t.futureAdapterHint}</div>
                </div>
              )}
            </div>
            <button
              type="button"
              className={`nav-tab ${view === "overview" ? "active" : ""}`}
              onClick={() => {
                setMenuOpen(false);
                onChangeView("overview");
              }}
            >
              {t.navOverview}
            </button>
            <button
              type="button"
              className={`nav-tab ${view === "compare" ? "active" : ""}`}
              onClick={() => {
                setMenuOpen(false);
                onChangeView("compare");
              }}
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
