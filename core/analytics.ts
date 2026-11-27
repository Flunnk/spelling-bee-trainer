import type {
  CompletedSessionRecord,
  FeedbackCounts,
  GameState,
  SessionSource,
  WordHistory,
  WordPerformanceStat,
} from '../types';
import { calculateAccuracy, createSessionId, normalizeAnswer } from './game';

export type AnalyticsRange = 7 | 30 | 90 | 'all';

export interface AnalyticsFilter {
  sourceFilter?: 'all' | 'quick' | 'flags' | `playlist:${string}`;
  rangeDays?: AnalyticsRange;
  now?: number;
}

export interface OverviewStats {
  totalSessions: number;
  totalAttempts: number;
  uniqueWordsPracticed: number;
  overallAccuracy: number;
  accuracyDelta: number | null;
  avgResponseTimeMs: number | null;
  bestStreak: number;
  studyDayStreak: number;
  counts: FeedbackCounts;
}

export interface TrendPoint {
  sessionId: string;
  completedAt: number;
  label: string;
  accuracy: number;
  rollingAccuracy: number;
  avgResponseTimeSec: number | null;
  attempts: number;
}

export interface ResponseTimeBucket {
  id: string;
  label: string;
  minMs: number;
  maxMs: number;
  count: number;
  accuracy: number;
}

export interface CategoryBreakdownItem {
  id: string;
  label: string;
  attempts: number;
  accuracy: number;
  avgResponseTimeMs: number | null;
}

export function formatDurationMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) return '—';
  const seconds = ms / 1000;
  if (seconds < 60) {
    return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)}s`;
  }
  const mins = Math.floor(seconds / 60);
  const remSec = Math.round(seconds % 60);
  return `${mins}m ${remSec}s`;
}

export function calculateAverageResponseTime(history: WordHistory[]): number | null {
  const times = history
    .map(h => h.responseTimeMs)
    .filter((t): t is number => typeof t === 'number' && Number.isFinite(t) && t >= 0);
  if (!times.length) return null;
  const total = times.reduce((sum, t) => sum + t, 0);
  return Math.round(total / times.length);
}

export function calculateMedianResponseTime(history: WordHistory[]): number | null {
  const times = history
    .map(h => h.responseTimeMs)
    .filter((t): t is number => typeof t === 'number' && Number.isFinite(t) && t >= 0)
    .sort((a, b) => a - b);
  if (!times.length) return null;
  const mid = Math.floor(times.length / 2);
  if (times.length % 2 === 1) return Math.round(times[mid]);
  return Math.round((times[mid - 1] + times[mid]) / 2);
}

export function countFeedbackStatuses(history: WordHistory[]): FeedbackCounts {
  const counts: FeedbackCounts = { correct: 0, assisted: 0, incorrect: 0, timeout: 0 };
  for (const h of history) {
    if (h.status === 'assisted') counts.assisted++;
    else if (h.status === 'timeout') counts.timeout++;
    else if (h.status === 'incorrect' || !h.correct) counts.incorrect++;
    else counts.correct++;
  }
  return counts;
}

export function getSourceLabel(source?: SessionSource, wordCount?: number): string {
  if (!source) return wordCount ? `Quick (${wordCount})` : 'Quick Session';
  if (source.type === 'playlist') return source.label;
  if (source.type === 'flags') return source.label || 'Flagged Words';
  if (source.type === 'mistakes') return source.label || 'Mistakes Review';
  if (source.type === 'lucky') return source.label || "I'm Feeling Lucky";
  return source.label || (wordCount ? `Quick (${wordCount})` : 'Quick Session');
}

export function buildCompletedSessionRecord(
  state: GameState,
  completedAt = Date.now()
): CompletedSessionRecord {
  const source: SessionSource =
    state.source ??
    (state.isLuckySession
      ? { type: 'lucky', label: "I'm Feeling Lucky" }
      : {
          type: 'quick',
          label: `${state.allWords.length} ${state.allWords.length === 1 ? 'word' : 'words'}`,
        });

  return {
    id: state.sessionId || createSessionId(),
    completedAt,
    source,
    totalWords: state.allWords.length,
    attempts: state.history.length,
    accuracy: calculateAccuracy(state.history),
    avgResponseTimeMs: calculateAverageResponseTime(state.history),
    medianResponseTimeMs: calculateMedianResponseTime(state.history),
    maxStreak: state.maxStreak,
    counts: countFeedbackStatuses(state.history),
    history: [...state.history],
  };
}

export function filterSessions(
  sessions: CompletedSessionRecord[],
  filter: AnalyticsFilter = {}
): CompletedSessionRecord[] {
  const { sourceFilter = 'all', rangeDays = 'all', now = Date.now() } = filter;
  const cutoff = rangeDays === 'all' ? 0 : now - rangeDays * 24 * 60 * 60 * 1000;

  return sessions.filter(s => {
    if (cutoff > 0 && s.completedAt < cutoff) return false;
    if (sourceFilter === 'all') return true;
    if (sourceFilter === 'flags') return s.source.type === 'flags';
    if (sourceFilter === 'quick') {
      return (
        s.source.type === 'quick' ||
        s.source.type === 'lucky' ||
        s.source.type === 'mistakes'
      );
    }
    if (sourceFilter.startsWith('playlist:')) {
      const playlistId = sourceFilter.slice('playlist:'.length);
      return s.source.type === 'playlist' && s.source.playlistId === playlistId;
    }
    return true;
  });
}

function localDayKey(timestamp: number): string {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function computeStudyDayStreak(
  sessions: CompletedSessionRecord[],
  now = Date.now()
): number {
  if (!sessions.length) return 0;
  const days = new Set(sessions.map(s => localDayKey(s.completedAt)));
  const cursor = new Date(now);
  cursor.setHours(12, 0, 0, 0);

  // If user hasn't studied today yet, check if yesterday keeps the streak alive
  if (!days.has(localDayKey(cursor.getTime()))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!days.has(localDayKey(cursor.getTime()))) return 0;
  }

  let streak = 0;
  while (days.has(localDayKey(cursor.getTime()))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function computeOverviewStats(
  sessions: CompletedSessionRecord[],
  now = Date.now()
): OverviewStats {
  const allHistory = sessions.flatMap(s => s.history);
  const uniqueNorms = new Set(allHistory.map(h => normalizeAnswer(h.word)));
  const counts = countFeedbackStatuses(allHistory);
  const overallAccuracy = calculateAccuracy(allHistory);
  const avgResponseTimeMs = calculateAverageResponseTime(allHistory);
  const bestStreak = sessions.reduce((max, s) => Math.max(max, s.maxStreak), 0);

  // Accuracy delta: compare latest window (up to 5) vs preceding sessions (up to 5)
  const chronological = [...sessions].sort((a, b) => a.completedAt - b.completedAt);
  let accuracyDelta: number | null = null;
  if (chronological.length >= 2) {
    const windowSize = Math.min(5, Math.floor(chronological.length / 2));
    const splitIdx = chronological.length - windowSize;
    const recent = chronological.slice(splitIdx);
    const previous = chronological.slice(Math.max(0, splitIdx - 5), splitIdx);
    if (previous.length > 0) {
      const recentAvg =
        recent.reduce((sum, s) => sum + s.accuracy, 0) / recent.length;
      const prevAvg =
        previous.reduce((sum, s) => sum + s.accuracy, 0) / previous.length;
      accuracyDelta = Math.round(recentAvg - prevAvg);
    }
  }

  return {
    totalSessions: sessions.length,
    totalAttempts: allHistory.length,
    uniqueWordsPracticed: uniqueNorms.size,
    overallAccuracy,
    accuracyDelta,
    avgResponseTimeMs,
    bestStreak,
    studyDayStreak: computeStudyDayStreak(sessions, now),
    counts,
  };
}

export function computeSessionTrends(
  sessions: CompletedSessionRecord[],
  maxPoints = 25
): TrendPoint[] {
  const chronological = [...sessions]
    .sort((a, b) => a.completedAt - b.completedAt)
    .slice(-maxPoints);

  return chronological.map((session, idx) => {
    const rollingWindow = chronological.slice(Math.max(0, idx - 2), idx + 1);
    const rollingAccuracy = Math.round(
      rollingWindow.reduce((sum, s) => sum + s.accuracy, 0) / rollingWindow.length
    );
    return {
      sessionId: session.id,
      completedAt: session.completedAt,
      label: getSourceLabel(session.source, session.totalWords),
      accuracy: session.accuracy,
      rollingAccuracy,
      avgResponseTimeSec:
        session.avgResponseTimeMs !== null
          ? Number((session.avgResponseTimeMs / 1000).toFixed(2))
          : null,
      attempts: session.attempts,
    };
  });
}

const BUCKET_DEFS = [
  { id: 'fast', label: '<3s', minMs: 0, maxMs: 3000 },
  { id: 'quick', label: '3–6s', minMs: 3000, maxMs: 6000 },
  { id: 'moderate', label: '6–10s', minMs: 6000, maxMs: 10000 },
  { id: 'slow', label: '10–15s', minMs: 10000, maxMs: 15000 },
  { id: 'very_slow', label: '15s+', minMs: 15000, maxMs: Infinity },
] as const;

export function computeResponseTimeBuckets(
  sessions: CompletedSessionRecord[]
): ResponseTimeBucket[] {
  const grouped: Record<string, WordHistory[]> = Object.fromEntries(
    BUCKET_DEFS.map(b => [b.id, []])
  );

  for (const session of sessions) {
    for (const h of session.history) {
      if (
        typeof h.responseTimeMs !== 'number' ||
        !Number.isFinite(h.responseTimeMs) ||
        h.responseTimeMs < 0
      ) {
        continue;
      }
      const bucket = BUCKET_DEFS.find(
        b => h.responseTimeMs! >= b.minMs && h.responseTimeMs! < b.maxMs
      );
      if (bucket) grouped[bucket.id].push(h);
    }
  }

  return BUCKET_DEFS.map(b => {
    const items = grouped[b.id];
    return {
      id: b.id,
      label: b.label,
      minMs: b.minMs,
      maxMs: b.maxMs,
      count: items.length,
      accuracy: calculateAccuracy(items),
    };
  });
}

export function computeWordPerformance(
  sessions: CompletedSessionRecord[]
): WordPerformanceStat[] {
  const byWord = new Map<
    string,
    {
      word: string;
      history: WordHistory[];
      lastPracticedAt: number;
    }
  >();

  for (const session of sessions) {
    for (const h of session.history) {
      const normalized = normalizeAnswer(h.word);
      const existing = byWord.get(normalized);
      if (existing) {
        existing.history.push(h);
        if (h.timestamp >= existing.lastPracticedAt) {
          existing.lastPracticedAt = h.timestamp;
          existing.word = h.word;
        }
      } else {
        byWord.set(normalized, {
          word: h.word,
          history: [h],
          lastPracticedAt: h.timestamp,
        });
      }
    }
  }

  const stats: WordPerformanceStat[] = [];
  for (const [normalized, data] of byWord.entries()) {
    const counts = countFeedbackStatuses(data.history);
    const accuracy = calculateAccuracy(data.history);
    const avgResponseTimeMs = calculateAverageResponseTime(data.history);
    const errorRate = 1 - accuracy / 100;
    const speedPenalty =
      avgResponseTimeMs !== null ? Math.min(1, avgResponseTimeMs / 15000) : 0.25;
    const missVolumeBonus = Math.min(
      0.35,
      (counts.incorrect + counts.timeout + counts.assisted * 0.5) * 0.08
    );
    // 0..100 score: higher means higher priority to reinforce
    const reinforcementScore = Math.round(
      Math.min(100, (errorRate * 65 + speedPenalty * 20 + missVolumeBonus * 100))
    );

    stats.push({
      word: data.word,
      normalized,
      attempts: data.history.length,
      correct: counts.correct,
      assisted: counts.assisted,
      incorrect: counts.incorrect,
      timeout: counts.timeout,
      accuracy,
      avgResponseTimeMs,
      lastPracticedAt: data.lastPracticedAt,
      reinforcementScore,
    });
  }

  return stats.sort(
    (a, b) =>
      b.reinforcementScore - a.reinforcementScore ||
      a.accuracy - b.accuracy ||
      (b.avgResponseTimeMs ?? 0) - (a.avgResponseTimeMs ?? 0)
  );
}

const hasSpecialChars = (word: string) =>
  /[\s'-]/.test(word) || word.normalize('NFD').replace(/[\u0300-\u036f]/g, '') !== word;

export function computeCategoryBreakdown(
  sessions: CompletedSessionRecord[]
): CategoryBreakdownItem[] {
  const buckets: Record<string, { label: string; items: WordHistory[] }> = {
    short: { label: 'Short (1–5 letters)', items: [] },
    medium: { label: 'Medium (6–9 letters)', items: [] },
    long: { label: 'Long (10+ letters)', items: [] },
    special: { label: 'Accents / Hyphens / Phrases', items: [] },
  };

  for (const s of sessions) {
    for (const h of s.history) {
      const len = Array.from(h.word.replace(/[\s'-]/g, '')).length;
      if (len <= 5) buckets.short.items.push(h);
      else if (len <= 9) buckets.medium.items.push(h);
      else buckets.long.items.push(h);

      if (hasSpecialChars(h.word)) {
        buckets.special.items.push(h);
      }
    }
  }

  return Object.entries(buckets)
    .filter(([, group]) => group.items.length > 0)
    .map(([id, group]) => ({
      id,
      label: group.label,
      attempts: group.items.length,
      accuracy: calculateAccuracy(group.items),
      avgResponseTimeMs: calculateAverageResponseTime(group.items),
    }));
}
