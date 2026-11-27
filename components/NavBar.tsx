import React from 'react';
import type { AppTab } from '../types';

interface NavBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  playlistCount: number;
  pausedPlaylistCount: number;
  flaggedCount: number;
  sessionCount: number;
}

const TABS: { id: AppTab; label: string; icon: string }[] = [
  { id: 'practice', label: 'Practice', icon: 'fa-bolt' },
  { id: 'playlists', label: 'Playlists', icon: 'fa-layer-group' },
  { id: 'flags', label: 'Flags', icon: 'fa-flag' },
  { id: 'stats', label: 'Stats', icon: 'fa-chart-line' },
];

export const NavBar: React.FC<NavBarProps> = ({
  activeTab,
  onSelectTab,
  playlistCount,
  pausedPlaylistCount,
  flaggedCount,
  sessionCount,
}) => {
  return (
    <nav
      aria-label="Primary navigation"
      className="mb-5 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl p-1.5 rounded-2xl border-2 border-slate-200/80 dark:border-slate-800 border-b-4 border-b-slate-300/80 dark:border-b-slate-950 shadow-lg shadow-slate-900/5 dark:shadow-black/30"
    >
      <div className="grid grid-cols-4 gap-1.5" role="tablist">
        {TABS.map(tab => {
          const isActive = activeTab === tab.id;
          let badge: string | number | null = null;
          let badgeTone =
            'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300';

          if (tab.id === 'playlists' && playlistCount > 0) {
            badge = playlistCount;
            if (pausedPlaylistCount > 0) {
              badgeTone = isActive
                ? 'bg-white/25 text-white'
                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30';
            } else if (isActive) {
              badgeTone = 'bg-white/25 text-white';
            }
          } else if (tab.id === 'flags' && flaggedCount > 0) {
            badge = flaggedCount;
            badgeTone = isActive
              ? 'bg-white/25 text-white'
              : 'bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/30';
          } else if (tab.id === 'stats' && sessionCount > 0) {
            badge = sessionCount;
            if (isActive) badgeTone = 'bg-white/25 text-white';
          }

          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectTab(tab.id)}
              className={`relative flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all duration-200 active:scale-[0.98] ${
                isActive
                  ? 'bg-gradient-to-r from-indigo-600 via-violet-600 to-indigo-600 text-white shadow-md shadow-indigo-500/30 border-b-2 border-indigo-900'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <i
                aria-hidden="true"
                className={`fas ${tab.icon} text-xs sm:text-sm ${
                  isActive
                    ? tab.id === 'flags'
                      ? 'text-amber-300'
                      : 'text-white'
                    : tab.id === 'flags' && flaggedCount > 0
                      ? 'text-amber-500'
                      : 'text-indigo-500 dark:text-indigo-400'
                }`}
              />
              <span className="truncate">{tab.label}</span>
              {badge !== null && (
                <span
                  className={`hidden sm:inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1.5 rounded-full text-[10px] font-black leading-none ${badgeTone}`}
                >
                  {badge}
                </span>
              )}
              {badge !== null && (
                <span
                  className={`sm:hidden inline-flex items-center justify-center min-w-[1rem] h-4 px-1 rounded-full text-[9px] font-black leading-none ${badgeTone}`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
