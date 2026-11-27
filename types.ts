export type FeedbackStatus = 'idle' | 'correct' | 'incorrect' | 'assisted' | 'timeout';

export type PlaylistColor = 'indigo' | 'amber' | 'emerald' | 'rose' | 'sky' | 'violet';

export type AppTab = 'practice' | 'playlists' | 'flags' | 'stats';

export type SessionSource =
  | { type: 'quick'; label?: string }
  | { type: 'playlist'; playlistId: string; label: string }
  | { type: 'flags'; label: string }
  | { type: 'mistakes'; label: string }
  | { type: 'lucky'; label: string };

export interface WordHistory {
  word: string;
  correct: boolean;
  status?: FeedbackStatus;
  timestamp: number;
  responseTimeMs?: number;
}

export interface AppConfig {
  timerEnabled: boolean;
  timerDuration?: number;
  loopEnabled: boolean;
  elevenLabsKey: string;
  voiceId: string;
  language: 'en-US' | 'es-ES' | 'fr-FR' | 'de-DE';
  wordOrder: 'random' | 'alphabetical' | 'inverted' | 'normal';
}

export interface StoredSession {
  id: string; // timestamp
  date: number;
  words: string[];
  label?: string; // e.g. "10 words"
}

export interface PlaylistProgressSnapshot {
  allWords: string[];
  bag: string[];
  currentWord: string;
  history: WordHistory[];
  streak: number;
  maxStreak: number;
  feedback: FeedbackStatus;
  answer: string;
  hintUsed: boolean;
  turn: number;
  sessionId?: string;
  updatedAt: number;
}

export interface StudyPlaylist {
  id: string;
  name: string;
  description?: string;
  color: PlaylistColor;
  words: string[];
  createdAt: number;
  updatedAt: number;
  lastStudiedAt?: number;
  savedProgress?: PlaylistProgressSnapshot | null;
}

export interface FlaggedWord {
  word: string;
  normalized: string;
  flaggedAt: number;
}

export interface FeedbackCounts {
  correct: number;
  assisted: number;
  incorrect: number;
  timeout: number;
}

export interface CompletedSessionRecord {
  id: string;
  completedAt: number;
  source: SessionSource;
  totalWords: number;
  attempts: number;
  accuracy: number;
  avgResponseTimeMs: number | null;
  medianResponseTimeMs: number | null;
  maxStreak: number;
  counts: FeedbackCounts;
  history: WordHistory[];
}

export interface WordPerformanceStat {
  word: string;
  normalized: string;
  attempts: number;
  correct: number;
  assisted: number;
  incorrect: number;
  timeout: number;
  accuracy: number;
  avgResponseTimeMs: number | null;
  lastPracticedAt: number;
  reinforcementScore: number;
}

export interface GameState {
  feedback: FeedbackStatus;
  answer: string;
  hintUsed: boolean;
  turn: number;
  view: 'setup' | 'game' | 'summary';
  allWords: string[];
  bag: string[];
  history: WordHistory[];
  currentWord: string;
  streak: number;
  maxStreak: number;
  customDefs: Record<string, string>;
  isLuckySession?: boolean;
  source?: SessionSource;
  sessionId?: string;
}

export interface DictionaryEntry {
  word: string;
  meanings: {
    partOfSpeech: string;
    definitions: {
      definition: string;
      example?: string;
    }[];
  }[];
}