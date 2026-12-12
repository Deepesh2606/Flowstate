import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { subscribeSessions } from '../firebase/firestore';

const FREEZE_STORAGE_KEY = 'flowstate_streak_freezes_v1';
const FREEZE_EVENT = 'flowstate:streak-freezes-updated';

const getDateNDaysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().split('T')[0];
};

const loadUsedFreezes = () => {
  try {
    const raw = localStorage.getItem(FREEZE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const useStats = () => {
  const { currentUser } = useAuth();
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [usedFreezeDates, setUsedFreezeDates] = useState(loadUsedFreezes);

  useEffect(() => {
    const syncFreezes = () => setUsedFreezeDates(loadUsedFreezes());
    window.addEventListener(FREEZE_EVENT, syncFreezes);
    window.addEventListener('storage', syncFreezes);
    return () => {
      window.removeEventListener(FREEZE_EVENT, syncFreezes);
      window.removeEventListener('storage', syncFreezes);
    };
  }, []);

  useEffect(() => {
    if (!currentUser) {
      try {
        const saved = JSON.parse(localStorage.getItem('flowstate_guest_sessions') || '[]');
        setSessions(saved);
      } catch {
        setSessions([]);
      }
      setLoading(false);

      const handleGuestUpdate = () => {
        try {
          const saved = JSON.parse(localStorage.getItem('flowstate_guest_sessions') || '[]');
          setSessions(saved);
        } catch {
          // ignore
        }
      };
      window.addEventListener('flowstate_guest_sessions_updated', handleGuestUpdate);
      return () => window.removeEventListener('flowstate_guest_sessions_updated', handleGuestUpdate);
    }
    setLoading(true);
    const unsub = subscribeSessions(currentUser.uid, (data, err) => {
      setSessions(data || []);
      setLoading(false);
      if (err) console.error('Stats loading error:', err);
    });
    return unsub;
  }, [currentUser]);

  const today = new Date().toISOString().split('T')[0];
  const yesterday = getDateNDaysAgo(1);

  // Today's total focus time (seconds)
  const todayFocusTime = sessions
    .filter((s) => s.date === today)
    .reduce((acc, s) => acc + (s.duration || 0), 0);

  // Weekly data (last 7 days)
  const weeklyData = Array.from({ length: 7 }, (_, i) => {
    const date = getDateNDaysAgo(6 - i);
    const total = sessions
      .filter((s) => s.date === date)
      .reduce((acc, s) => acc + (s.duration || 0), 0);
    const label = new Date(date + 'T00:00:00').toLocaleDateString('en', { weekday: 'short' });
    return { date, label, total };
  });

  const thisWeekFocusTime = weeklyData.reduce((acc, d) => acc + d.total, 0);

  const lastWeekStart = getDateNDaysAgo(13);
  const lastWeekEnd = getDateNDaysAgo(7);
  const lastWeekFocusTime = sessions
    .filter((s) => s.date >= lastWeekStart && s.date <= lastWeekEnd)
    .reduce((acc, s) => acc + (s.duration || 0), 0);

  // Subject breakdown (all time)
  const subjectMap = {};
  sessions.forEach((s) => {
    if (!s.subject) return;
    subjectMap[s.subject] = (subjectMap[s.subject] || 0) + (s.duration || 0);
  });
  const subjectBreakdown = Object.entries(subjectMap)
    .map(([subject, total]) => ({ subject, total }))
    .sort((a, b) => b.total - a.total);

  // Streak Freeze Token calculation: earn 1 token for every 5 unique active study days (+1 starter token)
  const uniqueStudyDates = [...new Set(sessions.map((s) => s.date).filter(Boolean))];
  const earnedFreezeTokens = 1 + Math.floor(uniqueStudyDates.length / 5);
  const freezeTokensAvailable = Math.max(0, earnedFreezeTokens - usedFreezeDates.length);

  const hasStudiedYesterday = uniqueStudyDates.includes(yesterday);
  const yesterdayAlreadyFrozen = usedFreezeDates.includes(yesterday);
  const canFreezeYesterday =
    !hasStudiedYesterday && !yesterdayAlreadyFrozen && freezeTokensAvailable > 0;

  const consumeStreakFreeze = useCallback(
    (targetDate = yesterday) => {
      if (!targetDate) return false;
      const currentUsed = loadUsedFreezes();
      if (currentUsed.includes(targetDate)) return false;
      if (earnedFreezeTokens - currentUsed.length <= 0) return false;
      const next = [...currentUsed, targetDate];
      try {
        localStorage.setItem(FREEZE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      setUsedFreezeDates(next);
      window.dispatchEvent(new Event(FREEZE_EVENT));
      return true;
    },
    [earnedFreezeTokens, yesterday]
  );

  // Streak calculation (merges study dates and frozen bridge dates)
  const calculateStreaks = () => {
    const bridgedDates = [...new Set([...uniqueStudyDates, ...usedFreezeDates])].sort().reverse();
    let current = 0;
    let longest = 0;
    let streak = 0;
    let prev = null;

    for (const dateStr of bridgedDates) {
      const d = new Date(dateStr + 'T00:00:00');
      if (!prev) {
        const todayDate = new Date(today + 'T00:00:00');
        const diffDays = Math.round((todayDate - d) / 86400000);
        if (diffDays <= 1) streak = 1;
        else break;
      } else {
        const prevDate = new Date(prev + 'T00:00:00');
        const diffDays = Math.round((prevDate - d) / 86400000);
        if (diffDays === 1) streak++;
        else break;
      }
      prev = dateStr;
    }

    current = streak;

    let tempStreak = 0;
    let tempPrev = null;
    for (const dateStr of [...bridgedDates].reverse()) {
      if (!tempPrev) {
        tempStreak = 1;
      } else {
        const prevDate = new Date(tempPrev + 'T00:00:00');
        const currDate = new Date(dateStr + 'T00:00:00');
        const diffDays = Math.round((currDate - prevDate) / 86400000);
        if (diffDays === 1) tempStreak++;
        else tempStreak = 1;
      }
      longest = Math.max(longest, tempStreak);
      tempPrev = dateStr;
    }

    return { current, longest };
  };

  const { current: currentStreak, longest: longestStreak } = calculateStreaks();

  // Daily focus map (last 365 days for Deep Work Heatmap)
  const monthlyData = (() => {
    const result = {};
    const now = new Date();
    for (let i = 364; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      result[`${y}-${m}-${day}`] = 0;
    }
    sessions.forEach((s) => {
      if (s.date && result[s.date] !== undefined) {
        result[s.date] += s.duration || 0;
      }
    });
    return result;
  })();

  // Best time of day (2-hour window)
  const bestTimeOfDay = (() => {
    const buckets = new Array(12).fill(0);
    sessions.forEach((s) => {
      if (!s.timestamp) return;
      const hour = new Date(s.timestamp).getHours();
      const bucket = Math.floor(hour / 2);
      buckets[bucket] += s.duration || 0;
    });
    const maxIdx = buckets.indexOf(Math.max(...buckets));
    if (buckets[maxIdx] === 0) return null;
    const startH = maxIdx * 2;
    const endH = startH + 2;
    const fmt = (h) => {
      const ampm = h >= 12 ? 'pm' : 'am';
      return `${h % 12 === 0 ? 12 : h % 12}${ampm}`;
    };
    return { label: `${fmt(startH)}–${fmt(endH)}`, totalSeconds: buckets[maxIdx] };
  })();

  // Weekly subject trend (last 4 weeks, top subjects)
  const weeklySubjectTrend = (() => {
    const weeks = [0, 1, 2, 3]
      .map((w) => {
        const weekStart = new Date();
        weekStart.setDate(weekStart.getDate() - (w * 7 + 6));
        const weekEnd = new Date();
        weekEnd.setDate(weekEnd.getDate() - w * 7);
        return {
          start: weekStart.toISOString().split('T')[0],
          end: weekEnd.toISOString().split('T')[0],
          label: w === 0 ? 'This week' : `${w}w ago`,
        };
      })
      .reverse();

    const subjectSet = new Set(sessions.slice(0, 100).map((s) => s.subject).filter(Boolean));
    const topSubjects = [...subjectSet].slice(0, 3);

    return topSubjects.map((subj) => ({
      subject: subj,
      data: weeks.map((w) => ({
        label: w.label,
        total: sessions
          .filter((s) => s.subject === subj && s.date >= w.start && s.date <= w.end)
          .reduce((acc, s) => acc + (s.duration || 0), 0),
      })),
    }));
  })();

  const totalFocusTime = sessions.reduce((acc, s) => acc + (s.duration || 0), 0);

  return {
    sessions,
    loading,
    todayFocusTime,
    weeklyData,
    thisWeekFocusTime,
    lastWeekFocusTime,
    subjectBreakdown,
    currentStreak,
    longestStreak,
    totalSessions: sessions.length,
    monthlyData,
    bestTimeOfDay,
    weeklySubjectTrend,
    totalFocusTime,
    freezeTokensAvailable,
    usedFreezeDates,
    canFreezeYesterday,
    consumeStreakFreeze,
  };
};
