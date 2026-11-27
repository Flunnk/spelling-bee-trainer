import { useState, useEffect, useReducer, useRef, useMemo, useCallback } from 'react';
import type {
  AppConfig,
  CompletedSessionRecord,
  FlaggedWord,
  GameState,
  PlaylistColor,
  PlaylistProgressSnapshot,
  SessionSource,
  StoredSession,
  StudyPlaylist,
} from '../types';
import {
  gameReducer,
  initialGame,
  restoreGame,
  canResume,
  mistakesFrom,
  normalizeAnswer,
  orderWords,
  extractProgressSnapshot,
  restoreProgressSnapshot,
  stateFromProgressSnapshot,
  reconcileProgressWithWords,
  sanitizeWordHistory,
  sanitizeSessionSource,
  validWordsArray,
} from '../core/game';
import { buildCompletedSessionRecord, countFeedbackStatuses } from '../core/analytics';
import { AudioService } from '../services/audioService';

export const DEFAULT_CONFIG: AppConfig = {
  timerEnabled: false,
  timerDuration: 30,
  loopEnabled: false,
  elevenLabsKey: '',
  voiceId: 'browser',
  wordOrder: 'random',
  language: 'en-US',
};

const VALID_PLAYLIST_COLORS: PlaylistColor[] = [
  'indigo',
  'amber',
  'emerald',
  'rose',
  'sky',
  'violet',
];

const MAX_SESSION_HISTORY = 100;

const canonicalWordListKey = (words: string[]) =>
  JSON.stringify([...words].map(normalizeAnswer).sort());

const createId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const deduplicateWords = (words: string[]): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of words) {
    const cleaned = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
    if (!cleaned) continue;
    const norm = normalizeAnswer(cleaned);
    if (seen.has(norm)) continue;
    seen.add(norm);
    result.push(cleaned);
  }
  return result;
};

function sanitizePlaylists(raw: unknown): StudyPlaylist[] {
  if (!Array.isArray(raw)) return [];
  const result: StudyPlaylist[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Partial<StudyPlaylist>;
    if (
      typeof p.id !== 'string' ||
      !p.id.trim() ||
      typeof p.name !== 'string' ||
      !p.name.trim() ||
      !validWordsArray(p.words)
    ) {
      continue;
    }
    const words = deduplicateWords(p.words);
    const color =
      p.color && VALID_PLAYLIST_COLORS.includes(p.color) ? p.color : 'indigo';
    const createdAt = Number.isFinite(p.createdAt) ? p.createdAt! : Date.now();
    const updatedAt = Number.isFinite(p.updatedAt) ? p.updatedAt! : createdAt;
    const savedProgress = p.savedProgress ? restoreProgressSnapshot(p.savedProgress) : null;
    result.push({
      id: p.id,
      name: p.name.trim(),
      ...(typeof p.description === 'string' && p.description.trim()
        ? { description: p.description.trim() }
        : {}),
      color,
      words,
      createdAt,
      updatedAt,
      ...(Number.isFinite(p.lastStudiedAt) ? { lastStudiedAt: p.lastStudiedAt } : {}),
      savedProgress: savedProgress ? reconcileProgressWithWords(savedProgress, words) : null,
    });
  }
  return result;
}

function sanitizeFlags(raw: unknown): FlaggedWord[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: FlaggedWord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const f = item as Partial<FlaggedWord>;
    if (typeof f.word !== 'string' || !f.word.trim()) continue;
    const cleaned = f.word.normalize('NFC').trim().replace(/\s+/g, ' ');
    const normalized = normalizeAnswer(cleaned);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    result.push({
      word: cleaned,
      normalized,
      flaggedAt: Number.isFinite(f.flaggedAt) ? f.flaggedAt! : Date.now(),
    });
  }
  return result;
}

function sanitizeSessionHistory(raw: unknown): CompletedSessionRecord[] {
  if (!Array.isArray(raw)) return [];
  const result: CompletedSessionRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Partial<CompletedSessionRecord>;
    if (typeof s.id !== 'string' || !s.id.trim() || !Number.isFinite(s.completedAt)) continue;
    const history = sanitizeWordHistory(s.history);
    if (!history.length) continue;
    const source = sanitizeSessionSource(s.source) ?? { type: 'quick' };
    const counts = countFeedbackStatuses(history);
    result.push({
      id: s.id,
      completedAt: s.completedAt!,
      source,
      totalWords:
        Number.isFinite(s.totalWords) && s.totalWords! > 0
          ? s.totalWords!
          : new Set(history.map(h => normalizeAnswer(h.word))).size,
      attempts: history.length,
      accuracy:
        Number.isFinite(s.accuracy) && s.accuracy! >= 0 && s.accuracy! <= 100
          ? Math.round(s.accuracy!)
          : 0,
      avgResponseTimeMs:
        typeof s.avgResponseTimeMs === 'number' && Number.isFinite(s.avgResponseTimeMs)
          ? Math.round(s.avgResponseTimeMs)
          : null,
      medianResponseTimeMs:
        typeof s.medianResponseTimeMs === 'number' && Number.isFinite(s.medianResponseTimeMs)
          ? Math.round(s.medianResponseTimeMs)
          : null,
      maxStreak: Number.isFinite(s.maxStreak) && s.maxStreak! >= 0 ? s.maxStreak! : 0,
      counts,
      history,
    });
  }
  return result.slice(0, MAX_SESSION_HISTORY);
}

export function useGameSession() {
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [gameState, dispatch] = useReducer(gameReducer, initialGame);
  const [recentSessions, setRecentSessions] = useState<StoredSession[]>([]);
  const [lastMistakes, setLastMistakes] = useState<string[]>([]);
  const [playlists, setPlaylists] = useState<StudyPlaylist[]>([]);
  const [flaggedWords, setFlaggedWords] = useState<FlaggedWord[]>([]);
  const [flagsSavedProgress, setFlagsSavedProgress] =
    useState<PlaylistProgressSnapshot | null>(null);
  const [sessionHistory, setSessionHistory] = useState<CompletedSessionRecord[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [storageError, setStorageError] = useState('');

  const savedSession = useRef<GameState>(initialGame);
  const recordedSessionIds = useRef<Set<string>>(new Set());

  const read = (key: string): unknown => {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null');
    } catch {
      setStorageError('Some saved data could not be read. Check browser storage settings.');
      return null;
    }
  };

  const write = (key: string, value: unknown) => {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch {
      setStorageError(
        'Changes could not be saved. Keep this tab open and check browser storage settings.'
      );
    }
  };

  useEffect(() => {
    const raw = read('sb_config');
    if (raw && typeof raw === 'object') {
      const c = raw as Partial<AppConfig>;
      setConfig({
        ...DEFAULT_CONFIG,
        timerEnabled: c.timerEnabled === true,
        loopEnabled: c.loopEnabled === true,
        timerDuration: Number.isFinite(c.timerDuration)
          ? Math.max(5, Math.min(300, c.timerDuration!))
          : 30,
        voiceId: typeof c.voiceId === 'string' && c.voiceId.trim() ? c.voiceId : 'browser',
        wordOrder: ['random', 'normal', 'alphabetical', 'inverted'].includes(c.wordOrder || '')
          ? c.wordOrder!
          : 'random',
        language: ['en-US', 'es-ES', 'fr-FR', 'de-DE'].includes(c.language || '')
          ? c.language!
          : 'en-US',
        elevenLabsKey: typeof c.elevenLabsKey === 'string' ? c.elevenLabsKey : '',
      });
    }
    const defs = read('custom_defs');
    const customDefs =
      defs && typeof defs === 'object' && !Array.isArray(defs)
        ? Object.fromEntries(
            Object.entries(defs).filter(
              ([k, v]) =>
                k !== '__proto__' &&
                k !== 'prototype' &&
                typeof v === 'string' &&
                !!v.trim()
            )
          )
        : {};
    const restored = { ...restoreGame(read('sb_state')), customDefs };
    savedSession.current = restored;
    dispatch({ type: 'restore', state: restored });

    const recent = read('sb_recent_sessions');
    if (Array.isArray(recent)) {
      setRecentSessions(
        recent
          .filter(
            s =>
              s &&
              typeof s.id === 'string' &&
              Number.isFinite(s.date) &&
              (s.label === undefined || typeof s.label === 'string') &&
              Array.isArray(s.words) &&
              s.words.length > 0 &&
              s.words.every((w: unknown) => typeof w === 'string' && !!w.trim())
          )
          .slice(0, 5)
      );
    }
    const mistakes = read('sb_last_mistakes');
    if (Array.isArray(mistakes)) {
      setLastMistakes(mistakes.filter((w): w is string => typeof w === 'string' && !!w.trim()));
    }

    const hydratedPlaylists = sanitizePlaylists(read('sb_playlists'));
    setPlaylists(hydratedPlaylists);

    const hydratedFlags = sanitizeFlags(read('sb_flags'));
    setFlaggedWords(hydratedFlags);

    const hydratedFlagsProgress = restoreProgressSnapshot(read('sb_flags_progress'));
    setFlagsSavedProgress(
      hydratedFlagsProgress
        ? reconcileProgressWithWords(
            hydratedFlagsProgress,
            hydratedFlags.map(f => f.word)
          )
        : null
    );

    const hydratedHistory = sanitizeSessionHistory(read('sb_session_history'));
    setSessionHistory(hydratedHistory);
    recordedSessionIds.current = new Set(hydratedHistory.map(s => s.id));

    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    write('sb_config', config);
  }, [config, hydrated]);

  useEffect(() => {
    if (hydrated) write('sb_recent_sessions', recentSessions);
  }, [recentSessions, hydrated]);

  useEffect(() => {
    if (hydrated) write('sb_last_mistakes', lastMistakes);
  }, [lastMistakes, hydrated]);

  useEffect(() => {
    if (hydrated) write('sb_playlists', playlists);
  }, [playlists, hydrated]);

  useEffect(() => {
    if (hydrated) write('sb_flags', flaggedWords);
  }, [flaggedWords, hydrated]);

  useEffect(() => {
    if (hydrated) write('sb_flags_progress', flagsSavedProgress);
  }, [flagsSavedProgress, hydrated]);

  useEffect(() => {
    if (hydrated) write('sb_session_history', sessionHistory);
  }, [sessionHistory, hydrated]);

  // Persist active session progress into its appropriate slot (sb_state, playlist.savedProgress, or sb_flags_progress)
  useEffect(() => {
    if (!hydrated) return;
    write('custom_defs', gameState.customDefs);

    if (gameState.isLuckySession) return;

    const sourceType = gameState.source?.type;

    if (sourceType === 'playlist' && gameState.source?.type === 'playlist') {
      const playlistId = gameState.source.playlistId;
      const snapshot = extractProgressSnapshot(gameState);
      setPlaylists(prev =>
        prev.map(pl => {
          if (pl.id !== playlistId) return pl;
          const nextStudiedAt =
            gameState.view === 'summary' ? Date.now() : pl.lastStudiedAt;
          return {
            ...pl,
            savedProgress: snapshot,
            ...(nextStudiedAt !== undefined ? { lastStudiedAt: nextStudiedAt } : {}),
          };
        })
      );
      return;
    }

    if (sourceType === 'flags') {
      if (gameState.source?.label === 'Flagged Words') {
        setFlagsSavedProgress(extractProgressSnapshot(gameState));
      }
      return;
    }

    // Default quick / mistakes session persists in sb_state
    savedSession.current = gameState;
    write('sb_state', canResume(gameState) ? { ...gameState, view: 'setup' } : null);
  }, [gameState, hydrated]);

  // Record completed session history & lastMistakes when entering summary view
  useEffect(() => {
    if (!hydrated) return;
    if (gameState.view === 'summary' && gameState.history.length > 0) {
      setLastMistakes(mistakesFrom(gameState.history));
      const record = buildCompletedSessionRecord(gameState, Date.now());
      if (!recordedSessionIds.current.has(record.id)) {
        recordedSessionIds.current.add(record.id);
        setSessionHistory(prev => {
          if (prev.some(s => s.id === record.id)) return prev;
          return [record, ...prev].slice(0, MAX_SESSION_HISTORY);
        });
      }
    }
  }, [gameState.view, gameState.history, gameState.sessionId, hydrated]);

  const flaggedSet = useMemo(
    () => new Set(flaggedWords.map(f => f.normalized)),
    [flaggedWords]
  );

  const restoreSavedSession = useCallback(
    () =>
      dispatch({
        type: 'restore',
        state: {
          ...(canResume(savedSession.current) ? savedSession.current : initialGame),
          customDefs: gameState.customDefs,
          view: 'setup',
          isLuckySession: false,
        },
      }),
    [gameState.customDefs]
  );

  const startSession = useCallback(
    (words: string[], lucky = false, source?: SessionSource) => {
      AudioService.resume();
      if (!words.length) return;
      const resolvedSource: SessionSource =
        source ??
        (lucky
          ? { type: 'lucky', label: "I'm Feeling Lucky" }
          : {
              type: 'quick',
              label: `${words.length} ${words.length === 1 ? 'word' : 'words'}`,
            });

      if (!lucky && resolvedSource.type === 'quick') {
        const targetKey = canonicalWordListKey(words);
        setRecentSessions(prev =>
          [
            {
              id: Date.now().toString(),
              date: Date.now(),
              words: [...words],
              label:
                resolvedSource.label ||
                `${words.length} ${words.length === 1 ? 'word' : 'words'}`,
            },
            ...prev.filter(s => canonicalWordListKey(s.words) !== targetKey),
          ].slice(0, 5)
        );
      }
      dispatch({ type: 'start', words, lucky, source: resolvedSource });
    },
    []
  );

  // --- Playlist actions ---
  const createPlaylist = useCallback(
    (input: {
      name: string;
      description?: string;
      color?: PlaylistColor;
      words: string[];
    }): StudyPlaylist => {
      const now = Date.now();
      const playlist: StudyPlaylist = {
        id: createId('pl'),
        name: input.name.trim() || 'Untitled Playlist',
        ...(input.description?.trim() ? { description: input.description.trim() } : {}),
        color:
          input.color && VALID_PLAYLIST_COLORS.includes(input.color)
            ? input.color
            : 'indigo',
        words: deduplicateWords(input.words),
        createdAt: now,
        updatedAt: now,
        savedProgress: null,
      };
      setPlaylists(prev => [playlist, ...prev]);
      return playlist;
    },
    []
  );

  const updatePlaylist = useCallback(
    (
      id: string,
      patch: {
        name?: string;
        description?: string;
        color?: PlaylistColor;
        words?: string[];
      }
    ) => {
      const now = Date.now();
      setPlaylists(prev =>
        prev.map(pl => {
          if (pl.id !== id) return pl;
          const nextWords = patch.words ? deduplicateWords(patch.words) : pl.words;
          const nextProgress = patch.words
            ? reconcileProgressWithWords(pl.savedProgress, nextWords, now)
            : pl.savedProgress;
          const nextDescription =
            patch.description !== undefined ? patch.description.trim() : pl.description;
          return {
            ...pl,
            name: patch.name !== undefined && patch.name.trim() ? patch.name.trim() : pl.name,
            ...(nextDescription ? { description: nextDescription } : { description: undefined }),
            color:
              patch.color && VALID_PLAYLIST_COLORS.includes(patch.color)
                ? patch.color
                : pl.color,
            words: nextWords,
            savedProgress: nextProgress,
            updatedAt: now,
          };
        })
      );
    },
    []
  );

  const deletePlaylist = useCallback((id: string) => {
    setPlaylists(prev => prev.filter(pl => pl.id !== id));
  }, []);

  const addWordsToPlaylist = useCallback((id: string, words: string[]) => {
    const now = Date.now();
    setPlaylists(prev =>
      prev.map(pl => {
        if (pl.id !== id) return pl;
        const merged = deduplicateWords([...pl.words, ...words]);
        return {
          ...pl,
          words: merged,
          savedProgress: reconcileProgressWithWords(pl.savedProgress, merged, now),
          updatedAt: now,
        };
      })
    );
  }, []);

  const removeWordFromPlaylist = useCallback((id: string, word: string) => {
    const now = Date.now();
    const targetNorm = normalizeAnswer(word);
    setPlaylists(prev =>
      prev.map(pl => {
        if (pl.id !== id) return pl;
        const filtered = pl.words.filter(w => normalizeAnswer(w) !== targetNorm);
        return {
          ...pl,
          words: filtered,
          savedProgress: reconcileProgressWithWords(pl.savedProgress, filtered, now),
          updatedAt: now,
        };
      })
    );
  }, []);

  const clearPlaylistProgress = useCallback((id: string) => {
    setPlaylists(prev =>
      prev.map(pl => (pl.id === id ? { ...pl, savedProgress: null } : pl))
    );
  }, []);

  const startPlaylist = useCallback(
    (id: string, options?: { fresh?: boolean; flaggedOnly?: boolean }) => {
      const playlist = playlists.find(pl => pl.id === id);
      if (!playlist || !playlist.words.length) return;
      AudioService.resume();

      if (options?.flaggedOnly) {
        const flaggedInPlaylist = playlist.words.filter(w =>
          flaggedSet.has(normalizeAnswer(w))
        );
        if (!flaggedInPlaylist.length) return;
        const ordered = orderWords(flaggedInPlaylist, config.wordOrder);
        dispatch({
          type: 'start',
          words: ordered,
          lucky: false,
          source: {
            type: 'flags',
            label: `${playlist.name} (Flagged)`,
          },
        });
        return;
      }

      const source: SessionSource = {
        type: 'playlist',
        playlistId: playlist.id,
        label: playlist.name,
      };

      if (!options?.fresh && playlist.savedProgress) {
        const reconciled = reconcileProgressWithWords(
          playlist.savedProgress,
          playlist.words
        );
        if (reconciled) {
          dispatch({
            type: 'restore',
            state: stateFromProgressSnapshot(reconciled, gameState.customDefs, source),
          });
          return;
        }
      }

      const ordered = orderWords(playlist.words, config.wordOrder);
      dispatch({ type: 'start', words: ordered, lucky: false, source });
    },
    [playlists, flaggedSet, config.wordOrder, gameState.customDefs]
  );

  // --- Global Flags actions ---
  const toggleFlag = useCallback((word: string) => {
    const cleaned = word.normalize('NFC').trim().replace(/\s+/g, ' ');
    if (!cleaned) return;
    const norm = normalizeAnswer(cleaned);
    setFlaggedWords(prev => {
      const exists = prev.some(f => f.normalized === norm);
      const next = exists
        ? prev.filter(f => f.normalized !== norm)
        : [{ word: cleaned, normalized: norm, flaggedAt: Date.now() }, ...prev];
      setFlagsSavedProgress(prevProg =>
        reconcileProgressWithWords(
          prevProg,
          next.map(f => f.word)
        )
      );
      return next;
    });
  }, []);

  const addFlaggedWords = useCallback((words: string[]) => {
    const cleanedList = deduplicateWords(words);
    if (!cleanedList.length) return;
    const now = Date.now();
    setFlaggedWords(prev => {
      const existingNorms = new Set(prev.map(f => f.normalized));
      const toAdd: FlaggedWord[] = [];
      for (const w of cleanedList) {
        const norm = normalizeAnswer(w);
        if (!existingNorms.has(norm)) {
          existingNorms.add(norm);
          toAdd.push({ word: w, normalized: norm, flaggedAt: now });
        }
      }
      if (!toAdd.length) return prev;
      const next = [...toAdd, ...prev];
      setFlagsSavedProgress(prevProg =>
        reconcileProgressWithWords(
          prevProg,
          next.map(f => f.word)
        )
      );
      return next;
    });
  }, []);

  const clearFlags = useCallback((words?: string[]) => {
    if (!words) {
      setFlaggedWords([]);
      setFlagsSavedProgress(null);
      return;
    }
    const toRemove = new Set(words.map(normalizeAnswer));
    setFlaggedWords(prev => {
      const next = prev.filter(f => !toRemove.has(f.normalized));
      setFlagsSavedProgress(prevProg =>
        reconcileProgressWithWords(
          prevProg,
          next.map(f => f.word)
        )
      );
      return next;
    });
  }, []);

  const clearFlagsProgress = useCallback(() => {
    setFlagsSavedProgress(null);
  }, []);

  const startFlagsSession = useCallback(
    (options?: { fresh?: boolean }) => {
      if (!flaggedWords.length) return;
      AudioService.resume();
      const source: SessionSource = { type: 'flags', label: 'Flagged Words' };

      if (!options?.fresh && flagsSavedProgress) {
        const reconciled = reconcileProgressWithWords(
          flagsSavedProgress,
          flaggedWords.map(f => f.word)
        );
        if (reconciled) {
          dispatch({
            type: 'restore',
            state: stateFromProgressSnapshot(reconciled, gameState.customDefs, source),
          });
          return;
        }
      }

      const ordered = orderWords(
        flaggedWords.map(f => f.word),
        config.wordOrder
      );
      dispatch({ type: 'start', words: ordered, lucky: false, source });
    },
    [flaggedWords, flagsSavedProgress, config.wordOrder, gameState.customDefs]
  );

  // --- Session History actions ---
  const deleteSessionRecord = useCallback((id: string) => {
    setSessionHistory(prev => prev.filter(s => s.id !== id));
  }, []);

  const clearSessionHistory = useCallback(() => {
    setSessionHistory([]);
    recordedSessionIds.current.clear();
  }, []);

  const handleExit = useCallback(() => {
    if (
      gameState.isLuckySession ||
      gameState.source?.type === 'playlist' ||
      gameState.source?.type === 'flags'
    ) {
      restoreSavedSession();
    } else {
      dispatch({ type: 'exit' });
    }
  }, [gameState.isLuckySession, gameState.source?.type, restoreSavedSession]);

  const hasSavedState =
    gameState.isLuckySession ||
    gameState.source?.type === 'playlist' ||
    gameState.source?.type === 'flags'
      ? canResume(savedSession.current)
      : canResume(gameState);

  return {
    config,
    setConfig,
    gameState,
    recentSessions,
    lastMistakes,
    playlists,
    flaggedWords,
    flaggedSet,
    flagsSavedProgress,
    hasFlagsSavedState: !!flagsSavedProgress,
    sessionHistory,
    hydrated,
    storageError,
    hasSavedState,
    dispatch,
    actions: {
      startSession,
      resumeSession: () => {
        AudioService.resume();
        dispatch({ type: 'resume' });
      },
      saveCustomDef: (word: string, definition: string) =>
        dispatch({ type: 'definition', word, definition }),
      handleSessionEnd: () => dispatch({ type: 'finish' }),
      exit: handleExit,
      resetGame: restoreSavedSession,
      // Playlists
      createPlaylist,
      updatePlaylist,
      deletePlaylist,
      addWordsToPlaylist,
      removeWordFromPlaylist,
      startPlaylist,
      clearPlaylistProgress,
      // Flags
      toggleFlag,
      addFlaggedWords,
      clearFlags,
      startFlagsSession,
      clearFlagsProgress,
      // History
      deleteSessionRecord,
      clearSessionHistory,
    },
  };
}