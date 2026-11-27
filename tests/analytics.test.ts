import { describe, expect, it } from 'vitest';
import {
  buildCompletedSessionRecord,
  calculateAverageResponseTime,
  calculateMedianResponseTime,
  computeCategoryBreakdown,
  computeOverviewStats,
  computeResponseTimeBuckets,
  computeSessionTrends,
  computeStudyDayStreak,
  computeWordPerformance,
  countFeedbackStatuses,
  filterSessions,
  formatDurationMs,
} from '../core/analytics';
import { initialGame } from '../core/game';
import type { CompletedSessionRecord, WordHistory } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;

const makeSession = (
  id: string,
  completedAt: number,
  history: WordHistory[],
  source: CompletedSessionRecord['source'] = { type: 'quick', label: 'Quick' },
  maxStreak = 2
): CompletedSessionRecord =>
  buildCompletedSessionRecord(
    {
      ...initialGame,
      view: 'summary',
      sessionId: id,
      source,
      allWords: Array.from(new Set(history.map(h => h.word))),
      history,
      maxStreak,
    },
    completedAt
  );

describe('analytics engine', () => {
  it('computes average/median response times, duration formatting, and feedback counts', () => {
    const history: WordHistory[] = [
      { word: 'apple', correct: true, status: 'correct', timestamp: 1, responseTimeMs: 2000 },
      { word: 'berry', correct: true, status: 'assisted', timestamp: 2, responseTimeMs: 4000 },
      { word: 'château', correct: false, status: 'incorrect', timestamp: 3, responseTimeMs: 9000 },
      { word: 'date', correct: false, status: 'timeout', timestamp: 4, responseTimeMs: 30000 },
      { word: 'egg', correct: true, status: 'correct', timestamp: 5 },
    ];

    expect(calculateAverageResponseTime(history)).toBe(11250);
    expect(calculateMedianResponseTime(history)).toBe(6500);
    expect(calculateAverageResponseTime([])).toBeNull();
    expect(formatDurationMs(null)).toBe('—');
    expect(formatDurationMs(2450)).toBe('2.5s');
    expect(formatDurationMs(12400)).toBe('12s');
    expect(formatDurationMs(75000)).toBe('1m 15s');
    expect(countFeedbackStatuses(history)).toEqual({
      correct: 2,
      assisted: 1,
      incorrect: 1,
      timeout: 1,
    });
  });

  it('filters sessions by date range and playlist/source', () => {
    const now = new Date('2026-11-20T12:00:00Z').getTime();
    const s1 = makeSession(
      's1',
      now - 40 * DAY_MS,
      [{ word: 'apple', correct: true, status: 'correct', timestamp: now - 40 * DAY_MS }],
      { type: 'playlist', playlistId: 'pl_a', label: 'SAT' }
    );
    const s2 = makeSession(
      's2',
      now - 3 * DAY_MS,
      [{ word: 'berry', correct: false, status: 'incorrect', timestamp: now - 3 * DAY_MS }],
      { type: 'flags', label: 'Flagged Words' }
    );
    const s3 = makeSession(
      's3',
      now - 1 * DAY_MS,
      [{ word: 'coffee', correct: true, status: 'correct', timestamp: now - 1 * DAY_MS }],
      { type: 'playlist', playlistId: 'pl_a', label: 'SAT' }
    );

    expect(filterSessions([s1, s2, s3], { rangeDays: 7, now }).map(s => s.id)).toEqual([
      's2',
      's3',
    ]);
    expect(
      filterSessions([s1, s2, s3], { sourceFilter: 'playlist:pl_a', now }).map(s => s.id)
    ).toEqual(['s1', 's3']);
    expect(filterSessions([s1, s2, s3], { sourceFilter: 'flags', now }).map(s => s.id)).toEqual([
      's2',
    ]);
  });

  it('computes study day streaks, overview delta, trends, and response time buckets', () => {
    const now = new Date('2026-11-20T15:00:00').getTime();
    const s1 = makeSession(
      's1',
      now - 2 * DAY_MS,
      [
        { word: 'apple', correct: false, status: 'incorrect', timestamp: 1, responseTimeMs: 8500 },
        { word: 'berry', correct: true, status: 'correct', timestamp: 2, responseTimeMs: 2500 },
      ],
      { type: 'quick' },
      1
    );
    const s2 = makeSession(
      's2',
      now - 1 * DAY_MS,
      [
        { word: 'apple', correct: true, status: 'correct', timestamp: 3, responseTimeMs: 4200 },
        { word: 'berry', correct: true, status: 'correct', timestamp: 4, responseTimeMs: 2100 },
      ],
      { type: 'quick' },
      2
    );
    const s3 = makeSession(
      's3',
      now,
      [
        { word: 'château', correct: true, status: 'correct', timestamp: 5, responseTimeMs: 12000 },
      ],
      { type: 'quick' },
      3
    );

    expect(computeStudyDayStreak([s3, s2, s1], now)).toBe(3);

    const overview = computeOverviewStats([s3, s2, s1], now);
    expect(overview.totalSessions).toBe(3);
    expect(overview.totalAttempts).toBe(5);
    expect(overview.bestStreak).toBe(3);
    expect(overview.overallAccuracy).toBe(80);
    expect(overview.accuracyDelta).toBeGreaterThan(0);

    const trends = computeSessionTrends([s3, s1, s2]);
    expect(trends.map(t => t.sessionId)).toEqual(['s1', 's2', 's3']);
    expect(trends[2].rollingAccuracy).toBe(83);

    const buckets = computeResponseTimeBuckets([s1, s2, s3]);
    expect(buckets.find(b => b.id === 'fast')).toMatchObject({ count: 2, accuracy: 100 });
    expect(buckets.find(b => b.id === 'quick')).toMatchObject({ count: 1, accuracy: 100 });
    expect(buckets.find(b => b.id === 'moderate')).toMatchObject({ count: 1, accuracy: 0 });
    expect(buckets.find(b => b.id === 'slow')).toMatchObject({ count: 1, accuracy: 100 });
  });

  it('ranks tricky words highest in reinforcement score and breaks down word complexity', () => {
    const s = makeSession('s1', 1000, [
      { word: 'cat', correct: true, status: 'correct', timestamp: 1, responseTimeMs: 1500 },
      { word: 'cat', correct: true, status: 'correct', timestamp: 2, responseTimeMs: 1600 },
      {
        word: 'accommodate',
        correct: false,
        status: 'incorrect',
        timestamp: 3,
        responseTimeMs: 13000,
      },
      {
        word: 'accommodate',
        correct: true,
        status: 'assisted',
        timestamp: 4,
        responseTimeMs: 11000,
      },
      { word: 'château', correct: true, status: 'correct', timestamp: 5, responseTimeMs: 5000 },
    ]);

    const wordPerf = computeWordPerformance([s]);
    expect(wordPerf[0].word).toBe('accommodate');
    expect(wordPerf[0].reinforcementScore).toBeGreaterThan(wordPerf[wordPerf.length - 1].reinforcementScore);

    const breakdown = computeCategoryBreakdown([s]);
    expect(breakdown.map(b => b.id)).toEqual(
      expect.arrayContaining(['short', 'medium', 'long', 'special'])
    );
    expect(breakdown.find(b => b.id === 'short')?.accuracy).toBe(100);
    expect(breakdown.find(b => b.id === 'long')?.accuracy).toBe(25);
  });
});
