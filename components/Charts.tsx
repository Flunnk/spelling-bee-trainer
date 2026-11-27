import React, { useState, useId } from 'react';
import type { FeedbackCounts, WordPerformanceStat } from '../types';
import {
  formatDurationMs,
  type CategoryBreakdownItem,
  type ResponseTimeBucket,
  type TrendPoint,
} from '../core/analytics';

/* ============================================================================
 * 1. PerformanceTrendChart — Interactive Accuracy & Avg Response Time Trend
 * ============================================================================ */
interface PerformanceTrendChartProps {
  points: TrendPoint[];
}

export const PerformanceTrendChart: React.FC<PerformanceTrendChartProps> = ({ points }) => {
  const [metric, setMetric] = useState<'both' | 'accuracy' | 'speed'>('both');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const gradAccId = useId();
  const gradSpdId = useId();

  const timedPoints = points.filter(p => p.avgResponseTimeSec !== null);
  const hasSpeedData = timedPoints.length > 0;
  const effectiveMetric = metric === 'speed' && !hasSpeedData ? 'accuracy' : metric;

  if (points.length === 0) {
    return (
      <div className="h-52 flex flex-col items-center justify-center text-center text-slate-400 dark:text-slate-500 text-sm font-bold">
        <i className="fas fa-chart-area text-3xl mb-2 opacity-50" />
        <p>Complete a study session to see your trend curve.</p>
      </div>
    );
  }

  const width = 600;
  const height = 220;
  const padL = 38;
  const padR = hasSpeedData && effectiveMetric !== 'accuracy' ? 42 : 18;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxSpeedSec = Math.max(
    5,
    Math.ceil(
      Math.max(
        ...points.map(p => (p.avgResponseTimeSec !== null ? p.avgResponseTimeSec : 0)),
        4
      ) * 1.15
    )
  );

  const xFor = (i: number) =>
    points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
  const yAcc = (acc: number) => padT + plotH - (Math.max(0, Math.min(100, acc)) / 100) * plotH;
  const ySpd = (sec: number) =>
    padT + plotH - (Math.max(0, Math.min(maxSpeedSec, sec)) / maxSpeedSec) * plotH;

  const accCoords = points.map((p, i) => ({ x: xFor(i), y: yAcc(p.accuracy) }));
  const rollingCoords = points.map((p, i) => ({ x: xFor(i), y: yAcc(p.rollingAccuracy) }));
  const spdCoords = points
    .map((p, i) =>
      p.avgResponseTimeSec !== null
        ? { x: xFor(i), y: ySpd(p.avgResponseTimeSec), idx: i }
        : null
    )
    .filter((pt): pt is { x: number; y: number; idx: number } => pt !== null);

  const accLinePath = accCoords
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const accAreaPath =
    accCoords.length > 1
      ? `${accLinePath} L ${accCoords[accCoords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${accCoords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const rollingPath = rollingCoords
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  const spdLinePath = spdCoords
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const spdAreaPath =
    spdCoords.length > 1
      ? `${spdLinePath} L ${spdCoords[spdCoords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${spdCoords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : points[points.length - 1];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-200/80 dark:border-slate-700/80">
          {(
            [
              { id: 'both', label: 'Both' },
              { id: 'accuracy', label: 'Accuracy' },
              { id: 'speed', label: 'Avg Time' },
            ] as const
          ).map(opt => {
            const disabled = opt.id === 'speed' && !hasSpeedData;
            const active = effectiveMetric === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={disabled}
                onClick={() => setMetric(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-extrabold transition-all ${
                  disabled
                    ? 'opacity-40 cursor-not-allowed text-slate-400'
                    : active
                      ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {activePoint && (
          <div className="flex items-center flex-wrap gap-2 text-xs font-bold bg-slate-100/90 dark:bg-slate-800/80 px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80">
            <span className="text-slate-500 dark:text-slate-400">
              {new Date(activePoint.completedAt).toLocaleDateString()} • {activePoint.label}
            </span>
            <span className="text-indigo-600 dark:text-indigo-400 font-black">
              {activePoint.accuracy}%
            </span>
            {activePoint.avgResponseTimeSec !== null && (
              <span className="text-amber-600 dark:text-amber-400 font-black">
                {activePoint.avgResponseTimeSec.toFixed(1)}s
              </span>
            )}
          </div>
        )}
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Session accuracy and response time trend chart"
          className="w-full h-auto overflow-visible select-none"
        >
          <defs>
            <linearGradient id={gradAccId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6366f1" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#6366f1" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id={gradSpdId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Horizontal grid lines */}
          {[0, 25, 50, 75, 100].map(val => {
            const y = yAcc(val);
            return (
              <g key={val}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="currentColor"
                  strokeDasharray="3 4"
                  className="text-slate-200 dark:text-slate-700/70"
                />
                {effectiveMetric !== 'speed' && (
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-400 dark:fill-slate-500 text-[10px] font-bold"
                  >
                    {val}%
                  </text>
                )}
                {hasSpeedData && effectiveMetric !== 'accuracy' && (
                  <text
                    x={effectiveMetric === 'speed' ? padL - 8 : width - padR + 8}
                    y={y + 4}
                    textAnchor={effectiveMetric === 'speed' ? 'end' : 'start'}
                    className="fill-amber-500/80 dark:fill-amber-400/80 text-[10px] font-bold"
                  >
                    {Math.round((val / 100) * maxSpeedSec)}s
                  </text>
                )}
              </g>
            );
          })}

          {/* Accuracy area & lines */}
          {effectiveMetric !== 'speed' && (
            <>
              {accAreaPath && <path d={accAreaPath} fill={`url(#${gradAccId})`} />}
              {points.length >= 3 && (
                <path
                  d={rollingPath}
                  fill="none"
                  stroke="#818cf8"
                  strokeWidth="1.75"
                  strokeDasharray="5 4"
                  opacity="0.7"
                />
              )}
              <path
                d={accLinePath}
                fill="none"
                stroke="#6366f1"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}

          {/* Speed area & line */}
          {hasSpeedData && effectiveMetric !== 'accuracy' && spdCoords.length > 0 && (
            <>
              {effectiveMetric === 'speed' && spdAreaPath && (
                <path d={spdAreaPath} fill={`url(#${gradSpdId})`} />
              )}
              <path
                d={spdLinePath}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}

          {/* Hover vertical guide */}
          {hoveredIdx !== null && (
            <line
              x1={xFor(hoveredIdx)}
              y1={padT}
              x2={xFor(hoveredIdx)}
              y2={padT + plotH}
              stroke="#94a3b8"
              strokeWidth="1"
              strokeDasharray="3 3"
              opacity="0.6"
            />
          )}

          {/* Interactive Points */}
          {points.map((p, i) => {
            const cx = xFor(i);
            const cyAcc = yAcc(p.accuracy);
            const cySpd =
              p.avgResponseTimeSec !== null ? ySpd(p.avgResponseTimeSec) : null;
            const isHovered = hoveredIdx === i;

            return (
              <g
                key={p.sessionId}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                onFocus={() => setHoveredIdx(i)}
                onBlur={() => setHoveredIdx(null)}
                tabIndex={0}
                aria-label={`${p.label}: ${p.accuracy}% accuracy${
                  p.avgResponseTimeSec !== null ? `, ${p.avgResponseTimeSec}s average time` : ''
                }`}
              >
                {/* Hit target column */}
                <rect
                  x={cx - Math.max(10, plotW / Math.max(points.length * 2, 2))}
                  y={padT}
                  width={Math.max(20, plotW / Math.max(points.length, 1))}
                  height={plotH}
                  fill="transparent"
                />
                {effectiveMetric !== 'speed' && (
                  <circle
                    cx={cx}
                    cy={cyAcc}
                    r={isHovered ? 6 : 4}
                    className="fill-indigo-600 dark:fill-indigo-400 stroke-white dark:stroke-slate-900 transition-all duration-150"
                    strokeWidth="2"
                  />
                )}
                {hasSpeedData && effectiveMetric !== 'accuracy' && cySpd !== null && (
                  <circle
                    cx={cx}
                    cy={cySpd}
                    r={isHovered ? 5.5 : 3.5}
                    className="fill-amber-500 dark:fill-amber-400 stroke-white dark:stroke-slate-900 transition-all duration-150"
                    strokeWidth="2"
                  />
                )}
              </g>
            );
          })}

          {/* X-axis edge dates */}
          <text
            x={padL}
            y={height - 6}
            textAnchor="start"
            className="fill-slate-400 dark:fill-slate-500 text-[10px] font-bold"
          >
            {new Date(points[0].completedAt).toLocaleDateString()}
          </text>
          {points.length > 1 && (
            <text
              x={width - padR}
              y={height - 6}
              textAnchor="end"
              className="fill-slate-400 dark:fill-slate-500 text-[10px] font-bold"
            >
              {new Date(points[points.length - 1].completedAt).toLocaleDateString()}
            </text>
          )}
        </svg>
      </div>

      <div className="flex flex-wrap items-center gap-4 mt-2 text-[11px] font-bold text-slate-500 dark:text-slate-400">
        {effectiveMetric !== 'speed' && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-1 rounded-full bg-indigo-500 inline-block" /> Accuracy (%)
          </span>
        )}
        {effectiveMetric !== 'speed' && points.length >= 3 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t-2 border-dashed border-indigo-400 inline-block" />{' '}
            3-Session Trend
          </span>
        )}
        {hasSpeedData && effectiveMetric !== 'accuracy' && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-1 rounded-full bg-amber-500 inline-block" /> Avg Response Time (s)
          </span>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. OutcomeDonutChart — Interactive Attempt Breakdown Ring
 * ============================================================================ */
interface OutcomeDonutChartProps {
  counts: FeedbackCounts;
}

const OUTCOME_META = [
  { key: 'correct', label: 'Perfect', color: '#10b981', badge: 'bg-emerald-500' },
  { key: 'assisted', label: 'Assisted', color: '#f59e0b', badge: 'bg-amber-500' },
  { key: 'incorrect', label: 'Mistake', color: '#f43f5e', badge: 'bg-rose-500' },
  { key: 'timeout', label: 'Timeout', color: '#8b5cf6', badge: 'bg-violet-500' },
] as const;

export const OutcomeDonutChart: React.FC<OutcomeDonutChartProps> = ({ counts }) => {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const total = counts.correct + counts.assisted + counts.incorrect + counts.timeout;

  if (total === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-slate-400 dark:text-slate-500 text-xs font-bold">
        No attempts yet
      </div>
    );
  }

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  const segments = OUTCOME_META.map(meta => {
    const value = counts[meta.key];
    const pct = total > 0 ? Math.round((value / total) * 100) : 0;
    const length = (value / total) * circumference;
    const seg = { ...meta, value, pct, length, offset };
    offset += length;
    return seg;
  });

  const active = segments.find(s => s.key === hoveredKey);

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative w-36 h-36 shrink-0">
        <svg
          viewBox="0 0 140 140"
          role="img"
          aria-label="Attempt outcome breakdown chart"
          className="w-full h-full -rotate-90"
        >
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="18"
            className="text-slate-200/70 dark:text-slate-800"
          />
          {segments.map(seg =>
            seg.value > 0 ? (
              <circle
                key={seg.key}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={hoveredKey === seg.key ? 22 : 18}
                strokeDasharray={`${seg.length} ${circumference}`}
                strokeDashoffset={-seg.offset}
                className="transition-all duration-200 cursor-pointer"
                onMouseEnter={() => setHoveredKey(seg.key)}
                onMouseLeave={() => setHoveredKey(null)}
              />
            ) : null
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
          <span className="text-2xl font-black text-slate-800 dark:text-white leading-none">
            {active ? `${active.pct}%` : total}
          </span>
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500 mt-1">
            {active ? active.label : 'Attempts'}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full grid grid-cols-2 gap-2">
        {segments.map(seg => (
          <div
            key={seg.key}
            onMouseEnter={() => setHoveredKey(seg.key)}
            onMouseLeave={() => setHoveredKey(null)}
            className={`p-2.5 rounded-xl border transition-all cursor-default ${
              hoveredKey === seg.key
                ? 'bg-white dark:bg-slate-800 border-indigo-400/70 shadow-sm scale-[1.02]'
                : 'bg-slate-50/80 dark:bg-slate-900/50 border-slate-200/80 dark:border-slate-700/60'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-slate-500 dark:text-slate-400">
              <span className={`w-2.5 h-2.5 rounded-full ${seg.badge}`} />
              <span>{seg.label}</span>
            </div>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-lg font-black text-slate-800 dark:text-white">
                {seg.value}
              </span>
              <span className="text-xs font-bold text-slate-400">{seg.pct}%</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. ResponseTimeHistogram — Speed Distribution colored by Accuracy
 * ============================================================================ */
interface ResponseTimeHistogramProps {
  buckets: ResponseTimeBucket[];
}

export const ResponseTimeHistogram: React.FC<ResponseTimeHistogramProps> = ({ buckets }) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const total = buckets.reduce((sum, b) => sum + b.count, 0);
  const maxCount = Math.max(1, ...buckets.map(b => b.count));

  if (total === 0) {
    return (
      <div className="h-44 flex flex-col items-center justify-center text-center text-slate-400 dark:text-slate-500 text-xs font-bold">
        <i className="fas fa-stopwatch text-2xl mb-1.5 opacity-50" />
        <p>Response time data appears as you practice.</p>
      </div>
    );
  }

  const active = buckets.find(b => b.id === hoveredId);

  const barTone = (acc: number, count: number) => {
    if (count === 0) return 'bg-slate-200 dark:bg-slate-800';
    if (acc >= 85) return 'bg-gradient-to-t from-emerald-600 to-emerald-400';
    if (acc >= 65) return 'bg-gradient-to-t from-amber-500 to-amber-400';
    return 'bg-gradient-to-t from-rose-600 to-rose-400';
  };

  return (
    <div>
      <div className="min-h-[24px] mb-2 flex items-center justify-between text-xs font-bold">
        {active ? (
          <span className="text-slate-600 dark:text-slate-300 animate-fade-in">
            Bucket <strong className="text-indigo-500">{active.label}</strong>: {active.count}{' '}
            {active.count === 1 ? 'word' : 'words'} •{' '}
            <strong
              className={
                active.accuracy >= 85
                  ? 'text-emerald-500'
                  : active.accuracy >= 65
                    ? 'text-amber-500'
                    : 'text-rose-500'
              }
            >
              {active.accuracy}% accuracy
            </strong>
          </span>
        ) : (
          <span className="text-slate-400 dark:text-slate-500">
            Hover a speed bar to inspect accuracy by pace
          </span>
        )}
      </div>

      <div className="grid grid-cols-5 gap-2.5 items-end h-36 pt-4">
        {buckets.map(bucket => {
          const heightPct = bucket.count > 0 ? Math.max(12, Math.round((bucket.count / maxCount) * 100)) : 4;
          const isHovered = hoveredId === bucket.id;
          return (
            <div
              key={bucket.id}
              onMouseEnter={() => setHoveredId(bucket.id)}
              onMouseLeave={() => setHoveredId(null)}
              className="flex flex-col items-center h-full justify-end group cursor-pointer"
            >
              <span
                className={`text-[10px] font-black mb-1 transition-opacity ${
                  bucket.count > 0
                    ? 'text-slate-600 dark:text-slate-300'
                    : 'text-slate-300 dark:text-slate-600'
                }`}
              >
                {bucket.count > 0 ? `${bucket.accuracy}%` : '0'}
              </span>
              <div className="w-full flex-1 flex items-end justify-center">
                <div
                  style={{ height: `${heightPct}%` }}
                  className={`w-full max-w-[44px] rounded-t-xl transition-all duration-300 ${barTone(
                    bucket.accuracy,
                    bucket.count
                  )} ${isHovered ? 'scale-x-105 brightness-110 shadow-md' : ''}`}
                />
              </div>
              <span className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 mt-1.5 whitespace-nowrap">
                {bucket.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. ReinforcementMatrix — Accuracy vs Response Time Scatter Plot
 * ============================================================================ */
interface ReinforcementMatrixProps {
  words: WordPerformanceStat[];
  flaggedSet: Set<string>;
  onToggleFlag: (word: string) => void;
}

export const ReinforcementMatrix: React.FC<ReinforcementMatrixProps> = ({
  words,
  flaggedSet,
  onToggleFlag,
}) => {
  const timedWords = words.filter(w => w.avgResponseTimeMs !== null).slice(0, 40);
  const [selectedWord, setSelectedWord] = useState<WordPerformanceStat | null>(null);

  if (timedWords.length === 0) {
    return (
      <div className="h-52 flex flex-col items-center justify-center text-center text-slate-400 dark:text-slate-500 text-xs font-bold">
        <i className="fas fa-crosshairs text-2xl mb-1.5 opacity-50" />
        <p>Practice words to map your speed vs. accuracy quadrants.</p>
      </div>
    );
  }

  const width = 560;
  const height = 220;
  const padL = 38;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxSec = Math.max(
    8,
    Math.ceil(
      Math.max(...timedWords.map(w => (w.avgResponseTimeMs ?? 0) / 1000)) * 1.15
    )
  );
  const midSec = maxSec / 2;
  const midAcc = 75;

  const xFor = (ms: number) => padL + Math.min(1, ms / 1000 / maxSec) * plotW;
  const yFor = (acc: number) => padT + plotH - (Math.max(0, Math.min(100, acc)) / 100) * plotH;

  const midX = xFor(midSec * 1000);
  const midY = yFor(midAcc);

  const active = selectedWord ?? timedWords[0];
  const isFlagged = active ? flaggedSet.has(active.normalized) : false;

  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Accuracy versus response time scatter matrix"
        className="w-full h-auto overflow-visible select-none"
      >
        {/* Quadrant shading */}
        <rect
          x={padL}
          y={padT}
          width={midX - padL}
          height={midY - padT}
          className="fill-emerald-500/5"
        />
        <rect
          x={midX}
          y={midY}
          width={padL + plotW - midX}
          height={padT + plotH - midY}
          className="fill-rose-500/10"
        />
        <rect
          x={padL}
          y={midY}
          width={midX - padL}
          height={padT + plotH - midY}
          className="fill-amber-500/5"
        />

        {/* Border and quadrant dividers */}
        <rect
          x={padL}
          y={padT}
          width={plotW}
          height={plotH}
          rx="8"
          fill="none"
          stroke="currentColor"
          className="text-slate-200 dark:text-slate-700"
        />
        <line
          x1={midX}
          y1={padT}
          x2={midX}
          y2={padT + plotH}
          stroke="currentColor"
          strokeDasharray="4 4"
          className="text-slate-300 dark:text-slate-600"
        />
        <line
          x1={padL}
          y1={midY}
          x2={padL + plotW}
          y2={midY}
          stroke="currentColor"
          strokeDasharray="4 4"
          className="text-slate-300 dark:text-slate-600"
        />

        {/* Quadrant labels */}
        <text
          x={padL + 8}
          y={padT + 14}
          className="fill-emerald-600/80 dark:fill-emerald-400/80 text-[10px] font-black uppercase"
        >
          Mastered
        </text>
        <text
          x={padL + plotW - 8}
          y={padT + 14}
          textAnchor="end"
          className="fill-sky-600/80 dark:fill-sky-400/80 text-[10px] font-black uppercase"
        >
          Careful
        </text>
        <text
          x={padL + 8}
          y={padT + plotH - 8}
          className="fill-amber-600/80 dark:fill-amber-400/80 text-[10px] font-black uppercase"
        >
          Rushing
        </text>
        <text
          x={padL + plotW - 8}
          y={padT + plotH - 8}
          textAnchor="end"
          className="fill-rose-600/80 dark:fill-rose-400/80 text-[10px] font-black uppercase"
        >
          Needs Focus
        </text>

        {/* Y axis labels */}
        {[0, 50, 100].map(v => (
          <text
            key={v}
            x={padL - 8}
            y={yFor(v) + 4}
            textAnchor="end"
            className="fill-slate-400 dark:fill-slate-500 text-[10px] font-bold"
          >
            {v}%
          </text>
        ))}

        {/* X axis labels */}
        <text
          x={padL}
          y={height - 6}
          className="fill-slate-400 dark:fill-slate-500 text-[10px] font-bold"
        >
          0s (Fast)
        </text>
        <text
          x={padL + plotW}
          y={height - 6}
          textAnchor="end"
          className="fill-slate-400 dark:fill-slate-500 text-[10px] font-bold"
        >
          {maxSec}s (Slow)
        </text>

        {/* Word Dots */}
        {timedWords.map(w => {
          const cx = xFor(w.avgResponseTimeMs ?? 0);
          const cy = yFor(w.accuracy);
          const isSelected = active?.normalized === w.normalized;
          const wordFlagged = flaggedSet.has(w.normalized);
          const fill =
            w.accuracy >= 85
              ? '#10b981'
              : w.accuracy >= 65
                ? '#f59e0b'
                : '#f43f5e';

          return (
            <circle
              key={w.normalized}
              cx={cx}
              cy={cy}
              r={isSelected ? 7.5 : Math.min(6.5, 4 + w.attempts * 0.4)}
              fill={fill}
              stroke={wordFlagged ? '#f59e0b' : '#ffffff'}
              strokeWidth={isSelected || wordFlagged ? 2.5 : 1.5}
              opacity={isSelected ? 1 : 0.85}
              className="cursor-pointer transition-all duration-150"
              onMouseEnter={() => setSelectedWord(w)}
              onClick={() => setSelectedWord(w)}
            />
          );
        })}
      </svg>

      {active && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700/70">
          <div className="flex items-center gap-2.5 flex-wrap text-xs">
            <span className="font-black text-sm text-slate-800 dark:text-white">
              {active.word}
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-extrabold">
              {active.accuracy}% acc
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-300 font-extrabold">
              {formatDurationMs(active.avgResponseTimeMs)} avg
            </span>
            <span className="text-slate-400 font-bold">
              {active.attempts} {active.attempts === 1 ? 'try' : 'tries'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onToggleFlag(active.word)}
            className={`px-2.5 py-1 rounded-lg text-xs font-extrabold transition-all flex items-center gap-1.5 ${
              isFlagged
                ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-400/50'
                : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-amber-500/15 hover:text-amber-600'
            }`}
          >
            <i className={`fas fa-flag ${isFlagged ? 'text-amber-500' : ''}`} />
            {isFlagged ? 'Flagged' : 'Flag'}
          </button>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 5. ComplexityBreakdownBars — Accuracy by Word Length & Special Characters
 * ============================================================================ */
interface ComplexityBreakdownBarsProps {
  items: CategoryBreakdownItem[];
}

export const ComplexityBreakdownBars: React.FC<ComplexityBreakdownBarsProps> = ({ items }) => {
  if (items.length === 0) {
    return (
      <div className="py-8 text-center text-xs font-bold text-slate-400 dark:text-slate-500">
        No category data yet
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {items.map(item => {
        const barColor =
          item.accuracy >= 85
            ? 'from-emerald-500 to-teal-400'
            : item.accuracy >= 65
              ? 'from-amber-500 to-yellow-400'
              : 'from-rose-500 to-pink-500';
        return (
          <div key={item.id}>
            <div className="flex items-center justify-between text-xs font-bold mb-1">
              <span className="text-slate-700 dark:text-slate-200">{item.label}</span>
              <span className="text-slate-500 dark:text-slate-400">
                <strong className="text-slate-800 dark:text-white">{item.accuracy}%</strong> •{' '}
                {formatDurationMs(item.avgResponseTimeMs)} ({item.attempts})
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
              <div
                style={{ width: `${Math.max(4, item.accuracy)}%` }}
                className={`h-full rounded-full bg-gradient-to-r ${barColor} transition-all duration-500`}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

/* ============================================================================
 * 6. MiniOutcomeBar — Compact stacked bar for SummaryView
 * ============================================================================ */
export const MiniOutcomeBar: React.FC<{ counts: FeedbackCounts }> = ({ counts }) => {
  const total = counts.correct + counts.assisted + counts.incorrect + counts.timeout;
  if (total === 0) return null;

  const items = [
    { key: 'correct', label: 'Perfect', count: counts.correct, cls: 'bg-emerald-500' },
    { key: 'assisted', label: 'Assisted', count: counts.assisted, cls: 'bg-amber-400' },
    { key: 'incorrect', label: 'Mistake', count: counts.incorrect, cls: 'bg-rose-500' },
    { key: 'timeout', label: 'Timeout', count: counts.timeout, cls: 'bg-violet-500' },
  ].filter(i => i.count > 0);

  return (
    <div className="w-full">
      <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-200 dark:bg-slate-800">
        {items.map(item => (
          <div
            key={item.key}
            style={{ width: `${(item.count / total) * 100}%` }}
            title={`${item.label}: ${item.count}`}
            className={`${item.cls} transition-all duration-500`}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 mt-2 text-[11px] font-extrabold text-slate-500 dark:text-slate-400">
        {items.map(item => (
          <span key={item.key} className="inline-flex items-center gap-1">
            <span className={`w-2 h-2 rounded-full ${item.cls}`} />
            {item.label}: {item.count}
          </span>
        ))}
      </div>
    </div>
  );
};
