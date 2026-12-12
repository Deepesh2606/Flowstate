import React, { useState, useEffect, useRef, useCallback } from 'react';
import TimerDisplay from './TimerDisplay';
import ModePills from './ModePills';
import SubjectSelector from './SubjectSelector';
import SessionCounter from './SessionCounter';
import CountdownGlow from './CountdownGlow';
import SessionNoteModal from './SessionNoteModal';
import MotivationalQuote from './MotivationalQuote';
import ShareCard from './ShareCard';
import { IconBook, IconMaximize, IconMinimize, IconPip, IconRotateCcw, IconX, IconSave, IconTrash, IconClock, IconPlay, IconPause, IconSkipForward } from '../Icons';
import { usePictureInPicture, PiPWindowPortal } from './PictureInPicture';
import PipHelpModal from './PipHelpModal';
import GhostPacer from './GhostPacer';
import SessionScratchpad from './SessionScratchpad';
import ActiveRecallModal from './ActiveRecallModal';
import MicroBreakModal from './MicroBreakModal';
import { useTimer } from '../../hooks/useTimer';
import { useToast } from '../Toast/ToastProvider';
import { useAuth } from '../../contexts/AuthContext';
import { useTasks } from '../../hooks/useTasks';
import { updateDoc, doc } from 'firebase/firestore';
import { db } from '../../firebase/config';

const TimerTab = ({ settings, onUpdateSettings, hasWallpaper, onTabChange, initialMode, onInitialModeConsumed, timerActionsRef, onModeChange }) => {
  const { toast } = useToast();
  const { currentUser } = useAuth();
  const { tasks } = useTasks();

  // ─── Session note + share state ────────────────────────────────────────────
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [noteSessionInfo, setNoteSessionInfo] = useState(null);
  const [showShareCard, setShowShareCard] = useState(false);
  const [shareInfo, setShareInfo] = useState(null);
  const [activeMicroBreakTab, setActiveMicroBreakTab] = useState(null);
  const lastSessionDurationRef = useRef(0);

  // ─── Linked task state ─────────────────────────────────────────────────────
  const [linkedTaskId, setLinkedTaskId] = useState(null);
  const [showTaskPicker, setShowTaskPicker] = useState(false);

  const handleTaskComplete = useCallback(async (taskId) => {
    if (!currentUser || !taskId) return;
    try {
      const ref = doc(db, 'users', currentUser.uid, 'tasks', taskId);
      await updateDoc(ref, { completed: true });
      toast('✅ Linked task marked complete!', 'success', 3000);
      setLinkedTaskId(null);
    } catch (e) {
      console.warn('Failed to auto-complete task:', e);
    }
  }, [currentUser, toast]);

  const {
    mode,
    timeLeft,
    stopwatchMs,
    isRunning,
    sessionCount,
    subject,
    setSubject,
    studyMode,
    setStudyMode,
    sessionIntent,
    setSessionIntent,
    distractions,
    logDistraction,
    tabLeaves,
    recordTabLeave,
    strictBroken,
    earnedBreakSec,
    takeEarnedBreak,
    launchBlock,
    progress,
    totalDuration,
    play,
    pause,
    reset,
    saveAndReset,
    skip,
    switchMode,
    syncToRoom,
  } = useTimer(settings, toast, { linkedTaskId, onTaskComplete: handleTaskComplete });

  // Distraction quick-reason popover & Strict Focus return alert
  const [showDistractionMenu, setShowDistractionMenu] = useState(false);
  const [strictReturnWarning, setStrictReturnWarning] = useState(false);

  const DISTRACTION_REASONS = ['Phone', 'Browser Tabs', 'Mind Wandered', 'Interruption', 'Fatigue'];

  const handleLogDistraction = useCallback((reason) => {
    logDistraction(reason);
    setShowDistractionMenu(false);
    toast?.(`Logged distraction (${reason}) — refocus now.`, 'info', 2200);
  }, [logDistraction, toast]);

  // ─── Active Recall state ───────────────────────────────────────────────────
  const [showActiveRecall, setShowActiveRecall] = useState(false);
  const [recallContext, setRecallContext] = useState({ notes: '', subject: '' });

  const handleTriggerRecall = useCallback((notes, subj) => {
    setRecallContext({ notes: notes || '', subject: subj || subject || '' });
    setShowActiveRecall(true);
  }, [subject]);

  // ─── Stopwatch laps ────────────────────────────────────────────────────────
  const [laps, setLaps] = useState([]);
  const lastLapTimeRef = useRef(0);

  const handleLap = useCallback(() => {
    const currentMs = timeLeft * 1000 + (stopwatchMs * 10);
    const delta = currentMs - lastLapTimeRef.current;
    const lapNum = laps.length + 1;
    setLaps(prev => [...prev, { num: lapNum, total: currentMs, delta }]);
    lastLapTimeRef.current = currentMs;
  }, [timeLeft, stopwatchMs, laps.length]);

  const formatLapTime = (ms) => {
    const totalSec = Math.floor(ms / 1000);
    const centis = Math.floor((ms % 1000) / 10);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}.${String(centis).padStart(2,'0')}`;
  };

  // Reset laps when stopwatch resets
  useEffect(() => {
    if (mode === 'stopwatch' && timeLeft === 0 && !isRunning) {
      setLaps([]);
      lastLapTimeRef.current = 0;
    }
  }, [mode, timeLeft, isRunning]);

  // ─── Session note trigger after session completes ──────────────────────────
  const prevIsRunningRef = useRef(isRunning);
  const prevModeRef = useRef(mode);

  useEffect(() => {
    // Detect transition: was running focus → now stopped and mode changed (session ended)
    if (
      prevIsRunningRef.current &&
      !isRunning &&
      prevModeRef.current === 'pomodoro' &&
      mode !== 'pomodoro'
    ) {
      const duration = totalDuration ? totalDuration - Math.max(0, timeLeft) : 0;
      if (duration > 30) { // only show for sessions > 30s
        lastSessionDurationRef.current = duration;
        setNoteSessionInfo({ duration, subject });
        setTimeout(() => setShowNoteModal(true), 600); // short delay so mode transition completes
      }
    }
    prevIsRunningRef.current = isRunning;
    prevModeRef.current = mode;
  }, [isRunning, mode, subject, timeLeft, totalDuration]);

  const handleNoteSave = useCallback(({ note, mood }) => {
    if (note || mood) {
      console.log('[Flowstate] Session note:', { note, mood, duration: lastSessionDurationRef.current });
      toast(`Note saved ${mood ? mood : ''}`, 'success', 2000);
    }
    setShowNoteModal(false);
    // Offer share card
    setShareInfo({ duration: lastSessionDurationRef.current, subject: noteSessionInfo?.subject });
    setTimeout(() => setShowShareCard(true), 400);
  }, [toast, noteSessionInfo]);

  // ─── Timer controls ────────────────────────────────────────────────────────
  const handlePlay = () => play();
  const handlePause = () => pause();
  const handleReset = () => {
    reset();
    setLaps([]);
    lastLapTimeRef.current = 0;
  };

  const [showSkipConfirm, setShowSkipConfirm] = useState(false);
  const handleSkipClick = () => setShowSkipConfirm(true);
  const handleConfirmSkip = () => {
    setShowSkipConfirm(false);
    skip();
  };

  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const handleResetClick = () => {
    const elapsed = mode === 'stopwatch' ? timeLeft : (totalDuration - timeLeft);
    if (isRunning || (mode === 'stopwatch' ? (stopwatchMs > 0 || timeLeft > 0) : elapsed > 5)) {
      setShowResetConfirm(true);
    } else {
      handleReset();
    }
  };
  const handleConfirmReset = () => {
    setShowResetConfirm(false);
    handleReset();
  };
  const handleSaveAndReset = async () => {
    setShowResetConfirm(false);
    await saveAndReset();
    setLaps([]);
    lastLapTimeRef.current = 0;
  };
  const handleSwitchMode = (newMode) => {
    if (isRunning && mode === 'pomodoro' && (newMode === 'shortBreak' || newMode === 'longBreak')) {
      toast('Pause or skip the focus session first!', 'warning', 3000);
      return;
    }
    switchMode(newMode);
    onModeChange?.(newMode);
  };

  const handlePresetClick = (mins) => {
    const sec = mins * 60;
    if (onUpdateSettings) {
      onUpdateSettings({
        durations: {
          ...settings?.durations,
          pomodoro: sec,
        },
      });
    }
    if (settings?.durations?.pomodoro === sec) {
      handleReset();
    }
  };

  // Sync external mode changes (auto-advance) back to AppShell
  useEffect(() => {
    onModeChange?.(mode);
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Deep Work Strict Mode / Tab-Leave Guard
  useEffect(() => {
    const isFocusRunning = isRunning && (mode === 'pomodoro' || mode === 'flowtime');
    if (settings?.strictMode && isFocusRunning) {
      const handleVisibilityChange = () => {
        if (document.hidden) {
          recordTabLeave(true);
          handlePause();
          setStrictReturnWarning(true);
          toast('Strict Focus Guard: tab switched — session paused and flagged.', 'warning', 4500);
        }
      };
      document.addEventListener('visibilitychange', handleVisibilityChange);
      return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
  }, [settings?.strictMode, isRunning, mode, recordTabLeave, toast]);

  // Expose timer actions to AppShell for keyboard shortcuts, Live Rooms sync & Time-Blocker launch
  useEffect(() => {
    if (timerActionsRef) {
      timerActionsRef.current = {
        play: handlePlay,
        pause: handlePause,
        togglePlay: () => (isRunning ? handlePause() : handlePlay()),
        reset: handleResetClick,
        skip: mode !== 'stopwatch' && mode !== 'flowtime' ? handleSkipClick : undefined,
        syncToRoom,
        launchBlock,
      };
    }
  });

  // ─── Initial mode from clock navigation ───────────────────────────────────
  useEffect(() => {
    if (initialMode) {
      switchMode(initialMode);
      if (onInitialModeConsumed) onInitialModeConsumed();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMode]);

  // ─── Fullscreen ───────────────────────────────────────────────────────────
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    const handler = () => {
      setIsFullscreen(!!(document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement));
    };
    document.addEventListener('fullscreenchange', handler);
    document.addEventListener('webkitfullscreenchange', handler);
    document.addEventListener('mozfullscreenchange', handler);
    document.addEventListener('MSFullscreenChange', handler);
    return () => {
      document.removeEventListener('fullscreenchange', handler);
      document.removeEventListener('webkitfullscreenchange', handler);
      document.removeEventListener('mozfullscreenchange', handler);
      document.removeEventListener('MSFullscreenChange', handler);
    };
  }, []);
  const toggleFullscreen = () => {
    const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement);
    if (!isFs) {
      const docEl = document.documentElement;
      const req = docEl.requestFullscreen || docEl.webkitRequestFullscreen || docEl.mozRequestFullScreen || docEl.msRequestFullscreen;
      if (req) {
        const promise = req.call(docEl);
        if (promise !== undefined && promise.catch) {
          promise.catch((err) => console.warn(err));
        }
      }
    } else {
      const exit = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
      if (exit) {
        const promise = exit.call(document);
        if (promise !== undefined && promise.catch) {
          promise.catch((err) => console.warn(err));
        }
      }
    }
  };

  const [isEditingSubject, setIsEditingSubject] = useState(false);
  const { isPipActive, togglePip, pipDoc, showPipHelp, setShowPipHelp } = usePictureInPicture({
    timeLeft, stopwatchMs, mode, isRunning, progress, subject, sessionCount,
    clockStyle: settings?.clockStyle || 'flip',
    play: handlePlay, pause: handlePause, reset: handleReset, skip: handleConfirmSkip, toast,
  });

  const linkedTask = tasks?.find(t => t.id === linkedTaskId && !t.completed);
  const pendingTasks = tasks?.filter(t => !t.completed) || [];
  const smartBreakSuggestion = mode === 'longBreak'
    ? { id: 'stretch', icon: '🧘', title: 'Desk stretches', detail: 'Loosen your neck and shoulders before the next sprint.' }
    : sessionCount % 2 === 0
      ? { id: 'eye', icon: '👁️', title: '20-20-20 eye rest', detail: 'Look 20 feet away for 20 seconds.' }
      : { id: 'breathing', icon: '🫁', title: 'Box breathing', detail: 'Use a 60-second reset to clear mental noise.' };

  const exams = settings?.exams || [];
  const showExamDeadline = settings?.showExamDeadline ?? true;
  
  const upcomingExams = React.useMemo(() => {
    if (!showExamDeadline || exams.length === 0) return [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return exams.filter(e => {
      if (!e.date) return false;
      const [y, m, d] = e.date.split('-').map(Number);
      const target = new Date(y, m - 1, d);
      return (target - today) >= 0;
    }).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  }, [exams, showExamDeadline]);

  const getExamDaysLeft = (examDate) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const [y, m, d] = examDate.split('-').map(Number);
    const target = new Date(y, m - 1, d);
    return Math.round((target - today) / 86400000);
  };

  return (
    <div className="timer-tab-wrapper">
      {/* Countdown Glow */}
      <CountdownGlow timeLeft={timeLeft} mode={mode} isRunning={isRunning} />

      {/* Mode Pills */}
      <ModePills mode={mode} onSwitch={handleSwitchMode} />

      {/* Dynamic Header Wrapper to prevent layout shift */}
      {!isFullscreen && (
        <div className="timer-dynamic-header">
        {/* Popular Focus Presets (Minimal Buttons for 15m, 25m, 45m, 50m, 60m) */}
        {mode === 'pomodoro' && (
          <div className="focus-presets-row" role="group" aria-label="Quick focus durations">
            {[
              { mins: 15, label: '15m' },
              { mins: 25, label: '25m', popular: true },
              { mins: 45, label: '45m' },
              { mins: 50, label: '50m' },
              { mins: 60, label: '60m' },
            ].map((preset) => {
              const currentMins = Math.round((settings?.durations?.pomodoro || 45 * 60) / 60);
              const isSelected = currentMins === preset.mins;
              return (
                <button
                  key={preset.mins}
                  type="button"
                  className={`focus-preset-btn ${isSelected ? 'active' : ''}`}
                  onClick={() => handlePresetClick(preset.mins)}
                  title={preset.popular ? `Popular 25 min Pomodoro timer` : `Set focus timer to ${preset.mins} minutes`}
                >
                  {preset.popular && <span className="focus-preset-popular-dot" aria-hidden="true" />}
                  {preset.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Smart Guided Micro-Break Trigger when in Break Modes */}
        {(mode === 'shortBreak' || mode === 'longBreak') && (
          <div className="break-micro-banner" role="region" aria-label="Micro-break activities">
            <button
              type="button"
              className="micro-break-trigger-btn"
              onClick={() => setActiveMicroBreakTab(smartBreakSuggestion.id)}
              title="Open Smart Guided Micro-Break (Box Breathing, Eye Rest, Desk Stretches)"
            >
                <span className="micro-sparkle">🌿</span>
                <span className="micro-text">Try {smartBreakSuggestion.title}</span>
                <span className="micro-sub-pill">{smartBreakSuggestion.icon} {smartBreakSuggestion.detail} →</span>
            </button>
          </div>
        )}
      </div>
      )}

      {/* Centered Target Name */}
      {(() => {
        const targets = settings?.targets || [];
        if (targets.length === 0) return null;
        const currentTarget = targets.find((t) => t.name === studyMode) || targets.find((t) => t.subjects && t.subjects.includes(subject)) || targets[0];
        const targetName = (studyMode && targets.some((t) => t.name === studyMode)) ? studyMode : targets.find((t) => t.subjects && t.subjects.includes(subject))?.name || (currentTarget?.subjects?.includes(subject) ? currentTarget.name : '');
        
        if (!targetName) return null;
        return (
          <div style={{ textAlign: 'center', marginBottom: '12px' }}>
            <span style={{ 
              background: 'rgba(10, 14, 24, 0.4)', padding: '6px 16px', borderRadius: '100px', 
              fontSize: '14px', color: 'rgba(255,255,255,0.9)', border: '1px solid rgba(255,255,255,0.1)',
              display: 'inline-flex', alignItems: 'center', gap: '6px', backdropFilter: 'blur(10px)'
            }}>
              🎯 <span style={{ fontWeight: 600 }}>{targetName}</span>
            </span>
          </div>
        );
      })()}

      {/* Centered Focus Topic Badge & Session Counter (Combined & Above Clock) */}
      <div className="timer-focus-center-container combined-focus-pill">
        <div className="focus-pill-left">
          <SubjectSelector
            subject={subject}
            setSubject={setSubject}
            studyMode={studyMode}
            setStudyMode={setStudyMode}
            targets={settings?.targets || []}
            isRunning={isRunning}
            isEditing={isEditingSubject}
            setIsEditing={setIsEditingSubject}
          />
        </div>
        <div className="focus-pill-divider" aria-hidden="true" />
        <div className="focus-pill-right">
          <SessionCounter
            count={sessionCount}
            dailyGoal={settings?.dailyGoal || 8}
            longBreakInterval={settings?.longBreakInterval || 4}
            pomodoroDuration={settings?.durations?.pomodoro || 2700}
          />
        </div>
      </div>

      {/* Session Intent & Focus Integrity Row (clean single-line bar) */}
      {!isFullscreen && (mode === 'pomodoro' || mode === 'flowtime' || mode === 'stopwatch') && (
        <div className="fs-intent-strip">
          <input
            type="text"
            className="fs-intent-input"
            value={sessionIntent}
            onChange={(e) => setSessionIntent(e.target.value)}
            placeholder="One concrete goal for this focus block..."
            maxLength={90}
            aria-label="Session intent"
            data-testid="session-intent-input"
          />

          <div className="fs-intent-actions">
            <button
              type="button"
              className={`fs-focus-util-btn ${settings?.strictMode ? 'is-active' : ''}`}
              onClick={() => {
                const next = !settings?.strictMode;
                onUpdateSettings?.({ strictMode: next });
                setStrictReturnWarning(false);
                toast?.(
                  next
                    ? 'Strict Focus Guard enabled — tab switches will pause & flag this session.'
                    : 'Strict Focus Guard disabled.',
                  'info',
                  2600
                );
              }}
              title="Strict Focus Mode: detects tab switches and syncs with Chrome Extension site blocker"
              data-testid="strict-mode-toggle"
            >
              <span>Strict Guard</span>
              <span className="fs-util-meta">{settings?.strictMode ? 'On' : 'Off'}</span>
            </button>

            <div className="fs-distraction-wrap">
              <button
                type="button"
                className={`fs-focus-util-btn ${distractions.length > 0 ? 'has-count' : ''}`}
                onClick={() => setShowDistractionMenu((v) => !v)}
                title="Log a distraction during this block to track focus triggers"
                data-testid="log-distraction-btn"
              >
                <span>Distracted</span>
                <span className="fs-util-meta tabular-nums">{distractions.length}</span>
              </button>

              {showDistractionMenu && (
                <div className="fs-distraction-popover" role="menu" aria-label="Log distraction trigger">
                  <div className="fs-distraction-popover-title">What broke your flow?</div>
                  <div className="fs-distraction-reasons">
                    {DISTRACTION_REASONS.map((reason) => (
                      <button
                        key={reason}
                        type="button"
                        role="menuitem"
                        className="fs-distraction-reason-btn"
                        onClick={() => handleLogDistraction(reason)}
                      >
                        {reason}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Strict Mode Return Warning Banner */}
      {strictReturnWarning && (
        <div className="fs-strict-banner" role="alert">
          <span>
            Tab leave detected ({tabLeaves}×). Session paused and marked broken — stay on this tab to protect flow.
          </span>
          <button
            type="button"
            className="fs-strict-dismiss"
            onClick={() => setStrictReturnWarning(false)}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Flowtime Earned Break Live Readout */}
      {mode === 'flowtime' && (
        <div className="fs-flowtime-bar" data-testid="flowtime-bar">
          <div className="fs-flowtime-meta tabular-nums">
            <span>Adaptive Flowtime</span>
            <span aria-hidden="true">·</span>
            <span>
              Earned break: <strong>{Math.floor(earnedBreakSec / 60)}m {earnedBreakSec % 60 > 0 ? `${earnedBreakSec % 60}s` : ''}</strong> (1:5 ratio)
            </span>
          </div>
          {timeLeft >= 15 && (
            <button
              type="button"
              className="fs-flowtime-break-btn"
              onClick={takeEarnedBreak}
              data-testid="take-earned-break-btn"
            >
              Take {Math.max(1, Math.round(earnedBreakSec / 60))}m Earned Break
            </button>
          )}
        </div>
      )}

      {/* Timer Card */}
      <TimerDisplay
        progress={progress}
        timeLeft={timeLeft}
        stopwatchMs={stopwatchMs}
        mode={mode}
        isRunning={isRunning}
        hasWallpaper={hasWallpaper}
        clockStyle={settings?.clockStyle || 'flip'}
        timerStyle={settings?.timerStyle || 'default'}
        showProgressBar={settings?.showTimerProgressBar ?? true}
        showSeconds={settings?.showSeconds ?? true}
      />

      {/* Ghost Pacer: Race Against Yesterday's You */}
      {settings?.showGhostPacer && <GhostPacer />}

      {/* Controls — One clear primary action + uniform secondary utilities */}
      <div className="flocus-controls">
        <button
          type="button"
          className={`flocus-ctrl-btn flocus-ctrl-btn--primary ${isRunning ? 'is-running' : ''}`}
          onClick={isRunning ? handlePause : handlePlay}
          aria-label={isRunning ? 'Pause' : 'Start Focus'}
          title={isRunning ? 'Pause (Space)' : 'Start (Space)'}
        >
          {isRunning ? <IconPause size={18} /> : <IconPlay size={18} />}
          <span>
            {isRunning
              ? 'Pause'
              : mode === 'pomodoro'
                ? 'Start Focus'
                : mode === 'flowtime'
                  ? 'Enter Flow'
                  : mode === 'stopwatch'
                    ? 'Start'
                    : 'Start Break'}
          </span>
        </button>

        <div className="flocus-secondary-controls">
          {!isFullscreen && (
            <>
              <button type="button" className="flocus-ctrl-btn" onClick={handleResetClick} aria-label="Reset" title="Reset (R)">
                <IconRotateCcw size={17} />
              </button>
              {mode === 'stopwatch' && isRunning && (
                <button
                  type="button"
                  className="flocus-ctrl-btn flocus-ctrl-btn--lap"
                  onClick={handleLap}
                  aria-label="Lap"
                  title="Record lap time"
                >
                  LAP
                </button>
              )}
              {mode !== 'stopwatch' && mode !== 'flowtime' && (
                <button
                  type="button"
                  className="flocus-ctrl-btn"
                  onClick={handleSkipClick}
                  aria-label="Skip session"
                  title="Skip (S)"
                >
                  <IconSkipForward size={17} />
                </button>
              )}
            </>
          )}
          <button
            type="button"
            className="flocus-ctrl-btn"
            onClick={toggleFullscreen}
            aria-label="Toggle Fullscreen"
            title={isFullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F)'}
          >
            {isFullscreen ? <IconMinimize size={17} /> : <IconMaximize size={17} />}
          </button>
          {!isFullscreen && (
            <button
              type="button"
              className={`flocus-ctrl-btn ${isPipActive ? 'active' : ''}`}
              onClick={togglePip}
              aria-label="Picture-in-Picture"
              title="Picture-in-Picture (floating mini timer)"
              id="timer-pip-btn"
            >
              <IconPip size={17} />
            </button>
          )}
        </div>
      </div>

      {/* Keyboard shortcut hint */}
      <div className="keyboard-hints">
        <span>Space <span className="keyboard-hint-sep">·</span> play/pause</span>
        <span>R <span className="keyboard-hint-sep">·</span> reset</span>
        {mode !== 'stopwatch' && <span>S <span className="keyboard-hint-sep">·</span> skip</span>}
        <span>F <span className="keyboard-hint-sep">·</span> fullscreen</span>
        <span>⌘K <span className="keyboard-hint-sep">·</span> jump</span>
      </div>

      {/* Motivational Quote */}
      <MotivationalQuote
        enabled={settings?.showQuotes ?? true}
        isRunning={isRunning}
        sessionCount={sessionCount}
      />

      {/* Upcoming Exam Countdowns */}
      {upcomingExams.length > 0 && (
        <div className="timer-exams-container" style={{ display: 'flex', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: '8px', marginTop: '16px' }}>
          {upcomingExams.map(exam => {
            const daysLeft = getExamDaysLeft(exam.date);
            return (
              <div key={exam.id} className="timer-exam-countdown" style={{
                padding: '6px 12px',
                background: 'rgba(10, 14, 24, 0.4)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: '100px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                backdropFilter: 'blur(10px)'
              }}>
                <span style={{ fontSize: '13px' }}>🎯</span>
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'rgba(255,255,255,0.85)' }}>
                  {exam.title}
                </span>
                <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.5)', background: 'rgba(255,255,255,0.1)', padding: '2px 6px', borderRadius: '8px' }}>
                  {daysLeft === 0 ? 'Today' : daysLeft === 1 ? 'Tomorrow' : `${daysLeft}d`}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Stopwatch Laps */}
      {mode === 'stopwatch' && laps.length > 0 && (
        <div className="stopwatch-laps-container">
          <div className="stopwatch-laps-header">
            <span>Lap Times</span>
            <button type="button" className="laps-clear-btn" onClick={() => { setLaps([]); lastLapTimeRef.current = 0; }}>
              Clear
            </button>
          </div>
          <div className="stopwatch-laps-list">
            {[...laps].reverse().map((lap, i) => (
              <div key={lap.num} className={`stopwatch-lap-row ${i === 0 ? 'lap-latest' : ''}`}>
                <span className="lap-num">Lap {lap.num}</span>
                <span className="lap-delta">+{formatLapTime(lap.delta)}</span>
                <span className="lap-total">{formatLapTime(lap.total)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bottom clearance spacer to prevent any overlap with bottom bar */}
      <div className="timer-tab-bottom-spacer" aria-hidden="true" />

      {/* Premium Skip Confirmation Dialog */}
      {showSkipConfirm && (
        <div
          className="reset-modal-overlay"
          onClick={() => setShowSkipConfirm(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="skip-confirm-title"
        >
          <div
            className="reset-modal-card skip-card"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="reset-modal-close-btn"
              onClick={() => setShowSkipConfirm(false)}
              aria-label="Close dialog"
            >
              <IconX size={16} />
            </button>

            <div className="reset-modal-icon-ring skip-ring">
              <IconSkipForward size={24} color="var(--accent, #06b6d4)" />
            </div>

            <h3 id="skip-confirm-title" className="reset-modal-title">
              Skip {mode === 'pomodoro' ? 'Focus Session' : 'Break'}?
            </h3>

            <p className="reset-modal-desc">
              {mode === 'pomodoro' ? (
                <>Ending early will log your progress and advance to your <strong>{(sessionCount + 1) % (settings?.longBreakInterval || 4) === 0 ? 'Long Break' : 'Short Break'}</strong>.</>
              ) : (
                <>This will conclude your break immediately and start your next <strong>Focus Session</strong>.</>
              )}
            </p>

            <div className="reset-modal-actions">
              <button
                type="button"
                className="reset-modal-btn-cancel"
                onClick={() => setShowSkipConfirm(false)}
              >
                Keep Going
              </button>
              <button
                type="button"
                className="reset-modal-btn-confirm skip-confirm"
                onClick={handleConfirmSkip}
                autoFocus
              >
                Skip Now
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Premium Reset Confirmation Dialog */}
      {showResetConfirm && (
        <div
          className="reset-modal-overlay"
          onClick={() => setShowResetConfirm(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-confirm-title"
        >
          <div
            className="reset-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="reset-modal-close-btn"
              onClick={() => setShowResetConfirm(false)}
              aria-label="Close dialog"
            >
              <IconX size={16} />
            </button>

            <div className="reset-modal-icon-ring">
              <IconRotateCcw size={26} color="#ef4444" />
            </div>

            <h3 id="reset-confirm-title" className="reset-modal-title">
              Reset {mode === 'pomodoro' ? 'Focus Session' : mode === 'stopwatch' ? 'Stopwatch' : 'Timer'}?
            </h3>

            {/* Session Stats & Progress Card */}
            {(() => {
              const elapsed = mode === 'stopwatch' ? timeLeft : Math.max(0, totalDuration - timeLeft);
              const m = Math.floor(elapsed / 60);
              const s = elapsed % 60;
              const timeLabel = m > 0 ? `${m}m ${s}s` : `${s}s`;
              const pct = mode === 'stopwatch' ? 100 : Math.min(100, Math.round((elapsed / totalDuration) * 100));

              return (
                <div className="reset-modal-progress-card">
                  <div className="reset-modal-progress-header">
                    <div className="reset-modal-time-badge">
                      <IconClock size={14} />
                      <span><strong>{timeLabel}</strong> elapsed</span>
                    </div>
                    {subject && (
                      <span className="reset-modal-subject-pill">
                        {subject}
                      </span>
                    )}
                  </div>
                  {mode !== 'stopwatch' && (
                    <div className="reset-modal-progress-bar-track">
                      <div
                        className="reset-modal-progress-bar-fill"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                  <p className="reset-modal-desc">
                    {elapsed >= 15 && (mode === 'pomodoro' || mode === 'stopwatch') ? (
                      <>You've made good progress! You can <strong>save these minutes</strong> to your stats or start fresh.</>
                    ) : (
                      <>This will clear current progress and return the timer to <strong>{Math.round(totalDuration / 60)}:00</strong>.</>
                    )}
                  </p>
                </div>
              );
            })()}

            <div className="reset-modal-actions-stacked">
              {(() => {
                const elapsed = mode === 'stopwatch' || mode === 'flowtime' ? timeLeft : Math.max(0, totalDuration - timeLeft);
                const canSave = elapsed >= 15 && (mode === 'pomodoro' || mode === 'stopwatch' || mode === 'flowtime');

                return (
                  <>
                    {canSave && (
                      <button
                        type="button"
                        className="reset-modal-btn-save"
                        onClick={handleSaveAndReset}
                      >
                        <IconSave size={16} />
                        <span>Save & Reset ({Math.floor(elapsed / 60)}m logged)</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="reset-modal-btn-discard"
                      onClick={handleConfirmReset}
                      autoFocus={!canSave}
                    >
                      <IconTrash size={16} />
                      <span>{canSave ? 'Discard & Reset' : 'Reset Timer'}</span>
                    </button>
                    <button
                      type="button"
                      className="reset-modal-btn-cancel"
                      onClick={() => setShowResetConfirm(false)}
                    >
                      Keep Going
                    </button>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* PiP Portal */}
      <PiPWindowPortal
        pipDoc={pipDoc}
        timeLeft={timeLeft}
        mode={mode}
        isRunning={isRunning}
        subject={subject}
        sessionCount={sessionCount}
        onPlay={handlePlay}
        onPause={handlePause}
        onReset={handleReset}
        onSkip={handleConfirmSkip}
      />

      {/* PiP Help Modal */}
      <PipHelpModal isOpen={showPipHelp} onClose={() => setShowPipHelp(false)} />

      {/* Session Note Modal */}
      <SessionNoteModal
        isOpen={showNoteModal}
        onClose={() => setShowNoteModal(false)}
        onSave={handleNoteSave}
        onTriggerRecall={handleTriggerRecall}
        sessionInfo={noteSessionInfo}
      />

      {/* Active Recall AI Flashcards */}
      <ActiveRecallModal
        isOpen={showActiveRecall}
        onClose={() => setShowActiveRecall(false)}
        notes={recallContext.notes}
        subject={recallContext.subject}
      />

      {/* Share Card */}
      <ShareCard
        isOpen={showShareCard}
        onClose={() => setShowShareCard(false)}
        duration={shareInfo?.duration}
        subject={shareInfo?.subject}
        sessionCount={sessionCount}
      />

      {/* Smart Guided Micro-Break Modal */}
      {activeMicroBreakTab && (
        <MicroBreakModal initialTab={activeMicroBreakTab} onClose={() => setActiveMicroBreakTab(null)} />
      )}
    </div>
  );
};

export default TimerTab;
