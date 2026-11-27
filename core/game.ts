import type {
  AppConfig,
  GameState,
  FeedbackStatus,
  PlaylistProgressSnapshot,
  SessionSource,
  WordHistory,
} from '../types';

export const initialGame: GameState = {
  view: 'setup',
  allWords: [],
  bag: [],
  history: [],
  currentWord: '',
  streak: 0,
  maxStreak: 0,
  customDefs: {},
  isLuckySession: false,
  feedback: 'idle',
  answer: '',
  hintUsed: false,
  turn: 0,
};

export const createSessionId = () =>
  `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

export const normalizeAnswer = (word: string) =>
  word
    .normalize('NFC')
    .trim()
    .replace(/[\u2019\u2018\u02BC]/g, "'")
    .replace(/\s+/g, ' ')
    .toLowerCase();

export function parseWords(raw: string): string[] {
  const words = raw
    .split(/[\n,]+/)
    .map(w => w.normalize('NFC').trim().replace(/\s+/g, ' '))
    .filter(Boolean);

  const invalid = words.find(
    w => w.length > 100 || !/^[\p{L}\p{M}]+(?:[ '\u2019\u2018-][\p{L}\p{M}]+)*$/u.test(w)
  );
  if (invalid) {
    throw new Error(
      `Please check this entry: “${invalid.slice(0, 50)}”. Use letters, spaces, apostrophes or hyphens; separate entries with commas or new lines.`
    );
  }

  const seen = new Set<string>();
  return words.filter(w => {
    const key = normalizeAnswer(w);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function orderWords(words: string[], order: AppConfig['wordOrder'] = 'random'): string[] {
  const copy = [...words];
  if (order === 'random') {
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
  } else if (order === 'alphabetical') {
    copy.sort((a, b) => a.localeCompare(b));
  } else if (order === 'inverted') {
    copy.reverse();
  }
  return copy;
}

export function calculateAccuracy(history: WordHistory[]): number {
  if (history.length === 0) return 0;
  const score = history.reduce((sum, h) => {
    if (h.status === 'assisted') return sum + 0.5;
    return sum + (h.correct ? 1 : 0);
  }, 0);
  return Math.round((score / history.length) * 100);
}

export const mistakesFrom = (history: WordHistory[]) => [
  ...new Set(history.filter(h => !h.correct || h.status === 'assisted').map(h => h.word)),
];

export const canResume = (s: GameState) =>
  s.view !== 'summary' && !!(s.currentWord || s.bag.length);

export type GameAction =
  | { type: 'start'; words: string[]; lucky: boolean; source?: SessionSource; sessionId?: string }
  | { type: 'restore'; state: GameState }
  | { type: 'resume' | 'exit' | 'finish' | 'hint' }
  | {
      type: 'answer';
      answer: string;
      timeout: boolean;
      timestamp: number;
      turn: number;
      responseTimeMs?: number;
    }
  | { type: 'next'; loop: boolean; turn: number }
  | { type: 'definition'; word: string; definition: string };

export function gameReducer(s: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'restore':
      return action.state;
    case 'start': {
      if (!action.words.length) return s;
      const source: SessionSource =
        action.source ??
        (action.lucky ? { type: 'lucky', label: "I'm Feeling Lucky" } : { type: 'quick' });
      return {
        ...initialGame,
        customDefs: s.customDefs,
        view: 'game',
        allWords: [...action.words],
        currentWord: action.words[0],
        bag: action.words.slice(1),
        isLuckySession: action.lucky,
        source,
        sessionId: action.sessionId || createSessionId(),
        turn: s.turn + 1,
      };
    }
    case 'resume':
      return canResume(s) ? { ...s, view: 'game' } : s;
    case 'exit':
      return { ...s, view: 'setup' };
    case 'finish':
      return { ...s, view: 'summary', currentWord: '', bag: [] };
    case 'definition': {
      if (!action.word || action.word === '__proto__' || action.word === 'prototype') return s;
      const trimmed = action.definition.trim();
      const customDefs = { ...s.customDefs };
      if (trimmed) {
        customDefs[action.word] = trimmed;
      } else {
        delete customDefs[action.word];
      }
      return { ...s, customDefs };
    }
    case 'hint':
      return s.feedback === 'idle' ? { ...s, hintUsed: true, streak: 0 } : s;
    case 'answer': {
      if (s.view !== 'game' || !s.currentWord || s.feedback !== 'idle' || action.turn !== s.turn) {
        return s;
      }
      if (!action.timeout && !action.answer.trim()) return s;
      const correct =
        !action.timeout && normalizeAnswer(action.answer) === normalizeAnswer(s.currentWord);
      const status: FeedbackStatus = action.timeout
        ? 'timeout'
        : correct
          ? s.hintUsed
            ? 'assisted'
            : 'correct'
          : 'incorrect';
      const bag = [...s.bag];
      if (status !== 'correct') {
        bag.splice(Math.min(bag.length, 3), 0, s.currentWord);
      }
      const streak = status === 'correct' ? s.streak + 1 : 0;
      const responseTimeMs =
        typeof action.responseTimeMs === 'number' &&
        Number.isFinite(action.responseTimeMs) &&
        action.responseTimeMs >= 0
          ? Math.round(action.responseTimeMs)
          : undefined;
      return {
        ...s,
        bag,
        streak,
        maxStreak: Math.max(streak, s.maxStreak),
        feedback: status,
        answer: action.answer,
        history: [
          ...s.history,
          {
            word: s.currentWord,
            correct,
            status,
            timestamp: action.timestamp,
            ...(responseTimeMs !== undefined ? { responseTimeMs } : {}),
          },
        ],
      };
    }
    case 'next': {
      if (s.feedback === 'idle' || action.turn !== s.turn) return s;
      let bag = s.bag.length ? [...s.bag] : action.loop ? [...s.allWords] : [];

      // Avoid immediate back-to-back repetition in Infinite Loop when multiple words exist
      if (action.loop && bag.length > 0 && bag[0] === s.currentWord && s.allWords.length > 1) {
        const rest = bag.length > 1 ? bag.slice(1) : s.allWords.filter(w => w !== s.currentWord);
        bag = [...rest.slice(0, 3), s.currentWord, ...rest.slice(3)];
      }

      if (!bag.length) return { ...s, view: 'summary', currentWord: '', bag: [] };
      return {
        ...s,
        currentWord: bag[0],
        bag: bag.slice(1),
        feedback: 'idle',
        answer: '',
        hintUsed: false,
        turn: s.turn + 1,
      };
    }
  }
}

const VALID_STATUSES: FeedbackStatus[] = ['idle', 'correct', 'assisted', 'incorrect', 'timeout'];

export const validWordsArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every(w => typeof w === 'string' && !!w.trim());

export function sanitizeWordHistory(value: unknown): WordHistory[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      h =>
        h &&
        typeof h === 'object' &&
        typeof (h as WordHistory).word === 'string' &&
        !!(h as WordHistory).word.trim() &&
        typeof (h as WordHistory).correct === 'boolean' &&
        Number.isFinite((h as WordHistory).timestamp)
    )
    .map(raw => {
      const h = raw as WordHistory;
      const entry: WordHistory = {
        word: h.word,
        correct: h.correct,
        timestamp: h.timestamp,
      };
      if (h.status && VALID_STATUSES.includes(h.status)) {
        entry.status = h.status;
      }
      if (
        typeof h.responseTimeMs === 'number' &&
        Number.isFinite(h.responseTimeMs) &&
        h.responseTimeMs >= 0
      ) {
        entry.responseTimeMs = Math.round(h.responseTimeMs);
      }
      return entry;
    });
}

export function sanitizeSessionSource(value: unknown): SessionSource | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const s = value as Record<string, unknown>;
  if (s.type === 'quick') {
    return typeof s.label === 'string' ? { type: 'quick', label: s.label } : { type: 'quick' };
  }
  if (s.type === 'playlist' && typeof s.playlistId === 'string' && typeof s.label === 'string') {
    return { type: 'playlist', playlistId: s.playlistId, label: s.label };
  }
  if (
    (s.type === 'flags' || s.type === 'mistakes' || s.type === 'lucky') &&
    typeof s.label === 'string'
  ) {
    return { type: s.type, label: s.label };
  }
  return undefined;
}

export function restoreGame(value: unknown): GameState {
  if (!value || typeof value !== 'object') return initialGame;
  const p = value as Partial<GameState>;
  if (
    !validWordsArray(p.allWords) ||
    !p.allWords.length ||
    !validWordsArray(p.bag) ||
    p.view === 'summary'
  ) {
    return initialGame;
  }
  const bag = [...p.bag];
  const currentWord =
    typeof p.currentWord === 'string' && p.currentWord.trim()
      ? p.currentWord.trim()
      : bag.shift() || '';
  if (!currentWord && !bag.length) return initialGame;
  const feedback = p.feedback && VALID_STATUSES.includes(p.feedback) ? p.feedback : 'idle';
  const source = sanitizeSessionSource(p.source);
  return {
    ...initialGame,
    allWords: p.allWords,
    bag,
    currentWord,
    feedback,
    answer: typeof p.answer === 'string' ? p.answer : '',
    hintUsed: p.hintUsed === true,
    history: sanitizeWordHistory(p.history),
    streak: Number.isFinite(p.streak) && p.streak! >= 0 ? p.streak! : 0,
    maxStreak: Number.isFinite(p.maxStreak) && p.maxStreak! >= 0 ? p.maxStreak! : 0,
    turn: Number.isFinite(p.turn) && p.turn! >= 0 ? p.turn! : 0,
    ...(source ? { source } : {}),
    ...(typeof p.sessionId === 'string' && p.sessionId.trim() ? { sessionId: p.sessionId } : {}),
  };
}

export function extractProgressSnapshot(
  state: GameState,
  updatedAt = Date.now()
): PlaylistProgressSnapshot | null {
  if (!canResume(state) || !state.allWords.length) return null;
  return {
    allWords: [...state.allWords],
    bag: [...state.bag],
    currentWord: state.currentWord,
    history: [...state.history],
    streak: state.streak,
    maxStreak: state.maxStreak,
    feedback: state.feedback,
    answer: state.answer,
    hintUsed: state.hintUsed,
    turn: state.turn,
    sessionId: state.sessionId,
    updatedAt,
  };
}

export function restoreProgressSnapshot(value: unknown): PlaylistProgressSnapshot | null {
  if (!value || typeof value !== 'object') return null;
  const restored = restoreGame({ ...(value as Record<string, unknown>), view: 'setup' });
  if (!canResume(restored)) return null;
  const raw = value as Partial<PlaylistProgressSnapshot>;
  return {
    allWords: restored.allWords,
    bag: restored.bag,
    currentWord: restored.currentWord,
    history: restored.history,
    streak: restored.streak,
    maxStreak: restored.maxStreak,
    feedback: restored.feedback,
    answer: restored.answer,
    hintUsed: restored.hintUsed,
    turn: restored.turn,
    sessionId: restored.sessionId,
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt! : Date.now(),
  };
}

export function stateFromProgressSnapshot(
  snapshot: PlaylistProgressSnapshot,
  customDefs: Record<string, string>,
  source: SessionSource
): GameState {
  return {
    ...initialGame,
    customDefs,
    view: 'game',
    allWords: [...snapshot.allWords],
    bag: [...snapshot.bag],
    currentWord: snapshot.currentWord,
    history: [...snapshot.history],
    streak: snapshot.streak,
    maxStreak: snapshot.maxStreak,
    feedback: snapshot.feedback,
    answer: snapshot.answer,
    hintUsed: snapshot.hintUsed,
    turn: snapshot.turn,
    source,
    sessionId: snapshot.sessionId || createSessionId(),
    isLuckySession: false,
  };
}

export function reconcileProgressWithWords(
  snapshot: PlaylistProgressSnapshot | null | undefined,
  updatedWords: string[],
  now = Date.now()
): PlaylistProgressSnapshot | null {
  if (!snapshot || !updatedWords.length) return null;
  const updatedByNorm = new Map<string, string>();
  for (const w of updatedWords) {
    updatedByNorm.set(normalizeAnswer(w), w);
  }

  const prevAllNorms = new Set(snapshot.allWords.map(normalizeAnswer));
  const newWords = updatedWords.filter(w => !prevAllNorms.has(normalizeAnswer(w)));

  const filteredBag = snapshot.bag
    .map(w => updatedByNorm.get(normalizeAnswer(w)))
    .filter((w): w is string => !!w);

  let currentWord = updatedByNorm.get(normalizeAnswer(snapshot.currentWord)) || '';
  let feedback = snapshot.feedback;
  let answer = snapshot.answer;
  let hintUsed = snapshot.hintUsed;
  const bag = [...filteredBag, ...newWords];

  if (!currentWord) {
    currentWord = bag.shift() || '';
    feedback = 'idle';
    answer = '';
    hintUsed = false;
  }

  if (!currentWord && !bag.length) return null;

  return {
    ...snapshot,
    allWords: [...updatedWords],
    bag,
    currentWord,
    feedback,
    answer,
    hintUsed,
    updatedAt: now,
  };
}

export function getProgressCounts(snapshot: PlaylistProgressSnapshot | null | undefined): {
  completed: number;
  total: number;
  percent: number;
} {
  if (!snapshot || !snapshot.allWords.length) {
    return { completed: 0, total: 0, percent: 0 };
  }
  const total = snapshot.allWords.length;
  const remaining = snapshot.bag.length + (snapshot.currentWord && snapshot.feedback === 'idle' ? 1 : 0);
  const completed = Math.max(0, Math.min(total, total - remaining));
  const percent = Math.round((completed / total) * 100);
  return { completed, total, percent };
}