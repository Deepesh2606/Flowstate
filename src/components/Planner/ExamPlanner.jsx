import React, { useMemo, useState } from 'react';
import { IconSparkles, IconPlay, IconRefreshCw } from '../Icons';

const toLocalDate = (value) => {
  if (!value) return null;
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const daysUntil = (value) => {
  const target = toLocalDate(value);
  if (!target) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today) / 86400000);
};

const countdownLabel = (days) => {
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 0) return `${Math.abs(days)}d ago`;
  return `${days} days left`;
};

const getUrgencyClass = (days) => {
  if (days < 0) return 'is-past';
  if (days <= 7) return 'is-urgent';
  if (days <= 14) return 'is-soon';
  if (days <= 30) return 'is-medium';
  return 'is-far';
};

const dateKey = (date) =>
  [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');

const buildFallbackBlueprint = (examTitle, examDate, topicsList, dailyMinutes) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = toLocalDate(examDate) || new Date(today.getTime() + 7 * 86400000);
  const totalDays = Math.max(1, Math.min(21, Math.round((target - today) / 86400000) || 1));
  const cleanTopics = topicsList.length ? topicsList : [`${examTitle} Core Review`, 'Practice Problems', 'Timed Mock Test'];

  const days = Array.from({ length: totalDays }, (_, idx) => {
    const d = new Date(today.getTime() + idx * 86400000);
    const topic = cleanTopics[idx % cleanTopics.length];
    const phase =
      idx === totalDays - 1
        ? 'Final active recall check and light error review'
        : idx >= totalDays - 3
          ? `Timed practice set and weak-spot drills on ${topic}`
          : `Deep focus study and active recall summary for ${topic}`;
    return {
      id: `bp_${Date.now()}_${idx}`,
      date: dateKey(d),
      focusTopic: topic,
      action: phase,
      targetMinutes: dailyMinutes,
      done: false,
    };
  });

  return {
    strategyNote: `Structured ${totalDays}-day cadence balancing concept mastery and active recall.`,
    days,
  };
};

const ExamPlanner = ({
  exams = [],
  onChange,
  showExamDeadline = true,
  onToggleShow = () => {},
  onLaunchBlock,
}) => {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [topicsInput, setTopicsInput] = useState('');
  const [dailyMinutes, setDailyMinutes] = useState(60);
  const [monthOffset, setMonthOffset] = useState(0);
  const [expandedExamId, setExpandedExamId] = useState(null);
  const [generatingId, setGeneratingId] = useState(null);
  const [blueprintError, setBlueprintError] = useState('');

  const sortedExams = useMemo(
    () => [...exams].sort((a, b) => a.date.localeCompare(b.date)),
    [exams]
  );

  const calendar = useMemo(() => {
    const current = new Date();
    const view = new Date(current.getFullYear(), current.getMonth() + monthOffset, 1);
    const startPadding = view.getDay();
    const totalDays = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
    const cells = Array.from({ length: startPadding + totalDays }, (_, index) => {
      const day = index - startPadding + 1;
      return day > 0 ? new Date(view.getFullYear(), view.getMonth(), day) : null;
    });
    return { view, cells };
  }, [monthOffset]);

  const addExam = (event) => {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || !date) return;
    const topics = topicsInput
      .split(/[,\n]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 20);
    const newId = `${Date.now()}-${cleanTitle}`;
    onChange([
      ...exams,
      {
        id: newId,
        title: cleanTitle,
        date,
        topics,
        dailyMinutes: Number(dailyMinutes) || 60,
        blueprint: null,
      },
    ]);
    setTitle('');
    setDate('');
    setTopicsInput('');
    setExpandedExamId(newId);
  };

  const removeExam = (id) => onChange(exams.filter((exam) => exam.id !== id));

  const updateExam = (id, patch) => {
    onChange(exams.map((exam) => (exam.id === id ? { ...exam, ...patch } : exam)));
  };

  const handleGenerateBlueprint = async (exam) => {
    setGeneratingId(exam.id);
    setBlueprintError('');
    const topicsList = Array.isArray(exam.topics) ? exam.topics : [];
    const mins = Number(exam.dailyMinutes) || 60;

    try {
      const res = await fetch('/api/gemini/study-blueprint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examTitle: exam.title,
          examDate: exam.date,
          topics: topicsList,
          dailyMinutes: mins,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(data.days) || data.days.length === 0) {
        throw new Error(data.error || 'fallback');
      }
      const normalizedDays = data.days.map((d, idx) => ({
        id: `bp_${Date.now()}_${idx}`,
        date: d.date,
        focusTopic: d.focusTopic,
        action: d.action,
        targetMinutes: Number(d.targetMinutes) || mins,
        done: false,
      }));
      updateExam(exam.id, {
        blueprint: {
          strategyNote: data.strategyNote || '',
          days: normalizedDays,
          generatedAt: Date.now(),
        },
      });
      setExpandedExamId(exam.id);
    } catch {
      const fallback = buildFallbackBlueprint(exam.title, exam.date, topicsList, mins);
      updateExam(exam.id, {
        blueprint: {
          ...fallback,
          generatedAt: Date.now(),
        },
      });
      setExpandedExamId(exam.id);
    } finally {
      setGeneratingId(null);
    }
  };

  const handleToggleDayDone = (exam, dayId) => {
    if (!exam.blueprint?.days) return;
    const nextDays = exam.blueprint.days.map((d) =>
      d.id === dayId ? { ...d, done: !d.done } : d
    );
    updateExam(exam.id, { blueprint: { ...exam.blueprint, days: nextDays } });
  };

  const handleRebalanceMissed = (exam) => {
    if (!exam.blueprint?.days?.length) return;
    const todayStr = dateKey(new Date());
    const completed = exam.blueprint.days.filter((d) => d.done);
    const remaining = exam.blueprint.days.filter((d) => !d.done);
    if (remaining.length === 0) return;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = toLocalDate(exam.date) || new Date(today.getTime() + remaining.length * 86400000);
    const availableDays = Math.max(1, Math.round((target - today) / 86400000) + 1);

    const redistributed = remaining.map((item, idx) => {
      const offset = Math.floor((idx * availableDays) / remaining.length);
      const nextDate = new Date(today.getTime() + Math.min(offset, availableDays - 1) * 86400000);
      return {
        ...item,
        date: dateKey(nextDate) < todayStr ? todayStr : dateKey(nextDate),
      };
    });

    const merged = [...completed, ...redistributed].sort((a, b) => a.date.localeCompare(b.date));
    updateExam(exam.id, {
      blueprint: {
        ...exam.blueprint,
        strategyNote: `Rebalanced ${remaining.length} open milestones across ${availableDays} remaining days.`,
        days: merged,
      },
    });
  };

  const todayStr = dateKey(new Date());

  return (
    <section className="exam-planner" aria-label="Exam calendar and smart study blueprint">
      <div className="exam-planner-heading">
        <div>
          <span className="exam-planner-eyebrow">SMART BLUEPRINT</span>
          <h2>Exam Countdowns & Plans</h2>
        </div>
        <div className="fs-exam-home-toggle">
          <span>Show on Timer</span>
          <label className="ios-toggle">
            <input
              type="checkbox"
              checked={showExamDeadline}
              onChange={(e) => onToggleShow(e.target.checked)}
            />
            <span className="ios-toggle-slider" />
          </label>
        </div>
      </div>

      <form className="exam-form fs-exam-form-extended" onSubmit={addExam}>
        <div className="fs-exam-form-row">
          <label className="sr-only" htmlFor="exam-title">Exam name</label>
          <input
            id="exam-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Exam or deadline (e.g. Organic Chem Final)"
            maxLength={60}
          />
          <label className="sr-only" htmlFor="exam-date">Exam date</label>
          <input
            id="exam-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label="Exam date"
          />
          <select
            value={dailyMinutes}
            onChange={(e) => setDailyMinutes(Number(e.target.value))}
            className="fs-inline-select"
            aria-label="Daily study minutes"
          >
            {[30, 45, 60, 90, 120, 180].map((m) => (
              <option key={m} value={m}>{m}m / day</option>
            ))}
          </select>
          <button type="submit" disabled={!title.trim() || !date}>Add Exam</button>
        </div>
        <input
          type="text"
          className="fs-exam-topics-input"
          value={topicsInput}
          onChange={(e) => setTopicsInput(e.target.value)}
          placeholder="Syllabus topics (comma-separated, e.g. Alkenes, Stereochemistry, Reaction Mechanisms)"
          maxLength={400}
        />
      </form>

      {blueprintError && <div className="fs-inline-alert">{blueprintError}</div>}

      {sortedExams.length > 0 ? (
        <div className="exam-countdowns">
          {sortedExams.map((exam) => {
            const days = daysUntil(exam.date);
            const urgencyClass = getUrgencyClass(days);
            const isExpanded = expandedExamId === exam.id;
            const bpDays = exam.blueprint?.days || [];
            const completedCount = bpDays.filter((d) => d.done).length;
            const missedCount = bpDays.filter((d) => !d.done && d.date < todayStr).length;

            return (
              <article className={`exam-countdown fs-exam-card ${urgencyClass}`} key={exam.id}>
                <div className="fs-exam-card-top">
                  <div className="exam-countdown-copy">
                    <strong>{exam.title}</strong>
                    <span>
                      {toLocalDate(exam.date)?.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                      {' · '}
                      {exam.dailyMinutes || 60}m/day
                      {bpDays.length > 0 && ` · ${completedCount}/${bpDays.length} done`}
                    </span>
                  </div>
                  <div className="exam-countdown-side">
                    <b>{countdownLabel(days)}</b>
                    <button
                      type="button"
                      className="fs-blueprint-gen-btn"
                      onClick={() => handleGenerateBlueprint(exam)}
                      disabled={generatingId === exam.id}
                    >
                      <IconSparkles size={13} />
                      <span>{generatingId === exam.id ? 'Planning...' : bpDays.length ? 'Regenerate' : 'Smart Blueprint'}</span>
                    </button>
                    {bpDays.length > 0 && (
                      <button
                        type="button"
                        className="fs-subtle-btn fs-bp-toggle-btn"
                        onClick={() => setExpandedExamId(isExpanded ? null : exam.id)}
                      >
                        {isExpanded ? 'Hide Plan' : 'View Plan'}
                      </button>
                    )}
                    <button type="button" onClick={() => removeExam(exam.id)} aria-label={`Remove ${exam.title}`}>×</button>
                  </div>
                </div>

                {isExpanded && bpDays.length > 0 && (
                  <div className="fs-blueprint-panel">
                    <div className="fs-blueprint-bar">
                      <span className="fs-blueprint-strategy">
                        {exam.blueprint.strategyNote || 'Daily study milestones'}
                      </span>
                      {missedCount > 0 && (
                        <button
                          type="button"
                          className="fs-rebalance-btn"
                          onClick={() => handleRebalanceMissed(exam)}
                        >
                          <IconRefreshCw size={12} />
                          <span>Rebalance {missedCount} Missed {missedCount === 1 ? 'Day' : 'Days'}</span>
                        </button>
                      )}
                    </div>

                    <div className="fs-blueprint-days">
                      {bpDays.map((item) => {
                        const isMissed = !item.done && item.date < todayStr;
                        return (
                          <div
                            key={item.id}
                            className={`fs-bp-day ${item.done ? 'is-done' : ''} ${isMissed ? 'is-missed' : ''}`}
                          >
                            <label className="fs-bp-check-wrap">
                              <input
                                type="checkbox"
                                checked={Boolean(item.done)}
                                onChange={() => handleToggleDayDone(exam, item.id)}
                              />
                              <span className="fs-bp-date">{item.date}</span>
                            </label>
                            <div className="fs-bp-copy">
                              <strong>{item.focusTopic}</strong>
                              <span>{item.action}</span>
                            </div>
                            <div className="fs-bp-right">
                              <span className="fs-bp-mins">{item.targetMinutes}m</span>
                              {onLaunchBlock && !item.done && (
                                <button
                                  type="button"
                                  className="fs-tb-start-btn"
                                  onClick={() =>
                                    onLaunchBlock({
                                      subject: exam.title,
                                      durationSec: (item.targetMinutes || 45) * 60,
                                      intent: `${item.focusTopic}: ${item.action}`,
                                    })
                                  }
                                  title="Start timer for this study block"
                                >
                                  <IconPlay size={11} />
                                  <span>Start</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="exam-empty-state">Add an exam, topics, and daily study budget to generate a smart day-by-day study blueprint.</p>
      )}

      <div className="exam-calendar" aria-label={`${calendar.view.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })} calendar`}>
        <div className="exam-calendar-header">
          <button type="button" onClick={() => setMonthOffset((value) => value - 1)} aria-label="Previous month">‹</button>
          <strong>{calendar.view.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
          <button type="button" onClick={() => setMonthOffset((value) => value + 1)} aria-label="Next month">›</button>
        </div>
        <div className="exam-calendar-grid">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, index) => <span className="exam-weekday" key={`${day}-${index}`}>{day}</span>)}
          {calendar.cells.map((cell, index) => {
            if (!cell) return <span className="exam-calendar-day is-empty" key={`empty-${index}`} />;
            const key = dateKey(cell);
            const exam = exams.find((item) => item.date === key);
            const isToday = key === dateKey(new Date());
            const isSelected = key === date;
            return (
              <button
                type="button"
                key={key}
                title={exam?.title || 'Select date'}
                onClick={() => setDate(key)}
                className={`exam-calendar-day ${isToday ? 'is-today' : ''} ${exam ? 'has-exam' : ''} ${isSelected ? 'is-selected' : ''}`}
                style={{ cursor: 'pointer', border: 'none', background: isSelected ? 'var(--accent)' : 'transparent', color: isSelected ? '#fff' : 'inherit' }}
              >
                {cell.getDate()}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default ExamPlanner;
