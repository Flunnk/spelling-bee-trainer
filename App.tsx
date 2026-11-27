import React, { useMemo, useState } from 'react';
import { SetupView } from './components/SetupView';
import { GameView } from './components/GameView';
import { SummaryView } from './components/SummaryView';
import { NavBar } from './components/NavBar';
import { PlaylistsView } from './components/PlaylistsView';
import { FlagsView } from './components/FlagsView';
import { StatsView } from './components/StatsView';
import { useGameSession } from './hooks/useGameSession';
import { normalizeAnswer, orderWords } from './core/game';
import { computeWordPerformance } from './core/analytics';
import { ThemeToggle } from './components/ThemeToggle';
import type { AppTab, SessionSource } from './types';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('practice');
  const {
    config,
    setConfig,
    gameState,
    recentSessions,
    lastMistakes,
    playlists,
    flaggedWords,
    flaggedSet,
    flagsSavedProgress,
    sessionHistory,
    hydrated,
    hasSavedState,
    storageError,
    dispatch,
    actions,
  } = useGameSession();

  const wordStatsMap = useMemo(
    () => new Map(computeWordPerformance(sessionHistory).map(w => [w.normalized, w])),
    [sessionHistory]
  );

  const pausedPlaylists = useMemo(
    () => playlists.filter(pl => !!pl.savedProgress),
    [playlists]
  );

  if (!hydrated) return null;

  const isWideView = gameState.view === 'setup' && activeTab !== 'practice';

  const handlePracticeWords = (words: string[], source?: SessionSource) => {
    actions.startSession(orderWords(words, config.wordOrder), false, source);
  };

  return (
    <div className="min-h-screen relative overflow-hidden flex items-start sm:items-center justify-center p-4 sm:p-6 pt-16 sm:pt-8 font-sans bg-amber-50/40 dark:bg-slate-950 bg-bee-pattern transition-colors duration-500">
      {/* Ambient background glow orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-32 -left-32 w-96 h-96 rounded-full bg-amber-400/20 dark:bg-amber-500/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-32 -right-32 w-96 h-96 rounded-full bg-indigo-500/20 dark:bg-indigo-500/15 blur-3xl"
      />
      <ThemeToggle />
      {storageError && (
        <p
          role="alert"
          className="fixed bottom-3 left-3 right-3 max-w-lg mx-auto z-50 rounded-2xl border-2 border-red-300 dark:border-red-800 bg-red-50/95 dark:bg-red-950/95 backdrop-blur-md p-3.5 text-sm font-bold text-red-800 dark:text-red-200 shadow-xl animate-pop"
        >
          <i className="fas fa-triangle-exclamation mr-2"></i>
          {storageError}
        </p>
      )}
      <div
        className={`w-full relative z-10 transition-[max-width] duration-300 ${
          isWideView ? 'max-w-3xl' : 'max-w-xl'
        }`}
      >
        {gameState.view === 'setup' && (
          <NavBar
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            playlistCount={playlists.length}
            pausedPlaylistCount={pausedPlaylists.length}
            flaggedCount={flaggedWords.length}
            sessionCount={sessionHistory.length}
          />
        )}

        {gameState.view === 'setup' && activeTab === 'practice' && (
          <SetupView
            config={config}
            setConfig={setConfig}
            onStart={actions.startSession}
            onResume={actions.resumeSession}
            hasSavedState={hasSavedState}
            recentSessions={recentSessions}
            lastMistakes={lastMistakes}
            pausedPlaylists={pausedPlaylists}
            flaggedCount={flaggedWords.length}
            flaggedSet={flaggedSet}
            onToggleFlag={actions.toggleFlag}
            onSavePlaylist={actions.createPlaylist}
            onResumePlaylist={id => actions.startPlaylist(id)}
            onStartFlags={() => actions.startFlagsSession()}
            onOpenPlaylistsTab={() => setActiveTab('playlists')}
          />
        )}

        {gameState.view === 'setup' && activeTab === 'playlists' && (
          <PlaylistsView
            playlists={playlists}
            flaggedSet={flaggedSet}
            wordStatsMap={wordStatsMap}
            onCreatePlaylist={actions.createPlaylist}
            onUpdatePlaylist={actions.updatePlaylist}
            onDeletePlaylist={actions.deletePlaylist}
            onAddWords={actions.addWordsToPlaylist}
            onRemoveWord={actions.removeWordFromPlaylist}
            onStartPlaylist={actions.startPlaylist}
            onClearProgress={actions.clearPlaylistProgress}
            onToggleFlag={actions.toggleFlag}
          />
        )}

        {gameState.view === 'setup' && activeTab === 'flags' && (
          <FlagsView
            flaggedWords={flaggedWords}
            flagsSavedProgress={flagsSavedProgress}
            playlists={playlists}
            wordStatsMap={wordStatsMap}
            onToggleFlag={actions.toggleFlag}
            onAddFlags={actions.addFlaggedWords}
            onClearFlags={actions.clearFlags}
            onStartFlagsSession={actions.startFlagsSession}
            onClearFlagsProgress={actions.clearFlagsProgress}
            onSaveAsPlaylist={actions.createPlaylist}
            onOpenPlaylistsTab={() => setActiveTab('playlists')}
          />
        )}

        {gameState.view === 'setup' && activeTab === 'stats' && (
          <StatsView
            sessionHistory={sessionHistory}
            playlists={playlists}
            flaggedSet={flaggedSet}
            onToggleFlag={actions.toggleFlag}
            onPracticeWords={handlePracticeWords}
            onSaveAsPlaylist={actions.createPlaylist}
            onDeleteSession={actions.deleteSessionRecord}
            onClearHistory={actions.clearSessionHistory}
          />
        )}

        {gameState.view === 'game' && (
          <GameView
            gameState={gameState}
            config={config}
            dispatch={dispatch}
            onSaveDef={actions.saveCustomDef}
            onFinish={actions.handleSessionEnd}
            onExit={actions.exit}
            isFlagged={
              !!gameState.currentWord &&
              flaggedSet.has(normalizeAnswer(gameState.currentWord))
            }
            onToggleFlag={actions.toggleFlag}
          />
        )}

        {gameState.view === 'summary' && (
          <SummaryView
            history={gameState.history}
            maxStreak={gameState.maxStreak}
            allWords={gameState.allWords}
            lastMistakes={lastMistakes}
            source={gameState.source}
            flaggedSet={flaggedSet}
            onToggleFlag={actions.toggleFlag}
            onSaveAsPlaylist={(name, words) =>
              actions.createPlaylist({ name, color: 'indigo', words })
            }
            onStudyFlagged={words =>
              actions.startSession(orderWords(words, config.wordOrder), false, {
                type: 'flags',
                label: 'Session Flagged',
              })
            }
            onRestartSession={words => {
              const isFullRepeat = words === gameState.allWords;
              const nextSource: SessionSource | undefined = gameState.isLuckySession
                ? { type: 'lucky', label: "I'm Feeling Lucky" }
                : isFullRepeat
                  ? gameState.source
                  : { type: 'mistakes', label: 'Mistakes Review' };
              actions.startSession(
                orderWords(words, config.wordOrder),
                !!gameState.isLuckySession,
                nextSource
              );
            }}
            onGoHome={actions.resetGame}
          />
        )}
      </div>
    </div>
  );
}