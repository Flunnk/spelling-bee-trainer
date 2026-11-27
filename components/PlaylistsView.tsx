import React, { useState, useMemo } from 'react';
import type { PlaylistColor, StudyPlaylist, WordPerformanceStat } from '../types';
import { getProgressCounts, normalizeAnswer, parseWords } from '../core/game';
import { formatDurationMs } from '../core/analytics';

interface PlaylistsViewProps {
  playlists: StudyPlaylist[];
  flaggedSet: Set<string>;
  wordStatsMap: Map<string, WordPerformanceStat>;
  onCreatePlaylist: (input: {
    name: string;
    description?: string;
    color: PlaylistColor;
    words: string[];
  }) => StudyPlaylist;
  onUpdatePlaylist: (
    id: string,
    patch: { name?: string; description?: string; color?: PlaylistColor; words?: string[] }
  ) => void;
  onDeletePlaylist: (id: string) => void;
  onAddWords: (id: string, words: string[]) => void;
  onRemoveWord: (id: string, word: string) => void;
  onStartPlaylist: (id: string, options?: { fresh?: boolean; flaggedOnly?: boolean }) => void;
  onClearProgress: (id: string) => void;
  onToggleFlag: (word: string) => void;
}

export const PLAYLIST_COLORS: {
  id: PlaylistColor;
  label: string;
  swatch: string;
  accent: string;
  softBg: string;
  badge: string;
}[] = [
  {
    id: 'indigo',
    label: 'Indigo',
    swatch: 'bg-indigo-500',
    accent: 'from-indigo-500 to-violet-600',
    softBg: 'bg-indigo-500/10 border-indigo-400/40 text-indigo-600 dark:text-indigo-300',
    badge: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300',
  },
  {
    id: 'amber',
    label: 'Amber',
    swatch: 'bg-amber-500',
    accent: 'from-amber-400 to-orange-500',
    softBg: 'bg-amber-500/10 border-amber-400/40 text-amber-600 dark:text-amber-300',
    badge: 'bg-amber-500/15 text-amber-600 dark:text-amber-300',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    swatch: 'bg-emerald-500',
    accent: 'from-emerald-500 to-teal-600',
    softBg: 'bg-emerald-500/10 border-emerald-400/40 text-emerald-600 dark:text-emerald-300',
    badge: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
  },
  {
    id: 'rose',
    label: 'Rose',
    swatch: 'bg-rose-500',
    accent: 'from-rose-500 to-pink-600',
    softBg: 'bg-rose-500/10 border-rose-400/40 text-rose-600 dark:text-rose-300',
    badge: 'bg-rose-500/15 text-rose-600 dark:text-rose-300',
  },
  {
    id: 'sky',
    label: 'Sky',
    swatch: 'bg-sky-500',
    accent: 'from-sky-500 to-cyan-600',
    softBg: 'bg-sky-500/10 border-sky-400/40 text-sky-600 dark:text-sky-300',
    badge: 'bg-sky-500/15 text-sky-600 dark:text-sky-300',
  },
  {
    id: 'violet',
    label: 'Violet',
    swatch: 'bg-violet-500',
    accent: 'from-violet-500 to-fuchsia-600',
    softBg: 'bg-violet-500/10 border-violet-400/40 text-violet-600 dark:text-violet-300',
    badge: 'bg-violet-500/15 text-violet-600 dark:text-violet-300',
  },
];

export const getColorMeta = (color: PlaylistColor) =>
  PLAYLIST_COLORS.find(c => c.id === color) || PLAYLIST_COLORS[0];

export const PlaylistsView: React.FC<PlaylistsViewProps> = ({
  playlists,
  flaggedSet,
  wordStatsMap,
  onCreatePlaylist,
  onUpdatePlaylist,
  onDeletePlaylist,
  onAddWords,
  onRemoveWord,
  onStartPlaylist,
  onClearProgress,
  onToggleFlag,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Create form state
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newColor, setNewColor] = useState<PlaylistColor>('indigo');
  const [newWordsRaw, setNewWordsRaw] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Detail view state
  const [wordFilter, setWordFilter] = useState('');
  const [flaggedOnlyFilter, setFlaggedOnlyFilter] = useState(false);
  const [addWordsRaw, setAddWordsRaw] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [isEditingMeta, setIsEditingMeta] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editColor, setEditColor] = useState<PlaylistColor>('indigo');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const selectedPlaylist = useMemo(
    () => playlists.find(pl => pl.id === selectedId) || null,
    [playlists, selectedId]
  );

  const filteredPlaylists = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return playlists;
    return playlists.filter(
      pl =>
        pl.name.toLowerCase().includes(q) ||
        (pl.description || '').toLowerCase().includes(q) ||
        pl.words.some(w => w.toLowerCase().includes(q))
    );
  }, [playlists, search]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setFormError('Please give your playlist a name.');
      return;
    }
    let words: string[];
    try {
      words = parseWords(newWordsRaw);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Invalid words.');
      return;
    }
    if (words.length === 0) {
      setFormError('Please enter at least one valid word.');
      return;
    }
    const created = onCreatePlaylist({
      name: newName.trim(),
      description: newDesc.trim() || undefined,
      color: newColor,
      words,
    });
    setNewName('');
    setNewDesc('');
    setNewColor('indigo');
    setNewWordsRaw('');
    setFormError(null);
    setIsCreating(false);
    setSelectedId(created.id);
  };

  const handleAddWordsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlaylist) return;
    try {
      const parsed = parseWords(addWordsRaw);
      if (!parsed.length) {
        setAddError('Enter at least one word to add.');
        return;
      }
      onAddWords(selectedPlaylist.id, parsed);
      setAddWordsRaw('');
      setAddError(null);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Invalid words.');
    }
  };

  const beginEditMeta = (pl: StudyPlaylist) => {
    setEditName(pl.name);
    setEditDesc(pl.description || '');
    setEditColor(pl.color);
    setIsEditingMeta(true);
  };

  const saveEditMeta = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlaylist || !editName.trim()) return;
    onUpdatePlaylist(selectedPlaylist.id, {
      name: editName.trim(),
      description: editDesc.trim(),
      color: editColor,
    });
    setIsEditingMeta(false);
  };

  // --- Detail View for a Selected Playlist ---
  if (selectedPlaylist) {
    const colorMeta = getColorMeta(selectedPlaylist.color);
    const progress = getProgressCounts(selectedPlaylist.savedProgress);
    const flaggedCount = selectedPlaylist.words.filter(w =>
      flaggedSet.has(normalizeAnswer(w))
    ).length;

    const visibleWords = selectedPlaylist.words.filter(w => {
      if (flaggedOnlyFilter && !flaggedSet.has(normalizeAnswer(w))) return false;
      if (wordFilter.trim() && !w.toLowerCase().includes(wordFilter.trim().toLowerCase())) {
        return false;
      }
      return true;
    });

    return (
      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-6 sm:p-8 rounded-[2rem] shadow-[0_20px_50px_rgba(15,23,42,0.12)] dark:shadow-[0_20px_60px_rgba(0,0,0,0.5)] border-2 border-slate-200/80 dark:border-slate-800 border-b-8 border-b-slate-300/90 dark:border-b-slate-950 animate-slide-up">
        <div className="flex items-center justify-between gap-2 mb-5">
          <button
            type="button"
            onClick={() => {
              setSelectedId(null);
              setIsEditingMeta(false);
              setWordFilter('');
              setFlaggedOnlyFilter(false);
              setConfirmDeleteId(null);
            }}
            className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
          >
            <i className="fas fa-arrow-left" /> All Playlists
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => beginEditMeta(selectedPlaylist)}
              className="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors"
            >
              <i className="fas fa-pen mr-1" /> Edit
            </button>
            {confirmDeleteId === selectedPlaylist.id ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onDeletePlaylist(selectedPlaylist.id);
                    setSelectedId(null);
                    setConfirmDeleteId(null);
                  }}
                  className="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-rose-500 text-white hover:bg-rose-600 transition-colors"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                aria-label="Delete playlist"
                onClick={() => setConfirmDeleteId(selectedPlaylist.id)}
                className="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 transition-colors"
              >
                <i className="fas fa-trash" />
              </button>
            )}
          </div>
        </div>

        {isEditingMeta ? (
          <form
            onSubmit={saveEditMeta}
            className="mb-6 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border-2 border-indigo-300/60 dark:border-indigo-700/60 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="edit-pl-name"
                  className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1"
                >
                  Playlist Name
                </label>
                <input
                  id="edit-pl-name"
                  type="text"
                  maxLength={60}
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  className="w-full rounded-xl px-3 py-2 bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-pl-desc"
                  className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1"
                >
                  Description (Optional)
                </label>
                <input
                  id="edit-pl-desc"
                  type="text"
                  maxLength={120}
                  value={editDesc}
                  onChange={e => setEditDesc(e.target.value)}
                  className="w-full rounded-xl px-3 py-2 bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                />
              </div>
            </div>
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2">
                {PLAYLIST_COLORS.map(c => (
                  <button
                    key={c.id}
                    type="button"
                    aria-label={`Color ${c.label}`}
                    onClick={() => setEditColor(c.id)}
                    className={`w-6 h-6 rounded-full ${c.swatch} transition-transform ${
                      editColor === c.id
                        ? 'scale-125 ring-2 ring-offset-2 ring-indigo-500 dark:ring-offset-slate-900'
                        : 'opacity-70 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditingMeta(false)}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl text-xs font-extrabold bg-indigo-600 text-white hover:bg-indigo-500"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </form>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
            <div className="flex items-start gap-3.5">
              <div
                className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${colorMeta.accent} text-white flex items-center justify-center shadow-md shrink-0`}
              >
                <i className="fas fa-layer-group text-lg" />
              </div>
              <div>
                <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  {selectedPlaylist.name}
                </h2>
                {selectedPlaylist.description && (
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                    {selectedPlaylist.description}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  <span className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${colorMeta.badge}`}>
                    {selectedPlaylist.words.length}{' '}
                    {selectedPlaylist.words.length === 1 ? 'word' : 'words'}
                  </span>
                  {flaggedCount > 0 && (
                    <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300">
                      <i className="fas fa-flag mr-1 text-[10px]" />
                      {flaggedCount} flagged
                    </span>
                  )}
                  {selectedPlaylist.lastStudiedAt && (
                    <span className="text-[11px] font-bold text-slate-400">
                      Last studied {new Date(selectedPlaylist.lastStudiedAt).toLocaleDateString()}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {selectedPlaylist.savedProgress ? (
                <>
                  <button
                    type="button"
                    onClick={() => onStartPlaylist(selectedPlaylist.id)}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 text-white text-xs font-black uppercase tracking-wider border-b-4 border-green-800 active:translate-y-0.5 transition-all flex items-center gap-1.5"
                  >
                    <i className="fas fa-play" /> Resume ({progress.completed}/{progress.total})
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartPlaylist(selectedPlaylist.id, { fresh: true })}
                    className="px-3.5 py-2.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-600 dark:text-indigo-300 text-xs font-extrabold border border-indigo-400/40 transition-colors"
                  >
                    <i className="fas fa-rotate-right mr-1" /> Start Fresh
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={selectedPlaylist.words.length === 0}
                  onClick={() => onStartPlaylist(selectedPlaylist.id, { fresh: true })}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-40 text-white text-xs font-black uppercase tracking-wider border-b-4 border-indigo-900 active:translate-y-0.5 transition-all flex items-center gap-1.5"
                >
                  <i className="fas fa-play" /> Study Playlist
                </button>
              )}
              {flaggedCount > 0 && (
                <button
                  type="button"
                  onClick={() => onStartPlaylist(selectedPlaylist.id, { flaggedOnly: true })}
                  className="px-3.5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 text-xs font-extrabold border border-amber-400/40 transition-colors"
                >
                  <i className="fas fa-flag mr-1" /> Flagged ({flaggedCount})
                </button>
              )}
            </div>
          </div>
        )}

        {selectedPlaylist.savedProgress && (
          <div className="mb-5 p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/40 flex items-center justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between text-xs font-extrabold text-emerald-700 dark:text-emerald-300 mb-1.5">
                <span>
                  <i className="fas fa-bookmark mr-1.5" />
                  Saved session in progress
                </span>
                <span>
                  {progress.completed} / {progress.total} ({progress.percent}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-emerald-500/20 overflow-hidden">
                <div
                  style={{ width: `${Math.max(4, progress.percent)}%` }}
                  className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => onClearProgress(selectedPlaylist.id)}
              title="Discard saved progress"
              className="text-xs font-bold text-slate-400 hover:text-rose-500 transition-colors shrink-0 px-2 py-1"
            >
              Reset
            </button>
          </div>
        )}

        {/* Add words inline */}
        <form onSubmit={handleAddWordsSubmit} className="mb-5">
          <div className="flex gap-2">
            <input
              type="text"
              value={addWordsRaw}
              onChange={e => {
                setAddWordsRaw(e.target.value);
                if (addError) setAddError(null);
              }}
              placeholder="Add words (comma-separated, e.g. rhythm, silhouette, bureaucracy)..."
              className="flex-1 rounded-xl px-3.5 py-2.5 bg-slate-100 dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 focus:border-indigo-500 text-sm font-semibold text-slate-900 dark:text-white outline-none transition-colors"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold uppercase tracking-wider border-b-2 border-indigo-800 shrink-0 transition-all"
            >
              <i className="fas fa-plus mr-1" /> Add
            </button>
          </div>
          {addError && (
            <p className="mt-1.5 text-xs font-bold text-rose-500 flex items-center gap-1">
              <i className="fas fa-circle-exclamation" /> {addError}
            </p>
          )}
        </form>

        {/* Word list filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="relative flex-1 min-w-[180px]">
            <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400" />
            <input
              type="text"
              value={wordFilter}
              onChange={e => setWordFilter(e.target.value)}
              placeholder="Filter words in this playlist..."
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white outline-none focus:border-indigo-500"
            />
          </div>
          <button
            type="button"
            aria-pressed={flaggedOnlyFilter}
            onClick={() => setFlaggedOnlyFilter(v => !v)}
            className={`px-3 py-2 rounded-xl text-xs font-extrabold border transition-all flex items-center gap-1.5 ${
              flaggedOnlyFilter
                ? 'bg-amber-500/20 border-amber-400 text-amber-600 dark:text-amber-300'
                : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-amber-500'
            }`}
          >
            <i className="fas fa-flag" /> Flagged only
          </button>
        </div>

        {/* Word List */}
        <div className="bg-slate-50/80 dark:bg-slate-950/40 rounded-2xl border border-slate-200/80 dark:border-slate-800 max-h-80 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800">
          {visibleWords.length === 0 ? (
            <div className="p-8 text-center text-xs font-bold text-slate-400">
              {selectedPlaylist.words.length === 0
                ? 'This playlist has no words yet. Add some above!'
                : 'No words match the current filter.'}
            </div>
          ) : (
            visibleWords.map(word => {
              const norm = normalizeAnswer(word);
              const isFlagged = flaggedSet.has(norm);
              const stat = wordStatsMap.get(norm);
              return (
                <div
                  key={norm}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-white/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
                    <span className="font-extrabold text-sm text-slate-800 dark:text-slate-100 break-all">
                      {word}
                    </span>
                    {stat && (
                      <div className="flex items-center gap-1.5 text-[10px] font-extrabold">
                        <span
                          className={`px-2 py-0.5 rounded-md ${
                            stat.accuracy >= 85
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                              : stat.accuracy >= 65
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                : 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                          }`}
                        >
                          {stat.accuracy}%
                        </span>
                        {stat.avgResponseTimeMs !== null && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                            {formatDurationMs(stat.avgResponseTimeMs)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      aria-label={isFlagged ? `Unflag ${word}` : `Flag ${word}`}
                      aria-pressed={isFlagged}
                      onClick={() => onToggleFlag(word)}
                      className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs transition-all ${
                        isFlagged
                          ? 'bg-amber-500/20 text-amber-500 border border-amber-400/60 scale-105'
                          : 'bg-slate-200/70 dark:bg-slate-800 text-slate-400 hover:text-amber-500 hover:bg-amber-500/10'
                      }`}
                      title={isFlagged ? 'Remove Flag' : 'Flag for later study'}
                    >
                      <i className="fas fa-flag" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${word}`}
                      onClick={() => onRemoveWord(selectedPlaylist.id, word)}
                      className="w-8 h-8 rounded-xl flex items-center justify-center text-xs bg-slate-200/70 dark:bg-slate-800 text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                      title="Remove from playlist"
                    >
                      <i className="fas fa-xmark" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // --- Playlist Library Grid View ---
  return (
    <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-6 sm:p-8 rounded-[2rem] shadow-[0_20px_50px_rgba(15,23,42,0.12)] dark:shadow-[0_20px_60px_rgba(0,0,0,0.5)] border-2 border-slate-200/80 dark:border-slate-800 border-b-8 border-b-slate-300/90 dark:border-b-slate-950 animate-slide-up">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-500/25">
              <i className="fas fa-layer-group text-base" />
            </span>
            Study Playlists
          </h2>
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">
            Organize word sets separately and resume each playlist anytime.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setIsCreating(v => !v);
            setFormError(null);
          }}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-black uppercase tracking-wider border-b-4 border-indigo-900 active:translate-y-0.5 transition-all flex items-center gap-2 shadow-md shadow-indigo-500/25"
        >
          <i className={`fas ${isCreating ? 'fa-xmark' : 'fa-plus'}`} />
          {isCreating ? 'Cancel' : 'New Playlist'}
        </button>
      </div>

      {isCreating && (
        <form
          onSubmit={handleCreateSubmit}
          className="mb-6 p-5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/70 border-2 border-indigo-300/60 dark:border-indigo-700/60 space-y-3.5 animate-pop"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="new-playlist-name"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1"
              >
                Playlist Name
              </label>
              <input
                id="new-playlist-name"
                type="text"
                maxLength={60}
                value={newName}
                onChange={e => {
                  setNewName(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="e.g. SAT Vocabulary, French Accents..."
                className="w-full rounded-xl px-3.5 py-2.5 bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 focus:border-indigo-500 text-sm font-bold text-slate-900 dark:text-white outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="new-playlist-desc"
                className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1"
              >
                Description (Optional)
              </label>
              <input
                id="new-playlist-desc"
                type="text"
                maxLength={120}
                value={newDesc}
                onChange={e => setNewDesc(e.target.value)}
                placeholder="Short note about this set"
                className="w-full rounded-xl px-3.5 py-2.5 bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 focus:border-indigo-500 text-sm font-semibold text-slate-900 dark:text-white outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="new-playlist-words"
              className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1"
            >
              Words (separated by commas or new lines)
            </label>
            <textarea
              id="new-playlist-words"
              value={newWordsRaw}
              onChange={e => {
                setNewWordsRaw(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="accommodate, chrysanthemum, château, liaison..."
              className="w-full h-24 rounded-xl p-3 bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 focus:border-indigo-500 text-sm font-semibold text-slate-900 dark:text-white outline-none resize-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mr-1">
                Color
              </span>
              {PLAYLIST_COLORS.map(c => (
                <button
                  key={c.id}
                  type="button"
                  aria-label={`Select color ${c.label}`}
                  onClick={() => setNewColor(c.id)}
                  className={`w-6 h-6 rounded-full ${c.swatch} transition-transform ${
                    newColor === c.id
                      ? 'scale-125 ring-2 ring-offset-2 ring-indigo-500 dark:ring-offset-slate-900'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                />
              ))}
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white text-xs font-black uppercase tracking-wider border-b-4 border-teal-800 active:translate-y-0.5 transition-all"
            >
              <i className="fas fa-check mr-1.5" /> Create Playlist
            </button>
          </div>

          {formError && (
            <p className="text-xs font-bold text-rose-500 flex items-center gap-1.5">
              <i className="fas fa-exclamation-circle" /> {formError}
            </p>
          )}
        </form>
      )}

      {playlists.length > 0 && (
        <div className="relative mb-5">
          <i className="fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search playlists or words..."
            className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-slate-100/90 dark:bg-slate-800/90 border-2 border-slate-200 dark:border-slate-700 focus:border-indigo-500 text-sm font-bold text-slate-900 dark:text-white outline-none transition-colors"
          />
        </div>
      )}

      {playlists.length === 0 ? (
        <div className="py-12 px-4 text-center rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30">
          <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center text-2xl">
            <i className="fas fa-folder-plus" />
          </div>
          <h3 className="text-base font-black text-slate-800 dark:text-white mb-1">
            No study playlists yet
          </h3>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 max-w-sm mx-auto mb-4">
            Create separate word lists for exams, languages, or tricky spelling patterns. Each
            playlist remembers your progress independently.
          </p>
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold uppercase tracking-wider border-b-4 border-indigo-900"
          >
            <i className="fas fa-plus mr-1.5" /> Create Your First Playlist
          </button>
        </div>
      ) : filteredPlaylists.length === 0 ? (
        <div className="py-10 text-center text-sm font-bold text-slate-400">
          No playlists match “{search}”.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {filteredPlaylists.map(pl => {
            const colorMeta = getColorMeta(pl.color);
            const progress = getProgressCounts(pl.savedProgress);
            const flaggedInPl = pl.words.filter(w =>
              flaggedSet.has(normalizeAnswer(w))
            ).length;

            return (
              <div
                key={pl.id}
                className="group flex flex-col justify-between p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 border-2 border-slate-200/90 dark:border-slate-700/80 hover:border-indigo-400/70 dark:hover:border-indigo-500/60 transition-all shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <button
                      type="button"
                      onClick={() => setSelectedId(pl.id)}
                      className="flex items-center gap-2.5 text-left min-w-0"
                    >
                      <span
                        className={`w-9 h-9 rounded-xl bg-gradient-to-br ${colorMeta.accent} text-white flex items-center justify-center shrink-0 shadow-sm`}
                      >
                        <i className="fas fa-book-open text-xs" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-black text-base text-slate-900 dark:text-white truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-300 transition-colors">
                          {pl.name}
                        </h3>
                        <p className="text-[11px] font-bold text-slate-400">
                          {pl.words.length} {pl.words.length === 1 ? 'word' : 'words'}
                          {flaggedInPl > 0 ? ` • ${flaggedInPl} flagged` : ''}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedId(pl.id)}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-extrabold text-slate-600 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-500 transition-colors shrink-0"
                    >
                      Words
                    </button>
                  </div>

                  {pl.description && (
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 line-clamp-2 mb-2.5">
                      {pl.description}
                    </p>
                  )}

                  {/* Word preview chips */}
                  <div className="flex flex-wrap gap-1 mb-3">
                    {pl.words.slice(0, 5).map(w => {
                      const isFlagged = flaggedSet.has(normalizeAnswer(w));
                      return (
                        <span
                          key={w}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                            isFlagged
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-400/30'
                              : 'bg-slate-200/70 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {isFlagged && <i className="fas fa-flag mr-1 text-[8px]" />}
                          {w}
                        </span>
                      );
                    })}
                    {pl.words.length > 5 && (
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-slate-200/50 dark:bg-slate-900/50 text-slate-400">
                        +{pl.words.length - 5} more
                      </span>
                    )}
                  </div>

                  {pl.savedProgress && (
                    <div className="mb-3">
                      <div className="flex items-center justify-between text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400 mb-1">
                        <span>In Progress</span>
                        <span>
                          {progress.completed}/{progress.total} ({progress.percent}%)
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div
                          style={{ width: `${Math.max(5, progress.percent)}%` }}
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                  {pl.savedProgress ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onStartPlaylist(pl.id)}
                        className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 text-white text-xs font-black uppercase tracking-wider border-b-2 border-green-800 transition-all flex items-center justify-center gap-1.5"
                      >
                        <i className="fas fa-play text-[10px]" /> Resume
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartPlaylist(pl.id, { fresh: true })}
                        title="Start fresh from the beginning"
                        className="py-2 px-3 rounded-xl bg-slate-200/80 dark:bg-slate-700 hover:bg-indigo-500/15 text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-300 text-xs font-extrabold transition-colors"
                      >
                        <i className="fas fa-rotate-right" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={pl.words.length === 0}
                      onClick={() => onStartPlaylist(pl.id, { fresh: true })}
                      className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-40 text-white text-xs font-black uppercase tracking-wider border-b-2 border-indigo-900 transition-all flex items-center justify-center gap-1.5"
                    >
                      <i className="fas fa-play text-[10px]" /> Study
                    </button>
                  )}
                  {flaggedInPl > 0 && (
                    <button
                      type="button"
                      onClick={() => onStartPlaylist(pl.id, { flaggedOnly: true })}
                      title={`Study ${flaggedInPl} flagged words in ${pl.name}`}
                      className="py-2 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 text-xs font-extrabold border border-amber-400/40 transition-colors"
                    >
                      <i className="fas fa-flag mr-1" />
                      {flaggedInPl}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
