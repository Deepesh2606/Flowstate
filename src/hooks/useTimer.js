import { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { addSession } from '../firebase/firestore';

const MODES = {
  pomodoro: 'pomodoro',
  flowtime: 'flowtime',
  shortBreak: 'shortBreak',
  longBreak: 'longBreak',
  stopwatch: 'stopwatch',
};

const DEFAULT_DURATIONS = {
  pomodoro: 45 * 60,
  shortBreak: 5 * 60,
  longBreak: 15 * 60,
};

let audioCtx = null;

const CHIME_PRESETS = {
  classic: { freqs: [523.25, 659.25, 783.99, 1046.5], type: 'sine', spacing: 0.18, gain: 0.18 },
  bell: { freqs: [880, 1108.73], type: 'sine', spacing: 0.3, gain: 0.22 },
  bowl: { freqs: [293.66, 440], type: 'sine', spacing: 0.5, gain: 0.15 },
  ping: { freqs: [1318.51, 1760], type: 'triangle', spacing: 0.12, gain: 0.20 },
  soft: { freqs: [659.25, 783.99], type: 'sine', spacing: 0.25, gain: 0.12 },
};

export const playChimeStyle = (style = 'classic', muted = false) => {
  if (muted) return;
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const preset = CHIME_PRESETS[style] || CHIME_PRESETS.classic;
    preset.freqs.forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.type = preset.type;
      osc.frequency.value = freq;
      const t = audioCtx.currentTime + i * preset.spacing;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(preset.gain, t + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      osc.start(t);
      osc.stop(t + 0.8);
    });
  } catch (e) {
    console.error('Audio chime failed:', e);
  }
};

const sendBrowserNotification = (title, body) => {
  if (typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  if (!document.hidden) return;
  try {
    new Notification(title, { body, icon: '/favicon.svg', badge: '/favicon.svg' });
  } catch (e) {
    console.warn('Notification failed:', e);
  }
};

const formatTitleTime = (seconds) => {
  const m = String(Math.floor(seconds / 60)).padStart(2, '0');
  const s = String(seconds % 60).padStart(2, '0');
  return `${m}:${s}`;
};

export const useTimer = (settings, toast, { linkedTaskId, onTaskComplete } = {}) => {
  const { currentUser } = useAuth();
  const durations = settings?.durations || DEFAULT_DURATIONS;
  const longBreakInterval = settings?.longBreakInterval || 4;
  const autoStartBreaks = settings?.autoStartBreaks ?? false;
  const autoStartPomodoros = settings?.autoStartPomodoros ?? false;
  const soundEnabled = settings?.soundEnabled ?? true;
  const notifyOnComplete = settings?.notifyOnComplete ?? true;
  const chimeStyle = settings?.chimeStyle || 'classic';

  const [mode, setMode] = useState(MODES.pomodoro);
  const [timeLeft, setTimeLeft] = useState(durations.pomodoro);
  const [customDurationSec, setCustomDurationSec] = useState(null);
  const [isRunning, setIsRunning] = useState(false);
  const [sessionCount, setSessionCount] = useState(() => {
    try {
      const saved = localStorage.getItem('flowstate_sessionCount');
      if (saved) {
        const { count, date } = JSON.parse(saved);
        if (date === new Date().toISOString().split('T')[0]) {
          return parseInt(count, 10);
        }
      }
    } catch {}
    return 0;
  });
  const [subject, setSubject] = useState('');
  const [studyMode, setStudyMode] = useState(settings?.modePreference || settings?.targets?.[0]?.name || '');
  const [sessionStart, setSessionStart] = useState(null);
  const [stopwatchMs, setStopwatchMs] = useState(0);

  // Session Intent, Distractions & Strict Mode Tracking
  const [sessionIntent, setSessionIntent] = useState('');
  const [distractions, setDistractions] = useState([]);
  const [tabLeaves, setTabLeaves] = useState(0);
  const [strictBroken, setStrictBroken] = useState(false);

  const intervalRef = useRef(null);
  const modeRef = useRef(mode);
  const sessionCountRef = useRef(sessionCount);
  const timeLeftRef = useRef(timeLeft);
  const stopwatchMsRef = useRef(stopwatchMs);
  const targetTimeRef = useRef(null);
  const lastTitleRef = useRef('');
  const pendingRoomSyncRef = useRef(null);
  const customDurationRef = useRef(null);
  const sessionIntentRef = useRef('');
  const distractionsRef = useRef([]);
  const tabLeavesRef = useRef(0);
  const strictBrokenRef = useRef(false);

  modeRef.current = mode;
  sessionCountRef.current = sessionCount;
  timeLeftRef.current = timeLeft;
  stopwatchMsRef.current = stopwatchMs;
  sessionIntentRef.current = sessionIntent;
  distractionsRef.current = distractions;
  tabLeavesRef.current = tabLeaves;
  strictBrokenRef.current = strictBroken;

  const persistSessionRecord = useCallback(async (studiedDuration, extra = {}) => {
    if (!studiedDuration || studiedDuration <= 0) return;
    const sessionPayload = {
      subject,
      duration: studiedDuration,
      mode: studyMode,
      timerMode: extra.timerMode || modeRef.current,
      intent: sessionIntentRef.current.trim(),
      distractions: distractionsRef.current.slice(0, 50),
      distractionCount: distractionsRef.current.length,
      tabLeaves: tabLeavesRef.current,
      strictBroken: strictBrokenRef.current,
      date: new Date().toISOString().split('T')[0],
      timestamp: Date.now(),
    };

    if (currentUser) {
      try {
        await addSession(currentUser.uid, sessionPayload);
      } catch (e) {
        console.error('Failed to save session:', e);
      }
    } else {
      try {
        const guestSessions = JSON.parse(localStorage.getItem('flowstate_guest_sessions') || '[]');
        guestSessions.unshift({ id: 'guest_' + Date.now(), ...sessionPayload });
        localStorage.setItem('flowstate_guest_sessions', JSON.stringify(guestSessions.slice(0, 300)));
        window.dispatchEvent(new Event('flowstate_guest_sessions_updated'));
      } catch (e) {
        console.warn('Failed to save guest session:', e);
      }
    }
  }, [currentUser, subject, studyMode]);

  const resetSessionMeta = useCallback(() => {
    setDistractions([]);
    setTabLeaves(0);
    setStrictBroken(false);
    distractionsRef.current = [];
    tabLeavesRef.current = 0;
    strictBrokenRef.current = false;
  }, []);

  const logDistraction = useCallback((reason = 'General') => {
    const entry = {
      id: `d_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      reason: String(reason || 'General').slice(0, 32),
      at: Date.now(),
      hour: new Date().getHours(),
    };
    setDistractions((prev) => {
      const next = [...prev, entry];
      distractionsRef.current = next;
      return next;
    });
    return entry;
  }, []);

  const recordTabLeave = useCallback((markBroken = false) => {
    setTabLeaves((prev) => {
      const next = prev + 1;
      tabLeavesRef.current = next;
      return next;
    });
    if (markBroken) {
      setStrictBroken(true);
      strictBrokenRef.current = true;
    }
  }, []);

  // Broadcast timer state for AudioContext auto-fade & Chrome Extension site blocker sync
  useEffect(() => {
    const isBreak = mode === MODES.shortBreak || mode === MODES.longBreak;
    const isFocus = mode === MODES.pomodoro || mode === MODES.flowtime;
    try {
      window.dispatchEvent(
        new CustomEvent('flowstate:timer-mode-change', {
          detail: { mode, isRunning, isBreak, isFocus },
        })
      );
      window.postMessage(
        {
          source: 'flowstate-web',
          type: 'FLOWSTATE_FOCUS_SYNC',
          isRunning,
          mode,
          remainingSec: mode === MODES.flowtime ? 3600 : timeLeftRef.current,
          subject,
          strictMode: Boolean(settings?.strictMode),
        },
        window.location.origin
      );
    } catch {
      // ignore postMessage errors
    }
  }, [mode, isRunning, subject, settings?.strictMode]);

  useEffect(() => {
    if (pendingRoomSyncRef.current) {
      const { remainingSec, shouldRun, customTotal } = pendingRoomSyncRef.current;
      pendingRoomSyncRef.current = null;
      clearInterval(intervalRef.current);
      if (customTotal) {
        customDurationRef.current = customTotal;
        setCustomDurationSec(customTotal);
      } else {
        customDurationRef.current = null;
        setCustomDurationSec(null);
      }
      setTimeLeft(remainingSec);
      timeLeftRef.current = remainingSec;
      setIsRunning(Boolean(shouldRun));
      return;
    }

    customDurationRef.current = null;
    setCustomDurationSec(null);

    if (mode === MODES.stopwatch || mode === MODES.flowtime) {
      setTimeLeft(0);
      setStopwatchMs(0);
    } else {
      setTimeLeft(durations[mode]);
    }
    setIsRunning(false);
    clearInterval(intervalRef.current);
  }, [mode, durations.pomodoro, durations.shortBreak, durations.longBreak]);

  const handleSessionComplete = useCallback(async (isSkipped = false) => {
    playChimeStyle(chimeStyle, !soundEnabled);
    const currentMode = modeRef.current;
    const currentCount = sessionCountRef.current;

    if (currentMode === MODES.pomodoro || currentMode === MODES.stopwatch || currentMode === MODES.flowtime) {
      const activeTotal = customDurationRef.current || durations.pomodoro;
      let studiedDuration = activeTotal;
      if (currentMode === MODES.stopwatch || currentMode === MODES.flowtime) {
        studiedDuration = timeLeftRef.current || sessionCountRef.currentElapsed || 0;
      } else if (isSkipped) {
        studiedDuration = Math.max(0, activeTotal - timeLeftRef.current);
      }

      await persistSessionRecord(studiedDuration, { timerMode: currentMode });
      resetSessionMeta();

      if (currentMode === MODES.stopwatch) {
        if (notifyOnComplete) toast?.('Stopwatch session recorded.', 'success', 3000);
        sendBrowserNotification('Flowstate', 'Stopwatch session recorded!');
        return;
      }

      if (linkedTaskId && onTaskComplete) {
        onTaskComplete(linkedTaskId);
      }

      const newCount = currentCount + 1;
      setSessionCount(newCount);
      sessionCountRef.current = newCount;
      try {
        localStorage.setItem('flowstate_sessionCount', JSON.stringify({
          count: newCount,
          date: new Date().toISOString().split('T')[0],
        }));
      } catch {}

      if (currentMode === MODES.flowtime) {
        const earnedSec = Math.max(60, Math.round(studiedDuration / 5));
        const earnedMin = Math.round(earnedSec / 60);
        if (notifyOnComplete) {
          toast?.(`Flowtime complete! Earned ${earnedMin}m break.`, 'focus', 3500);
        }
        sendBrowserNotification('Flowstate — Earned Break!', `You earned a ${earnedMin}-minute break.`);
        pendingRoomSyncRef.current = { remainingSec: earnedSec, shouldRun: true, customTotal: earnedSec };
        setMode(MODES.shortBreak);
        return;
      }

      if (newCount % longBreakInterval === 0) {
        const msg = `${newCount} sessions done — long break time!`;
        if (notifyOnComplete) toast?.(msg, 'longbreak', 4000);
        sendBrowserNotification('Flowstate — Long Break!', msg);
        setMode(MODES.longBreak);
        if (autoStartBreaks) setTimeout(() => setIsRunning(true), 800);
      } else {
        if (notifyOnComplete) {
          if (isSkipped && studiedDuration > 0) {
            const mins = Math.floor(studiedDuration / 60);
            const secs = studiedDuration % 60;
            const timeLabel = mins > 0 ? `${mins}m${secs > 0 ? ` ${secs}s` : ''}` : `${secs}s`;
            toast?.(`Focus session ended early (${timeLabel} logged). Take a short break.`, 'focus', 3500);
          } else {
            toast?.('Session complete. Take a short break!', 'focus', 3500);
          }
        }
        sendBrowserNotification('Flowstate — Break Time!', 'Great focus session! Take a short break.');
        setMode(MODES.shortBreak);
        if (autoStartBreaks) setTimeout(() => setIsRunning(true), 800);
      }
    } else {
      if (notifyOnComplete) toast?.('Break over — back to focus!', 'info', 3500);
      sendBrowserNotification('Flowstate — Focus Time!', 'Break is over. Time to focus!');
      setMode(MODES.pomodoro);
      if (autoStartPomodoros) setTimeout(() => setIsRunning(true), 800);
    }
  }, [
    durations,
    longBreakInterval,
    autoStartBreaks,
    autoStartPomodoros,
    soundEnabled,
    notifyOnComplete,
    chimeStyle,
    linkedTaskId,
    onTaskComplete,
    toast,
    persistSessionRecord,
    resetSessionMeta,
  ]);

  const takeEarnedBreak = useCallback(async () => {
    if (modeRef.current !== MODES.flowtime) return;
    setIsRunning(false);
    clearInterval(intervalRef.current);
    const elapsed = timeLeftRef.current;
    if (elapsed < 15) {
      toast?.('Focus for at least 15 seconds to earn a break.', 'info', 2500);
      return;
    }
    await handleSessionComplete(false);
  }, [handleSessionComplete, toast]);

  const play = useCallback(() => {
    setIsRunning(true);
  }, []);

  useEffect(() => {
    if (isRunning) {
      if (soundEnabled && !audioCtx) {
        try {
          audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        } catch {}
      }

      setSessionStart(Date.now());
      const isCountUp = modeRef.current === MODES.stopwatch || modeRef.current === MODES.flowtime;
      if (isCountUp) {
        targetTimeRef.current = Date.now() - (timeLeftRef.current * 1000) - (stopwatchMsRef.current * 10);
      } else {
        targetTimeRef.current = Date.now() + (timeLeftRef.current * 1000);
      }

      const tickRate = modeRef.current === MODES.stopwatch ? 35 : 250;

      intervalRef.current = setInterval(() => {
        const now = Date.now();
        if (modeRef.current === MODES.stopwatch || modeRef.current === MODES.flowtime) {
          const elapsedTotalMs = Math.max(0, now - targetTimeRef.current);
          const elapsedSec = Math.floor(elapsedTotalMs / 1000);
          const centis = Math.floor((elapsedTotalMs % 1000) / 10);
          sessionCountRef.currentElapsed = elapsedSec;
          setTimeLeft(elapsedSec);
          setStopwatchMs(modeRef.current === MODES.stopwatch ? centis : 0);
          const sw_m = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
          const sw_s = String(elapsedSec % 60).padStart(2, '0');
          const prefix = modeRef.current === MODES.flowtime ? 'FLOW ' : '';
          const nextTitle = `${prefix}[${sw_m}:${sw_s}] Flowstate`;
          if (lastTitleRef.current !== nextTitle) {
            lastTitleRef.current = nextTitle;
            document.title = nextTitle;
          }
        } else {
          const remaining = Math.max(0, Math.ceil((targetTimeRef.current - now) / 1000));
          setTimeLeft(remaining);
          const modeLabel = modeRef.current === MODES.pomodoro ? 'Focus' : 'Break';
          const nextTitle = `${modeLabel} [${formatTitleTime(remaining)}] Flowstate`;
          if (lastTitleRef.current !== nextTitle) {
            lastTitleRef.current = nextTitle;
            document.title = nextTitle;
          }

          if (remaining <= 0) {
            clearInterval(intervalRef.current);
            setIsRunning(false);
            lastTitleRef.current = 'Flowstate';
            document.title = 'Flowstate';
            handleSessionComplete(false);
          }
        }
      }, tickRate);
    } else {
      clearInterval(intervalRef.current);
      document.title = 'Flowstate';
    }
    return () => {
      clearInterval(intervalRef.current);
      document.title = 'Flowstate';
    };
  }, [isRunning, handleSessionComplete, soundEnabled]);

  const pause = useCallback(() => setIsRunning(false), []);

  const reset = useCallback(() => {
    setIsRunning(false);
    resetSessionMeta();
    customDurationRef.current = null;
    setCustomDurationSec(null);
    if (modeRef.current === MODES.stopwatch || modeRef.current === MODES.flowtime) {
      setTimeLeft(0);
      setStopwatchMs(0);
    } else {
      setTimeLeft(durations[modeRef.current]);
    }
  }, [durations, resetSessionMeta]);

  const saveAndReset = useCallback(async () => {
    setIsRunning(false);
    const currentMode = modeRef.current;
    let studiedDuration = 0;
    const activeTotal = customDurationRef.current || durations[currentMode] || 0;
    if (currentMode === MODES.stopwatch || currentMode === MODES.flowtime) {
      studiedDuration = timeLeftRef.current;
      setTimeLeft(0);
      setStopwatchMs(0);
    } else {
      studiedDuration = Math.max(0, activeTotal - timeLeftRef.current);
      setTimeLeft(durations[currentMode]);
    }
    customDurationRef.current = null;
    setCustomDurationSec(null);

    if (
      studiedDuration >= 15 &&
      (currentMode === MODES.pomodoro || currentMode === MODES.stopwatch || currentMode === MODES.flowtime)
    ) {
      await persistSessionRecord(studiedDuration, { timerMode: currentMode });
      resetSessionMeta();

      const mins = Math.floor(studiedDuration / 60);
      const secs = studiedDuration % 60;
      const timeLabel = mins > 0 ? `${mins}m${secs > 0 ? ` ${secs}s` : ''}` : `${secs}s`;
      toast?.(`Saved ${timeLabel} to stats & reset timer.`, 'success', 3500);
    } else {
      resetSessionMeta();
    }
  }, [durations, persistSessionRecord, resetSessionMeta, toast]);

  const skip = useCallback(() => {
    setIsRunning(false);
    handleSessionComplete(true);
  }, [handleSessionComplete]);

  const switchMode = useCallback((newMode) => {
    setIsRunning(false);
    setMode(newMode);
  }, []);

  const syncToRoom = useCallback(({ phase = 'focus', remainingSec, isRunning: shouldRun = false, roomName = '' }) => {
    const targetMode = phase === 'break' ? MODES.shortBreak : MODES.pomodoro;
    const safeSec = Math.max(1, Math.round(Number(remainingSec) || (targetMode === MODES.shortBreak ? durations.shortBreak : durations.pomodoro)));
    clearInterval(intervalRef.current);
    pendingRoomSyncRef.current = { remainingSec: safeSec, shouldRun: Boolean(shouldRun), customTotal: safeSec };
    setMode(targetMode);
    modeRef.current = targetMode;
    setTimeLeft(safeSec);
    timeLeftRef.current = safeSec;
    setIsRunning(Boolean(shouldRun));
    if (roomName) {
      setSubject((prev) => prev || roomName);
    }
  }, [durations.pomodoro, durations.shortBreak]);

  const launchBlock = useCallback(({ subject: blockSubject = '', durationSec = 25 * 60, intent = '' }) => {
    const safeSec = Math.max(60, Math.round(Number(durationSec) || 25 * 60));
    clearInterval(intervalRef.current);
    resetSessionMeta();
    pendingRoomSyncRef.current = { remainingSec: safeSec, shouldRun: true, customTotal: safeSec };
    setMode(MODES.pomodoro);
    modeRef.current = MODES.pomodoro;
    setTimeLeft(safeSec);
    timeLeftRef.current = safeSec;
    setCustomDurationSec(safeSec);
    customDurationRef.current = safeSec;
    if (blockSubject) setSubject(blockSubject);
    if (intent) setSessionIntent(intent);
    setIsRunning(true);
  }, [resetSessionMeta]);

  const totalDuration = customDurationSec || durations[mode] || 1;
  const progress =
    mode === MODES.stopwatch || mode === MODES.flowtime
      ? 0
      : (totalDuration - timeLeft) / totalDuration;
  const earnedBreakSec = mode === MODES.flowtime ? Math.max(60, Math.round(timeLeft / 5)) : 0;

  return {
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
    play,
    pause,
    reset,
    saveAndReset,
    skip,
    switchMode,
    syncToRoom,
    MODES,
    totalDuration,
    sessionStart,
  };
};
