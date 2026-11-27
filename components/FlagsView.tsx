import React, { useState, useMemo } from 'react';
import type {
  FlaggedWord,
  PlaylistColor,
  PlaylistProgressSnapshot,
  StudyPlaylist,
  WordPerformanceStat,
} from '../types';
import { getProgressCounts, normalizeAnswer, parseWords } from '../core/game';
import { formatDurationMs } from '../core/analytics';

interface FlagsViewProps {
  flaggedWords: FlaggedWord[];
  flagsSavedProgress: PlaylistProgressSnapshot | null;
  playlists: StudyPlaylist[];
  wordStatsMap: Map<string, WordPerformanceStat>;
  onToggleFlag: (word: string) => void;
  onAddFlags: (words: string[]) => void;
  onClearFlags: (words?: string[]) => void;
  onStartFlagsSession: (options?: { fresh?: boolean }) => void;
  onClearFlagsProgress: () => void;
  onSaveAsPlaylist: (input: {
    name: string;
    color: PlaylistColor;
    words: string[];
  }) => StudyPlaylist;
  onOpenPlaylistsTab: () => void;
}

type SortKey = 'recent' | 'accuracy' | 'slowest' | 'alpha';

export const FlagsView: React.FC<FlagsViewProps> = ({
  flaggedWords,
  flagsSavedProgress,
  playlists,
  wordStatsMap,
  onToggleFlag,
  onAddFlags,
  onClearFlags,
  onStartFlagsSession,
  onClearFlagsProgress,
  onSaveAsPlaylist,
  onOpenPlaylistsTab,
}) => {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('recent');
  const [quickAdd, setQuickAdd] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);
  const [savingPlaylist, setSavingPlaylist] = useState(false);
  const [playlistName, setPlaylistName] = useState('Flagged Review');
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const progress = getProgressCounts(flagsSavedProgress);

  const wordPlaylistsMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const pl of playlists) {
      for (const w of pl.words) {
        const norm = normalizeAnswer(w);
        const list = map.get(norm) || [];
        list.push(pl.name);
        map.set(norm, list);
      }
    }
    return map;
  }, [playlists]);

  const masteredFlagged = useMemo(() => {
    return flaggedWords
      .filter(f => {
        const stat = wordStatsMap.get(f.normalized);
        return stat && stat.attempts >= 2 && stat.accuracy >= 90;
      })
      .map(f => f.word);
  }, [flaggedWords, wordStatsMap]);

  const sortedAndFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? flaggedWords.filter(f => f.word.toLowerCase().includes(q))
      : [...flaggedWords];

    filtered.sort((a, b) => {
      if (sortBy === 'alpha') return a.word.localeCompare(b.word);
      if (sortBy === 'accuracy') {
        const accA = wordStatsMap.get(a.normalized)?.accuracy ?? -1;
        const accB = wordStatsMap.get(b.normalized)?.accuracy ?? -1;
        return accA - accB;
      }
      if (sortBy === 'slowest') {
        const tA = wordStatsMap.get(a.normalized)?.avgResponseTimeMs ?? -1;
        const tB = wordStatsMap.get(b.normalized)?.avgResponseTimeMs ?? -1;
        return tB - tA;
      }
      return b.flaggedAt - a.flaggedAt;
    });
    return filtered;
  }, [flaggedWords, search, sortBy, wordStatsMap]);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const parsed = parseWords(quickAdd);
      if (!parsed.length) {
        setQuickError('Enter one or more words to flag.');
        return;
      }
      onAddFlags(parsed);
      setQuickAdd('');
      setQuickError(null);
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : 'Invalid word.');
    }
  };

  const handleSaveAsPlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!flaggedWords.length || !playlistName.trim()) return;
    const created = onSaveAsPlaylist({
      name: playlistName.trim(),
      color: 'amber',
      words: flaggedWords.map(f => f.word),
    });
    setSavingPlaylist(false);
    setSavedBanner(`Saved "${created.name}" with ${created.words.length} words.`);
  };

  return (
    <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-6 sm:p-8 rounded-[2rem] shadow-[0_20px_50px_rgba(15,23,42,0.12)] dark:shadow-[0_20px_60px_rgba(0,0,0,0.5)] border-2 border-slate-200/80 dark:border-slate-800 border-b-8 border-b-slate-300/90 dark:border-b-slate-950 animate-slide-up">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 shadow-md shadow-amber-500/25">
              <i className="fas fa-flag text-base" />
            </span>
            Flagged Words
          </h2>
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">
            Words marked during sessions or from any word list to review later.
          </p>
        </div>

        {flaggedWords.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {flagsSavedProgress ? (
              <>
                <button
                  type="button"
                  onClick={() => onStartFlagsSession()}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 text-white text-xs font-black uppercase tracking-wider border-b-4 border-green-800 active:translate-y-0.5 transition-all flex items-center gap-1.5"
                >
                  <i className="fas fa-play" /> Resume ({progress.completed}/{progress.total})
                </button>
                <button
                  type="button"
                  onClick={() => onStartFlagsSession({ fresh: true })}
                  className="px-3.5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 text-xs font-extrabold border border-amber-400/40"
                >
                  <i className="fas fa-rotate-right mr-1" /> Fresh
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onStartFlagsSession({ fresh: true })}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-xs font-black uppercase tracking-wider border-b-4 border-orange-700 active:translate-y-0.5 transition-all flex items-center gap-1.5 shadow-md shadow-amber-500/25"
              >
                <i className="fas fa-play" /> Study Flagged ({flaggedWords.length})
              </button>
            )}
          </div>
        )}
      </div>

      {flagsSavedProgress && (
        <div className="mb-5 p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/40 flex items-center justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between text-xs font-extrabold text-emerald-700 dark:text-emerald-300 mb-1">
              <span>Paused Flagged Review</span>
              <span>
                {progress.completed} / {progress.total} ({progress.percent}%)
              </span>
            </div>
            <div className="h-2 rounded-full bg-emerald-500/20 overflow-hidden">
              <div
                style={{ width: `${Math.max(4, progress.percent)}%` }}
                className="h-full bg-emerald-500 rounded-full"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={onClearFlagsProgress}
            className="text-xs font-bold text-slate-400 hover:text-rose-500 px-2 py-1"
          >
            Reset
          </button>
        </div>
      )}

      {savedBanner && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2 animate-pop">
          <span>
            <i className="fas fa-check-circle mr-1.5" />
            {savedBanner}
          </span>
          <button
            type="button"
            onClick={onOpenPlaylistsTab}
            className="underline hover:text-emerald-500"
          >
            View Playlists
          </button>
        </div>
      )}

      {/* Quick add words to Flags */}
      <form onSubmit={handleQuickAdd} className="mb-5">
        <div className="flex gap-2">
          <input
            type="text"
            value={quickAdd}
            onChange={e => {
              setQuickAdd(e.target.value);
              if (quickError) setQuickError(null);
            }}
            placeholder="Flag words directly (e.g. mischievous, colonel, naïve)..."
            className="flex-1 rounded-xl px-3.5 py-2.5 bg-slate-100 dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 focus:border-amber-500 text-sm font-semibold text-slate-900 dark:text-white outline-none transition-colors"
          />
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black uppercase tracking-wider border-b-2 border-orange-700 shrink-0 transition-all"
          >
            <i className="fas fa-flag mr-1" /> Flag
          </button>
        </div>
        {quickError && (
          <p className="mt-1.5 text-xs font-bold text-rose-500 flex items-center gap-1">
            <i className="fas fa-circle-exclamation" /> {quickError}
          </p>
        )}
      </form>

      {flaggedWords.length === 0 ? (
        <div className="py-12 px-4 text-center rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30">
          <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center text-2xl">
            <i className="fas fa-flag" />
          </div>
          <h3 className="text-base font-black text-slate-800 dark:text-white mb-1">
            No flagged words yet
          </h3>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            Click the <strong>Flag</strong> button during any study session or next to any word in
            your playlists, summary, or stats to collect tricky words here.
          </p>
        </div>
      ) : (
        <>
          {/* Actions & Filters Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <div className="relative flex-1">
                <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search flagged words..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white outline-none focus:border-amber-500"
                />
              </div>

              <select
                aria-label="Sort flagged words"
                value={sortBy}
                onChange={e => setSortBy(e.target.value as SortKey)}
                className="rounded-xl px-2.5 py-2 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-extrabold text-slate-700 dark:text-slate-200 outline-none"
              >
                <option value="recent">Recent</option>
                <option value="accuracy">Lowest Acc</option>
                <option value="slowest">Slowest</option>
                <option value="alpha">A–Z</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSavingPlaylist(v => !v)}
                className="px-3 py-2 rounded-xl text-xs font-extrabold bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-600 dark:text-indigo-300 transition-colors"
              >
                <i className="fas fa-layer-group mr-1" /> Save as Playlist
              </button>

              {masteredFlagged.length > 0 && (
                <button
                  type="button"
                  onClick={() => onClearFlags(masteredFlagged)}
                  className="px-3 py-2 rounded-xl text-xs font-extrabold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-300 transition-colors"
                  title="Unflag words with >=90% accuracy across 2+ attempts"
                >
                  <i className="fas fa-broom mr-1" /> Clear Mastered ({masteredFlagged.length})
                </button>
              )}

              {confirmClearAll ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onClearFlags();
                      setConfirmClearAll(false);
                    }}
                    className="px-3 py-2 rounded-xl text-xs font-extrabold bg-rose-500 text-white"
                  >
                    Confirm Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="px-2 py-2 rounded-xl text-xs font-bold bg-slate-200 dark:bg-slate-800 text-slate-500"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="px-3 py-2 rounded-xl text-xs font-extrabold bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 transition-colors"
                >
                  Clear All
                </button>
              )}
            </div>
          </div>

          {savingPlaylist && (
            <form
              onSubmit={handleSaveAsPlaylist}
              className="mb-4 p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-400/40 flex flex-wrap items-center gap-2 animate-pop"
            >
              <input
                type="text"
                maxLength={60}
                value={playlistName}
                onChange={e => setPlaylistName(e.target.value)}
                placeholder="Playlist name..."
                className="flex-1 min-w-[180px] rounded-xl px-3 py-2 bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 text-xs font-bold text-slate-900 dark:text-white outline-none"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold"
              >
                Save Playlist
              </button>
              <button
                type="button"
                onClick={() => setSavingPlaylist(false)}
                className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
            </form>
          )}

          {/* Flagged Words List */}
          <div className="bg-slate-50/80 dark:bg-slate-950/40 rounded-2xl border border-slate-200/80 dark:border-slate-800 max-h-96 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800">
            {sortedAndFiltered.length === 0 ? (
              <div className="p-8 text-center text-xs font-bold text-slate-400">
                No flagged words match “{search}”.
              </div>
            ) : (
              sortedAndFiltered.map(item => {
                const stat = wordStatsMap.get(item.normalized);
                const plNames = wordPlaylistsMap.get(item.normalized) || [];
                return (
                  <div
                    key={item.normalized}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-sm text-slate-800 dark:text-slate-100">
                          {item.word}
                        </span>
                        {stat && (
                          <>
                            <span
                              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md ${
                                stat.accuracy >= 85
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                  : stat.accuracy >= 65
                                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                    : 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                              }`}
                            >
                              {stat.accuracy}% acc
                            </span>
                            {stat.avgResponseTimeMs !== null && (
                              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                                {formatDurationMs(stat.avgResponseTimeMs)}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap mt-1">
                        <span className="text-[10px] font-bold text-slate-400">
                          Flagged {new Date(item.flaggedAt).toLocaleDateString()}
                        </span>
                        {plNames.map(name => (
                          <span
                            key={name}
                            className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
                          >
                            {name}
                          </span>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-label={`Unflag ${item.word}`}
                      onClick={() => onToggleFlag(item.word)}
                      className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-rose-500/15 text-amber-600 dark:text-amber-300 hover:text-rose-500 border border-amber-400/50 hover:border-rose-400/50 text-xs font-extrabold transition-all shrink-0 flex items-center gap-1.5"
                      title="Remove flag"
                    >
                      <i className="fas fa-flag" />
                      <span className="hidden sm:inline">Unflag</span>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
};
