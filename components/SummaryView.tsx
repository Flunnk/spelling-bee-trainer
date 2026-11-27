import React, { useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import { calculateAccuracy, mistakesFrom, normalizeAnswer } from '../core/game';
import {
  calculateAverageResponseTime,
  countFeedbackStatuses,
  formatDurationMs,
  getSourceLabel,
} from '../core/analytics';
import { MiniOutcomeBar } from './Charts';
import { SessionSource, WordHistory } from '../types';

interface SummaryViewProps {
  history: WordHistory[];
  maxStreak: number;
  allWords: string[];
  lastMistakes: string[];
  onRestartSession: (words: string[]) => void;
  onGoHome: () => void;
  source?: SessionSource;
  flaggedSet?: Set<string>;
  onToggleFlag?: (word: string) => void;
  onSaveAsPlaylist?: (name: string, words: string[]) => void;
  onStudyFlagged?: (words: string[]) => void;
}

export const SummaryView: React.FC<SummaryViewProps> = ({
  history,
  maxStreak,
  allWords,
  onRestartSession,
  onGoHome,
  source,
  flaggedSet,
  onToggleFlag,
  onSaveAsPlaylist,
  onStudyFlagged,
}) => {
  const [savingPlaylist, setSavingPlaylist] = useState(false);
  const [playlistName, setPlaylistName] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const lastMistakes = mistakesFrom(history);
  const accuracy = calculateAccuracy(history);
  const avgResponseTimeMs = useMemo(() => calculateAverageResponseTime(history), [history]);
  const counts = useMemo(() => countFeedbackStatuses(history), [history]);

  const slowestAttempt = useMemo(() => {
    let slowest: WordHistory | null = null;
    for (const h of history) {
      if (typeof h.responseTimeMs !== 'number') continue;
      if (!slowest || h.responseTimeMs > (slowest.responseTimeMs ?? 0)) {
        slowest = h;
      }
    }
    return slowest;
  }, [history]);

  const flaggedInSession = useMemo(() => {
    if (!flaggedSet) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const w of allWords) {
      const norm = normalizeAnswer(w);
      if (flaggedSet.has(norm) && !seen.has(norm)) {
        seen.add(norm);
        result.push(w);
      }
    }
    return result;
  }, [allWords, flaggedSet]);

  let accuracyColor = 'text-slate-400 dark:text-slate-500';
  let rankBadge = {
    label: 'No Words Played',
    icon: '🐝',
    tone: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  };
  if (history.length > 0) {
    if (accuracy < 60) {
      accuracyColor = 'text-red-500 dark:text-red-400';
      rankBadge = {
        label: 'Keep Buzzing',
        icon: '🌱',
        tone: 'bg-red-500/10 text-red-600 dark:text-red-300 border-red-500/20',
      };
    } else if (accuracy < 80) {
      accuracyColor = 'text-orange-500 dark:text-orange-400';
      rankBadge = {
        label: 'Rising Bee',
        icon: '🌼',
        tone: 'bg-orange-500/10 text-orange-600 dark:text-orange-300 border-orange-500/20',
      };
    } else if (accuracy < 90) {
      accuracyColor = 'text-yellow-500 dark:text-yellow-400';
      rankBadge = {
        label: 'Busy Bee',
        icon: '🐝',
        tone: 'bg-amber-500/10 text-amber-600 dark:text-amber-300 border-amber-500/20',
      };
    } else if (accuracy < 100) {
      accuracyColor = 'text-green-500 dark:text-green-400';
      rankBadge = {
        label: 'Honey Master',
        icon: '🍯',
        tone: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border-emerald-500/20',
      };
    } else {
      accuracyColor = 'text-emerald-500 dark:text-emerald-400';
      rankBadge = {
        label: 'Queen Bee Perfect!',
        icon: '👑',
        tone: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30 shadow-sm shadow-amber-500/10',
      };
    }
  }

  useEffect(() => {
    if (accuracy > 80) {
      void confetti({
        disableForReducedMotion: true,
        particleCount: 150,
        spread: 70,
        origin: { y: 0.6 },
      });
    }
    return () => {
      confetti.reset();
    };
  }, [accuracy]);

  const handleSavePlaylistSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveAsPlaylist || !playlistName.trim() || !allWords.length) return;
    onSaveAsPlaylist(playlistName.trim(), allWords);
    setSavedNotice(`Saved "${playlistName.trim()}" to Playlists.`);
    setPlaylistName('');
    setSavingPlaylist(false);
  };

  return (
    <div className="bg-white/90 dark:bg-slate-800/90 backdrop-blur-xl p-6 sm:p-8 rounded-[2rem] shadow-2xl shadow-slate-900/10 dark:shadow-black/40 border border-slate-200/80 dark:border-slate-700/80 text-center animate-slide-up transition-colors duration-300">
      <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-500 text-slate-950 shadow-lg shadow-amber-500/25 mb-3 animate-float">
        <i className="fas fa-trophy text-2xl"></i>
      </div>

      <h2 className="text-3xl font-black text-slate-800 dark:text-white tracking-tight mb-1.5">
        Session Complete! 🏆
      </h2>

      {source && (
        <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-500 dark:text-indigo-400 mb-2">
          {getSourceLabel(source, allWords.length)}
        </p>
      )}

      <div className="mb-5">
        <span
          className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider border animate-pop ${rankBadge.tone}`}
        >
          <span>{rankBadge.icon}</span>
          <span>{rankBadge.label}</span>
        </span>
      </div>

      <div className="grid grid-cols-3 gap-3 mb-5">
        <div className="bg-slate-50/90 dark:bg-slate-900/60 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 border-b-4 shadow-sm">
          <div className={`text-2xl sm:text-3xl font-black tracking-tight ${accuracyColor}`}>
            {accuracy}%
          </div>
          <div className="text-[10px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-widest mt-1">
            Accuracy
          </div>
        </div>
        <div className="bg-slate-50/90 dark:bg-slate-900/60 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 border-b-4 shadow-sm">
          <div className="text-2xl sm:text-3xl font-black tracking-tight text-amber-500 dark:text-amber-400">
            <i className="fas fa-fire-alt text-lg mr-1"></i>
            {maxStreak}
          </div>
          <div className="text-[10px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-widest mt-1">
            Best Streak
          </div>
        </div>
        <div className="bg-slate-50/90 dark:bg-slate-900/60 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-700/60 border-b-4 shadow-sm">
          <div className="text-2xl sm:text-3xl font-black tracking-tight text-sky-500 dark:text-sky-400">
            {formatDurationMs(avgResponseTimeMs)}
          </div>
          <div className="text-[10px] font-extrabold text-slate-400 dark:text-slate-500 uppercase tracking-widest mt-1">
            Avg Time
          </div>
        </div>
      </div>

      {history.length > 0 && (
        <div className="mb-5 p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-900/40 border border-slate-200/70 dark:border-slate-700/60 space-y-2.5">
          <MiniOutcomeBar counts={counts} />
          {slowestAttempt && slowestAttempt.responseTimeMs !== undefined && (
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              Slowest word:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {slowestAttempt.word}
              </strong>{' '}
              ({formatDurationMs(slowestAttempt.responseTimeMs)})
            </p>
          )}
        </div>
      )}

      <p className="mb-4 text-xs font-medium text-slate-500 dark:text-slate-400">
        Assisted answers count for half credit and return for practice; streaks require no hint.
      </p>

      <div className="bg-slate-50/80 dark:bg-slate-900/40 rounded-2xl overflow-hidden mb-6 border border-slate-200/80 dark:border-slate-700/60">
        <div
          aria-hidden="true"
          className="flex items-center justify-between bg-slate-200/90 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-3.5 py-3 text-xs font-extrabold uppercase tracking-wider border-b border-slate-300/80 dark:border-slate-700"
        >
          <span>Word</span>
          <span className="flex items-center gap-5">
            <span>Time</span>
            <span>Result</span>
            {onToggleFlag && <span>Flag</span>}
          </span>
        </div>
        <div className="max-h-56 overflow-y-auto overflow-x-hidden custom-scrollbar">
          <table className="w-full text-left text-sm border-collapse">
            <thead className="sr-only">
              <tr>
                <th>Word</th>
                <th>Time</th>
                <th>Result</th>
                {onToggleFlag && <th>Flag</th>}
              </tr>
            </thead>
            <tbody>
              {history.length === 0 ? (
                <tr>
                  <td
                    colSpan={onToggleFlag ? 4 : 3}
                    className="p-6 text-center text-slate-400 italic"
                  >
                    No words attempted in this session.
                  </td>
                </tr>
              ) : (
                history.map((h, i) => {
                  const isFlagged = flaggedSet?.has(normalizeAnswer(h.word)) ?? false;
                  return (
                    <tr
                      key={i}
                      style={{ animationDelay: `${Math.min(i * 35, 350)}ms` }}
                      className="border-b border-slate-200/70 dark:border-slate-700/40 last:border-0 hover:bg-white/60 dark:hover:bg-slate-800/40 transition-colors animate-pop"
                    >
                      <td className="p-3 font-bold text-slate-700 dark:text-slate-200">
                        {h.word}
                      </td>
                      <td className="p-3 text-right text-xs font-bold text-slate-400 whitespace-nowrap">
                        {formatDurationMs(h.responseTimeMs)}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        {h.status === 'assisted' ? (
                          <span className="inline-flex items-center gap-1 bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/30 px-2.5 py-1 rounded-lg text-xs font-extrabold">
                            ASSISTED
                          </span>
                        ) : h.status === 'timeout' ? (
                          <span className="inline-flex items-center gap-1 bg-violet-500/20 text-violet-600 dark:text-violet-300 border border-violet-500/30 px-2.5 py-1 rounded-lg text-xs font-extrabold">
                            TIMEOUT
                          </span>
                        ) : h.correct ? (
                          <span className="inline-flex items-center gap-1 bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30 px-2.5 py-1 rounded-lg text-xs font-extrabold">
                            OK
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 bg-red-500/20 text-red-600 dark:text-red-300 border border-red-500/30 px-2.5 py-1 rounded-lg text-xs font-extrabold">
                            MISS
                          </span>
                        )}
                      </td>
                      {onToggleFlag && (
                        <td className="p-3 text-right w-10">
                          <button
                            type="button"
                            aria-label={isFlagged ? `Unflag ${h.word}` : `Flag ${h.word}`}
                            aria-pressed={isFlagged}
                            onClick={() => onToggleFlag(h.word)}
                            className={`w-7 h-7 rounded-lg inline-flex items-center justify-center text-xs transition-all ${
                              isFlagged
                                ? 'bg-amber-500/20 text-amber-500 border border-amber-400/50'
                                : 'bg-slate-200/70 dark:bg-slate-800 text-slate-400 hover:text-amber-500'
                            }`}
                          >
                            <i className="fas fa-flag" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {savedNotice && (
        <div className="mb-4 p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 animate-pop">
          <i className="fas fa-check-circle mr-1.5" />
          {savedNotice}
        </div>
      )}

      {savingPlaylist && onSaveAsPlaylist && (
        <form
          onSubmit={handleSavePlaylistSubmit}
          className="mb-4 p-3 rounded-2xl bg-indigo-500/10 border border-indigo-400/40 flex flex-wrap gap-2 animate-pop"
        >
          <input
            type="text"
            autoFocus
            maxLength={60}
            value={playlistName}
            onChange={e => setPlaylistName(e.target.value)}
            placeholder="Name this playlist..."
            className="flex-1 min-w-[160px] rounded-xl px-3 py-2 bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 text-xs font-bold text-slate-900 dark:text-white outline-none"
          />
          <button
            type="submit"
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold"
          >
            Save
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

      <div className="flex flex-col gap-3">
        <div className="flex gap-3">
          <button
            onClick={() => onRestartSession(allWords)}
            className="flex-1 py-3.5 bg-gradient-to-b from-indigo-500 to-indigo-600 hover:from-indigo-400 hover:to-indigo-500 text-white rounded-xl font-extrabold uppercase tracking-wider border-b-4 border-indigo-800 active:border-b-0 active:translate-y-1 shadow-lg shadow-indigo-500/25 transition-all"
          >
            <i className="fas fa-redo mr-2"></i> Repeat
          </button>

          {lastMistakes.length > 0 && (
            <button
              onClick={() => onRestartSession(lastMistakes)}
              className="flex-1 py-3.5 bg-gradient-to-b from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-white rounded-xl font-extrabold uppercase tracking-wider border-b-4 border-amber-800 active:border-b-0 active:translate-y-1 shadow-lg shadow-amber-500/25 transition-all"
            >
              <i className="fas fa-exclamation-circle mr-2"></i> Mistakes
            </button>
          )}
        </div>

        {(onSaveAsPlaylist || (onStudyFlagged && flaggedInSession.length > 0)) && (
          <div className="flex gap-3">
            {onStudyFlagged && flaggedInSession.length > 0 && (
              <button
                type="button"
                onClick={() => onStudyFlagged(flaggedInSession)}
                className="flex-1 py-2.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 rounded-xl text-xs font-extrabold uppercase tracking-wider border border-amber-400/50 transition-all"
              >
                <i className="fas fa-flag mr-1.5"></i> Study Flagged ({flaggedInSession.length})
              </button>
            )}
            {onSaveAsPlaylist && source?.type !== 'playlist' && allWords.length > 0 && !savedNotice && (
              <button
                type="button"
                onClick={() => setSavingPlaylist(v => !v)}
                className="flex-1 py-2.5 bg-sky-500/15 hover:bg-sky-500/25 text-sky-700 dark:text-sky-300 rounded-xl text-xs font-extrabold uppercase tracking-wider border border-sky-400/50 transition-all"
              >
                <i className="fas fa-layer-group mr-1.5"></i> Save as Playlist
              </button>
            )}
          </div>
        )}

        <button
          onClick={onGoHome}
          className="w-full py-3.5 bg-slate-100 dark:bg-slate-700/80 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-xl font-extrabold uppercase tracking-wider border border-slate-300 dark:border-slate-600 border-b-4 border-b-slate-300 dark:border-b-slate-900 active:border-b-0 active:translate-y-1 transition-all"
        >
          <i className="fas fa-home mr-2"></i> Home
        </button>
      </div>
    </div>
  );
};