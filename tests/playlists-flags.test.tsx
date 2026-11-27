// @vitest-environment jsdom
import React, { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameSession, DEFAULT_CONFIG } from '../hooks/useGameSession';
import {
  extractProgressSnapshot,
  gameReducer,
  initialGame,
  reconcileProgressWithWords,
} from '../core/game';
import { GameView } from '../components/GameView';
import { SummaryView } from '../components/SummaryView';
import { PlaylistsView } from '../components/PlaylistsView';
import { StatsView } from '../components/StatsView';
import { buildCompletedSessionRecord } from '../core/analytics';

vi.mock('../services/audioService', () => ({
  AudioService: {
    resume: vi.fn(),
    stop: vi.fn(),
    speak: vi.fn().mockResolvedValue(undefined),
    playEffect: vi.fn(),
  },
}));
vi.mock('../services/dictionaryService', () => ({
  fetchDefinition: vi.fn().mockResolvedValue(null),
}));
vi.mock('canvas-confetti', () => ({
  default: Object.assign(vi.fn(), { reset: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});
beforeEach(() => localStorage.clear());

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <StrictMode>{children}</StrictMode>
);

describe('study playlists, global flags, and session history', () => {
  it('reconciles paused playlist progress when words are added or removed', () => {
    let s = gameReducer(initialGame, {
      type: 'start',
      words: ['apple', 'berry', 'cherry'],
      lucky: false,
    });
    const snap = extractProgressSnapshot(s);
    expect(snap).not.toBeNull();

    // Remove currentWord ('apple') and add 'date'
    const reconciled = reconcileProgressWithWords(snap, ['berry', 'cherry', 'date']);
    expect(reconciled).not.toBeNull();
    expect(reconciled!.currentWord).toBe('berry');
    expect(reconciled!.bag).toEqual(['cherry', 'date']);
    expect(reconciled!.allWords).toEqual(['berry', 'cherry', 'date']);
  });

  it('pauses and resumes multiple playlists independently without clobbering each other or quick sessions', () => {
    const { result } = renderHook(useGameSession, { wrapper });
    act(() => result.current.setConfig({ ...DEFAULT_CONFIG, wordOrder: 'normal' }));

    // Create two playlists
    let plAId = '';
    let plBId = '';
    act(() => {
      plAId = result.current.actions.createPlaylist({
        name: 'French Set',
        color: 'indigo',
        words: ['château', 'fête', 'café'],
      }).id;
      plBId = result.current.actions.createPlaylist({
        name: 'Science Set',
        color: 'emerald',
        words: ['rhythm', 'oxygen', 'chlorophyll'],
      }).id;
    });

    // Also start & pause a quick session
    act(() => result.current.actions.startSession(['quickone', 'quicktwo']));
    act(() => result.current.actions.exit());
    expect(result.current.hasSavedState).toBe(true);

    // Start Playlist A, answer 1 word, move to next, then exit
    act(() => result.current.actions.startPlaylist(plAId));
    expect(result.current.gameState.currentWord).toBe('château');
    act(() =>
      result.current.dispatch({
        type: 'answer',
        answer: 'château',
        timeout: false,
        timestamp: 100,
        turn: result.current.gameState.turn,
        responseTimeMs: 2400,
      })
    );
    act(() =>
      result.current.dispatch({
        type: 'next',
        loop: false,
        turn: result.current.gameState.turn,
      })
    );
    expect(result.current.gameState.currentWord).toBe('fête');
    act(() => result.current.actions.exit());

    // Start Playlist B, answer 1 word wrong, then exit
    act(() => result.current.actions.startPlaylist(plBId));
    expect(result.current.gameState.currentWord).toBe('rhythm');
    act(() =>
      result.current.dispatch({
        type: 'answer',
        answer: 'rythm',
        timeout: false,
        timestamp: 200,
        turn: result.current.gameState.turn,
        responseTimeMs: 5100,
      })
    );
    act(() => result.current.actions.exit());

    // Quick session is still protected & resumable
    expect(result.current.hasSavedState).toBe(true);
    expect(result.current.gameState.currentWord).toBe('quickone');

    // Resume Playlist A -> exact word 'fête' & history preserved
    act(() => result.current.actions.startPlaylist(plAId));
    expect(result.current.gameState.currentWord).toBe('fête');
    expect(result.current.gameState.history).toHaveLength(1);
    expect(result.current.gameState.history[0].responseTimeMs).toBe(2400);

    // Resume Playlist B -> exact feedback 'incorrect' preserved
    act(() => result.current.actions.exit());
    act(() => result.current.actions.startPlaylist(plBId));
    expect(result.current.gameState.currentWord).toBe('rhythm');
    expect(result.current.gameState.feedback).toBe('incorrect');
  });

  it('toggles global flags, resumes paused Flags sessions, and persists across reload', () => {
    const first = renderHook(useGameSession, { wrapper });
    act(() => first.result.current.setConfig({ ...DEFAULT_CONFIG, wordOrder: 'normal' }));

    act(() => {
      first.result.current.actions.toggleFlag('Accommodate');
      first.result.current.actions.toggleFlag('Château');
    });
    expect(first.result.current.flaggedWords).toHaveLength(2);
    expect(first.result.current.flaggedSet.has('accommodate')).toBe(true);

    // Case-insensitive toggle removes existing flag
    act(() => first.result.current.actions.toggleFlag('accommodate'));
    expect(first.result.current.flaggedWords).toHaveLength(1);

    // Add second flag, start Flags session, answer one, pause & unmount
    act(() => first.result.current.actions.addFlaggedWords(['liaison']));
    act(() => first.result.current.actions.startFlagsSession());
    const firstWord = first.result.current.gameState.currentWord;
    act(() =>
      first.result.current.dispatch({
        type: 'answer',
        answer: firstWord,
        timeout: false,
        timestamp: 300,
        turn: first.result.current.gameState.turn,
        responseTimeMs: 1800,
      })
    );
    act(() =>
      first.result.current.dispatch({
        type: 'next',
        loop: false,
        turn: first.result.current.gameState.turn,
      })
    );
    act(() => first.result.current.actions.exit());
    first.unmount();

    // Reload from localStorage
    const second = renderHook(useGameSession, { wrapper });
    expect(second.result.current.flaggedWords).toHaveLength(2);
    expect(second.result.current.hasFlagsSavedState).toBe(true);
    act(() => second.result.current.actions.startFlagsSession());
    expect(second.result.current.gameState.history).toHaveLength(1);
    expect(second.result.current.gameState.currentWord).not.toBe(firstWord);
  });

  it('records completed session history exactly once under StrictMode and clears playlist progress on finish', () => {
    const { result } = renderHook(useGameSession, { wrapper });
    let plId = '';
    act(() => {
      plId = result.current.actions.createPlaylist({
        name: 'Quick Drill',
        color: 'amber',
        words: ['apple'],
      }).id;
    });

    act(() => result.current.actions.startPlaylist(plId));
    act(() =>
      result.current.dispatch({
        type: 'answer',
        answer: 'apple',
        timeout: false,
        timestamp: 1000,
        turn: result.current.gameState.turn,
        responseTimeMs: 3200,
      })
    );
    act(() =>
      result.current.dispatch({
        type: 'next',
        loop: false,
        turn: result.current.gameState.turn,
      })
    );

    expect(result.current.gameState.view).toBe('summary');
    expect(result.current.sessionHistory).toHaveLength(1);
    expect(result.current.sessionHistory[0].avgResponseTimeMs).toBe(3200);
    expect(result.current.sessionHistory[0].source).toEqual({
      type: 'playlist',
      playlistId: plId,
      label: 'Quick Drill',
    });
    expect(result.current.playlists.find(p => p.id === plId)?.savedProgress).toBeNull();
  });
});

describe('UI integration for Flags, Playlists, and Stats', () => {
  it('measures active response time and toggles Flag inside GameView', async () => {
    vi.useFakeTimers();
    const onToggleFlag = vi.fn();
    function FlagHarness() {
      const [gameState, dispatch] = React.useReducer(
        gameReducer,
        gameReducer(initialGame, {
          type: 'start',
          words: ['apple'],
          lucky: false,
          source: { type: 'playlist', playlistId: 'pl1', label: 'Fruits' },
        })
      );
      return (
        <>
          <output data-testid="history">{JSON.stringify(gameState.history)}</output>
          <GameView
            gameState={gameState}
            config={DEFAULT_CONFIG}
            dispatch={dispatch}
            onSaveDef={() => {}}
            onFinish={() => {}}
            onExit={() => {}}
            isFlagged={false}
            onToggleFlag={onToggleFlag}
          />
        </>
      );
    }

    render(<FlagHarness />, { wrapper });
    expect(screen.getByText('Fruits')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Flag/i }));
    expect(onToggleFlag).toHaveBeenCalledWith('apple');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });
    fireEvent.change(screen.getByLabelText('Your spelling'), { target: { value: 'apple' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));

    const history = JSON.parse(screen.getByTestId('history').textContent!);
    expect(history).toHaveLength(1);
    expect(history[0].responseTimeMs).toBeGreaterThanOrEqual(2000);
  });

  it('supports row Flag toggles and Save as Playlist inside SummaryView', () => {
    const onToggleFlag = vi.fn();
    const onSaveAsPlaylist = vi.fn();
    render(
      <SummaryView
        history={[
          { word: 'château', correct: true, status: 'correct', timestamp: 1, responseTimeMs: 3100 },
        ]}
        maxStreak={1}
        allWords={['château']}
        lastMistakes={[]}
        flaggedSet={new Set()}
        onToggleFlag={onToggleFlag}
        onSaveAsPlaylist={onSaveAsPlaylist}
        onRestartSession={() => {}}
        onGoHome={() => {}}
      />
    );

    expect(screen.getAllByText('3.1s').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Flag château' }));
    expect(onToggleFlag).toHaveBeenCalledWith('château');

    fireEvent.click(screen.getByRole('button', { name: /Save as Playlist/i }));
    fireEvent.change(screen.getByPlaceholderText('Name this playlist...'), {
      target: { value: 'French Words' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSaveAsPlaylist).toHaveBeenCalledWith('French Words', ['château']);
  });

  it('allows flagging words inside PlaylistsView word list and renders StatsView charts', () => {
    const onToggleFlag = vi.fn();
    const playlist = {
      id: 'pl1',
      name: 'Tricky Words',
      color: 'indigo' as const,
      words: ['rhythm', 'colonel'],
      createdAt: 100,
      updatedAt: 100,
      savedProgress: null,
    };

    render(
      <PlaylistsView
        playlists={[playlist]}
        flaggedSet={new Set(['rhythm'])}
        wordStatsMap={new Map()}
        onCreatePlaylist={() => playlist}
        onUpdatePlaylist={() => {}}
        onDeletePlaylist={() => {}}
        onAddWords={() => {}}
        onRemoveWord={() => {}}
        onStartPlaylist={() => {}}
        onClearProgress={() => {}}
        onToggleFlag={onToggleFlag}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Words' }));
    fireEvent.click(screen.getByRole('button', { name: 'Flag colonel' }));
    expect(onToggleFlag).toHaveBeenCalledWith('colonel');

    cleanup();

    const record = buildCompletedSessionRecord(
      {
        ...initialGame,
        view: 'summary',
        sessionId: 'sess_1',
        source: { type: 'playlist', playlistId: 'pl1', label: 'Tricky Words' },
        allWords: ['rhythm', 'colonel'],
        maxStreak: 1,
        history: [
          { word: 'rhythm', correct: false, status: 'incorrect', timestamp: 1, responseTimeMs: 9200 },
          { word: 'colonel', correct: true, status: 'correct', timestamp: 2, responseTimeMs: 2800 },
        ],
      },
      Date.now()
    );

    const onPracticeWords = vi.fn();
    render(
      <StatsView
        sessionHistory={[record]}
        playlists={[playlist]}
        flaggedSet={new Set(['rhythm'])}
        onToggleFlag={onToggleFlag}
        onPracticeWords={onPracticeWords}
        onSaveAsPlaylist={() => playlist}
        onDeleteSession={() => {}}
        onClearHistory={() => {}}
      />
    );

    expect(screen.getByText('Accuracy & Speed Trend')).toBeTruthy();
    expect(screen.getByText('Outcome Breakdown')).toBeTruthy();
    expect(screen.getByText('Response Time & Accuracy')).toBeTruthy();
    expect(screen.getByText('Speed vs. Accuracy Matrix')).toBeTruthy();
    expect(screen.getByText('Words to Reinforce')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Practice Top/i }));
    expect(onPracticeWords).toHaveBeenCalledWith(['rhythm'], {
      type: 'mistakes',
      label: 'Reinforcement Drill',
    });
  });
});
