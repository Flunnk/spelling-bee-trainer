import React, { useState, useMemo } from 'react';
import type {
  CompletedSessionRecord,
  PlaylistColor,
  SessionSource,
  StudyPlaylist,
} from '../types';
import {
  computeCategoryBreakdown,
  computeOverviewStats,
  computeResponseTimeBuckets,
  computeSessionTrends,
  computeWordPerformance,
  filterSessions,
  formatDurationMs,
  getSourceLabel,
  type AnalyticsFilter,
  type AnalyticsRange,
} from '../core/analytics';
import { mistakesFrom, normalizeAnswer } from '../core/game';
import {
  ComplexityBreakdownBars,
  OutcomeDonutChart,
  PerformanceTrendChart,
  ReinforcementMatrix,
  ResponseTimeHistogram,
} from './Charts';

interface StatsViewProps {
  sessionHistory: CompletedSessionRecord[];
  playlists: StudyPlaylist[];
  flaggedSet: Set<string>;
  onToggleFlag: (word: string) => void;
  onPracticeWords: (words: string[], source?: SessionSource) => void;
  onSaveAsPlaylist: (input: {
    name: string;
    color: PlaylistColor;
    words: string[];
  }) => StudyPlaylist;
  onDeleteSession: (id: string) => void;
  onClearHistory: () => void;
}

const RANGE_OPTIONS: { id: AnalyticsRange; label: string }[] = [
  { id: 7, label: '7D' },
  { id: 30, label: '30D' },
  { id: 90, label: '90D' },
  { id: 'all', label: 'All' },
];

export const StatsView: React.FC<StatsViewProps> = ({
  sessionHistory,
  playlists,
  flaggedSet,
  onToggleFlag,
  onPracticeWords,
  onSaveAsPlaylist,
  onDeleteSession,
  onClearHistory,
}) => {
  const [rangeDays, setRangeDays] = useState<AnalyticsRange>('all');
  const [sourceFilter, setSourceFilter] = useState<
    NonNullable<AnalyticsFilter['sourceFilter']>
  >('all');
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const filtered = useMemo(
    () => filterSessions(sessionHistory, { sourceFilter, rangeDays }),
    [sessionHistory, sourceFilter, rangeDays]
  );

  const overview = useMemo(() => computeOverviewStats(filtered), [filtered]);
  const trendPoints = useMemo(() => computeSessionTrends(filtered), [filtered]);
  const timeBuckets = useMemo(() => computeResponseTimeBuckets(filtered), [filtered]);
  const wordStats = useMemo(() => computeWordPerformance(filtered), [filtered]);
  const categoryBreakdown = useMemo(() => computeCategoryBreakdown(filtered), [filtered]);

  const weakWords = useMemo(
    () =>
      wordStats
        .filter(
          w =>
            w.accuracy < 90 ||
            w.incorrect > 0 ||
            w.timeout > 0 ||
            w.assisted > 0 ||
            (w.avgResponseTimeMs !== null && w.avgResponseTimeMs >= 8000)
        )
        .slice(0, 12),
    [wordStats]
  );

  const handleSaveSessionAsPlaylist = (session: CompletedSessionRecord) => {
    const uniqueWords = Array.from(new Set(session.history.map(h => h.word)));
    if (!uniqueWords.length) return;
    const label = getSourceLabel(session.source, session.totalWords);
    const created = onSaveAsPlaylist({
      name: `${label} (${new Date(session.completedAt).toLocaleDateString()})`,
      color: 'sky',
      words: uniqueWords,
    });
    setSavedToast(`Saved playlist "${created.name}"`);
    setTimeout(() => setSavedToast(null), 3500);
  };

  return (
    <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-6 sm:p-8 rounded-[2rem] shadow-[0_20px_50px_rgba(15,23,42,0.12)] dark:shadow-[0_20px_60px_rgba(0,0,0,0.5)] border-2 border-slate-200/80 dark:border-slate-800 border-b-8 border-b-slate-300/90 dark:border-b-slate-950 animate-slide-up space-y-6">
      {/* Header & Filters */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-md shadow-indigo-500/25">
              <i className="fas fa-chart-line text-base" />
            </span>
            Analytics &amp; History
          </h2>
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">
            Track accuracy, response speed, weak spots, and past study sessions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Date range filter"
            className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700"
          >
            {RANGE_OPTIONS.map(opt => (
              <button
                key={String(opt.id)}
                type="button"
                onClick={() => setRangeDays(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-extrabold transition-all ${
                  rangeDays === opt.id
                    ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by source or playlist"
            value={sourceFilter}
            onChange={e =>
              setSourceFilter(
                e.target.value as NonNullable<AnalyticsFilter['sourceFilter']>
              )
            }
            className="rounded-xl px-3 py-1.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-extrabold text-slate-700 dark:text-slate-200 outline-none focus:border-indigo-500"
          >
            <option value="all">All Sessions</option>
            <option value="quick">Quick &amp; Lucky</option>
            <option value="flags">Flagged Reviews</option>
            {playlists.map(pl => (
              <option key={pl.id} value={`playlist:${pl.id}`}>
                Playlist: {pl.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {savedToast && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 animate-pop">
          <i className="fas fa-check-circle mr-1.5" />
          {savedToast}
        </div>
      )}

      {sessionHistory.length === 0 ? (
        <div className="py-12 px-4 text-center rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30">
          <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-sky-500/15 text-sky-500 flex items-center justify-center text-2xl">
            <i className="fas fa-chart-pie" />
          </div>
          <h3 className="text-base font-black text-slate-800 dark:text-white mb-1">
            No completed sessions yet
          </h3>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            Finish a practice session or playlist to unlock interactive accuracy trends, response
            time charts, and personalized reinforcement recommendations.
          </p>
        </div>
      ) : (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 border-b-4">
              <div className="flex items-baseline gap-2">
                <span
                  className={`text-2xl sm:text-3xl font-black tracking-tight ${
                    overview.overallAccuracy >= 85
                      ? 'text-emerald-500'
                      : overview.overallAccuracy >= 65
                        ? 'text-amber-500'
                        : 'text-rose-500'
                  }`}
                >
                  {overview.overallAccuracy}%
                </span>
                {overview.accuracyDelta !== null && overview.accuracyDelta !== 0 && (
                  <span
                    className={`text-[11px] font-black px-1.5 py-0.5 rounded-md ${
                      overview.accuracyDelta > 0
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        : 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                    }`}
                  >
                    {overview.accuracyDelta > 0 ? '+' : ''}
                    {overview.accuracyDelta}%
                  </span>
                )}
              </div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mt-1">
                Overall Accuracy
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 border-b-4">
              <div className="text-2xl sm:text-3xl font-black tracking-tight text-amber-500 dark:text-amber-400">
                {formatDurationMs(overview.avgResponseTimeMs)}
              </div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mt-1">
                Avg Response Time
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 border-b-4">
              <div className="text-2xl sm:text-3xl font-black tracking-tight text-indigo-600 dark:text-indigo-400">
                {overview.totalAttempts}
              </div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mt-1">
                Attempts • {overview.totalSessions}{' '}
                {overview.totalSessions === 1 ? 'Session' : 'Sessions'}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 border-b-4">
              <div className="flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-black tracking-tight text-violet-600 dark:text-violet-400">
                  {overview.bestStreak}
                </span>
                <span className="text-xs font-extrabold text-amber-500">
                  <i className="fas fa-fire mr-0.5" />
                  {overview.studyDayStreak}d
                </span>
              </div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mt-1">
                Best Streak • Day Streak
              </div>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs font-bold text-slate-400 bg-slate-50/70 dark:bg-slate-800/40 rounded-2xl border border-slate-200/70 dark:border-slate-800">
              No sessions match the selected filters. Try switching to “All” or “All Sessions”.
            </div>
          ) : (
            <>
              {/* Chart 1: Accuracy & Response Time Trend */}
              <section className="p-5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-2">
                    <i className="fas fa-wave-square text-indigo-500" />
                    Accuracy &amp; Speed Trend
                  </h3>
                  <span className="text-[11px] font-bold text-slate-400">
                    Last {trendPoints.length} {trendPoints.length === 1 ? 'session' : 'sessions'}
                  </span>
                </div>
                <PerformanceTrendChart points={trendPoints} />
              </section>

              {/* Charts 2 & 3: Outcome Donut + Response Time Histogram */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <section className="p-5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60">
                  <h3 className="text-sm font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-2 mb-4">
                    <i className="fas fa-bullseye text-emerald-500" />
                    Outcome Breakdown
                  </h3>
                  <OutcomeDonutChart counts={overview.counts} />
                </section>

                <section className="p-5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60">
                  <h3 className="text-sm font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-2 mb-3">
                    <i className="fas fa-stopwatch text-amber-500" />
                    Response Time &amp; Accuracy
                  </h3>
                  <ResponseTimeHistogram buckets={timeBuckets} />
                </section>
              </div>

              {/* Charts 4 & 5: Reinforcement Matrix + Complexity Breakdown */}
              <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                <section className="md:col-span-3 p-5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60">
                  <h3 className="text-sm font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-2 mb-3">
                    <i className="fas fa-crosshairs text-rose-500" />
                    Speed vs. Accuracy Matrix
                  </h3>
                  <ReinforcementMatrix
                    words={wordStats}
                    flaggedSet={flaggedSet}
                    onToggleFlag={onToggleFlag}
                  />
                </section>

                <section className="md:col-span-2 p-5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60">
                  <h3 className="text-sm font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-2 mb-3">
                    <i className="fas fa-sliders text-sky-500" />
                    By Word Complexity
                  </h3>
                  <ComplexityBreakdownBars items={categoryBreakdown} />
                </section>
              </div>

              {/* Words to Reinforce */}
              {weakWords.length > 0 && (
                <section className="p-5 rounded-2xl bg-gradient-to-br from-rose-500/5 via-amber-500/5 to-transparent border border-rose-300/40 dark:border-rose-500/20">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div>
                      <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-2">
                        <i className="fas fa-dumbbell text-rose-500" />
                        Words to Reinforce
                      </h3>
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        Ranked by low accuracy, misses, hints, and slow recall.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onPracticeWords(
                          weakWords.slice(0, 10).map(w => w.word),
                          { type: 'mistakes', label: 'Reinforcement Drill' }
                        )
                      }
                      className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-rose-500 to-orange-500 hover:from-rose-400 hover:to-orange-400 text-white text-xs font-black uppercase tracking-wider border-b-2 border-rose-800 transition-all flex items-center gap-1.5"
                    >
                      <i className="fas fa-bolt" /> Practice Top {Math.min(10, weakWords.length)}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {weakWords.map(w => {
                      const isFlagged = flaggedSet.has(w.normalized);
                      return (
                        <div
                          key={w.normalized}
                          className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/60"
                        >
                          <div className="min-w-0">
                            <div className="font-black text-sm text-slate-800 dark:text-white truncate">
                              {w.word}
                            </div>
                            <div className="flex items-center gap-2 text-[10px] font-extrabold text-slate-400 mt-0.5">
                              <span
                                className={
                                  w.accuracy >= 75
                                    ? 'text-amber-500'
                                    : 'text-rose-500'
                                }
                              >
                                {w.accuracy}% acc
                              </span>
                              <span>•</span>
                              <span>{formatDurationMs(w.avgResponseTimeMs)}</span>
                              <span>•</span>
                              <span>
                                {w.attempts} {w.attempts === 1 ? 'try' : 'tries'}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            aria-label={isFlagged ? `Unflag ${w.word}` : `Flag ${w.word}`}
                            aria-pressed={isFlagged}
                            onClick={() => onToggleFlag(w.word)}
                            className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs transition-all shrink-0 ${
                              isFlagged
                                ? 'bg-amber-500/20 text-amber-500 border border-amber-400/50'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-amber-500'
                            }`}
                          >
                            <i className="fas fa-flag" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Session History Log */}
              <section>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-black uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-2">
                    <i className="fas fa-clock-rotate-left text-indigo-500" />
                    Session History ({filtered.length})
                  </h3>

                  {confirmClear ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onClearHistory();
                          setConfirmClear(false);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-rose-500 text-white text-xs font-extrabold"
                      >
                        Confirm Clear
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(true)}
                      className="text-xs font-extrabold text-slate-400 hover:text-rose-500 transition-colors"
                    >
                      Clear History
                    </button>
                  )}
                </div>

                <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {filtered.map(session => {
                    const isExpanded = expandedSessionId === session.id;
                    const sessionMistakes = mistakesFrom(session.history);
                    const uniqueSessionWords = Array.from(
                      new Set(session.history.map(h => h.word))
                    );

                    return (
                      <div
                        key={session.id}
                        className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 overflow-hidden"
                      >
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() =>
                            setExpandedSessionId(isExpanded ? null : session.id)
                          }
                          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/60 dark:hover:bg-slate-800/80 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-black text-sm text-slate-800 dark:text-white truncate">
                                {getSourceLabel(session.source, session.totalWords)}
                              </span>
                              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">
                                {session.source.type}
                              </span>
                            </div>
                            <div className="text-[11px] font-bold text-slate-400 mt-0.5">
                              {new Date(session.completedAt).toLocaleString()} •{' '}
                              {session.attempts}{' '}
                              {session.attempts === 1 ? 'attempt' : 'attempts'}
                            </div>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <div className="text-right">
                              <div
                                className={`text-sm font-black ${
                                  session.accuracy >= 85
                                    ? 'text-emerald-500'
                                    : session.accuracy >= 65
                                      ? 'text-amber-500'
                                      : 'text-rose-500'
                                }`}
                              >
                                {session.accuracy}%
                              </div>
                              <div className="text-[10px] font-bold text-slate-400">
                                {formatDurationMs(session.avgResponseTimeMs)}
                              </div>
                            </div>
                            <i
                              className={`fas fa-chevron-down text-xs text-slate-400 transition-transform ${
                                isExpanded ? 'rotate-180 text-indigo-500' : ''
                              }`}
                            />
                          </div>
                        </button>

                        {isExpanded && (
                          <div className="px-4 pb-4 pt-2 border-t border-slate-200/70 dark:border-slate-700/60 space-y-3 animate-fade-in">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  onPracticeWords(uniqueSessionWords, session.source)
                                }
                                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold"
                              >
                                <i className="fas fa-redo mr-1" /> Replay
                              </button>
                              {sessionMistakes.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onPracticeWords(sessionMistakes, {
                                      type: 'mistakes',
                                      label: 'Session Mistakes',
                                    })
                                  }
                                  className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-extrabold"
                                >
                                  <i className="fas fa-fire mr-1" /> Mistakes (
                                  {sessionMistakes.length})
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleSaveSessionAsPlaylist(session)}
                                className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-600 dark:text-sky-300 text-xs font-extrabold"
                              >
                                <i className="fas fa-layer-group mr-1" /> Save as Playlist
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteSession(session.id)}
                                className="ml-auto px-2.5 py-1.5 rounded-xl text-xs font-bold text-slate-400 hover:text-rose-500"
                                title="Delete session record"
                              >
                                <i className="fas fa-trash" />
                              </button>
                            </div>

                            <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200/70 dark:border-slate-700/60 divide-y divide-slate-200/60 dark:divide-slate-700/50 bg-white/70 dark:bg-slate-900/50">
                              {session.history.map((h, i) => {
                                const isFlagged = flaggedSet.has(normalizeAnswer(h.word));
                                return (
                                  <div
                                    key={`${h.word}-${i}`}
                                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                                  >
                                    <span className="font-bold text-slate-700 dark:text-slate-200">
                                      {h.word}
                                    </span>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <span className="text-[11px] font-bold text-slate-400">
                                        {formatDurationMs(h.responseTimeMs)}
                                      </span>
                                      <span
                                        className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                                          h.status === 'assisted'
                                            ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                                            : h.status === 'timeout'
                                              ? 'bg-violet-500/20 text-violet-600 dark:text-violet-300'
                                              : h.correct
                                                ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                                                : 'bg-rose-500/20 text-rose-600 dark:text-rose-300'
                                        }`}
                                      >
                                        {h.status === 'assisted'
                                          ? 'ASSISTED'
                                          : h.status === 'timeout'
                                            ? 'TIMEOUT'
                                            : h.correct
                                              ? 'OK'
                                              : 'MISS'}
                                      </span>
                                      <button
                                        type="button"
                                        aria-label={
                                          isFlagged ? `Unflag ${h.word}` : `Flag ${h.word}`
                                        }
                                        onClick={() => onToggleFlag(h.word)}
                                        className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors ${
                                          isFlagged
                                            ? 'bg-amber-500/20 text-amber-500'
                                            : 'text-slate-400 hover:text-amber-500'
                                        }`}
                                      >
                                        <i className="fas fa-flag text-[10px]" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
};
