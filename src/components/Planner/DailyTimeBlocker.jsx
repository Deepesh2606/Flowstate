import React, { useState, useEffect, useMemo } from 'react';
import { useTasks } from '../../hooks/useTasks';
import { IconPlay, IconTrash, IconDownload } from '../Icons';

const BLOCKS_STORAGE_KEY = 'flowstate_timeblocks_v1';
const HOURS = Array.from({ length: 18 }, (_, i) => i + 6); // 06:00 to 23:00

const getTodayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const formatHourLabel = (hour) => {
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:00 ${suffix}`;
};

const pad2 = (n) => String(n).padStart(2, '0');

const escapeIcsText = (text) =>
  String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');

const formatIcsDateTime = (dateObj) =>
  `${dateObj.getFullYear()}${pad2(dateObj.getMonth() + 1)}${pad2(dateObj.getDate())}T${pad2(dateObj.getHours())}${pad2(dateObj.getMinutes())}00`;

const loadAllBlocks = () => {
  try {
    const raw = localStorage.getItem(BLOCKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const DailyTimeBlocker = ({ exams = [], onLaunchBlock }) => {
  const todayKey = useMemo(() => getTodayKey(), []);
  const { tasks } = useTasks();
  const [blocksByDate, setBlocksByDate] = useState(loadAllBlocks);

  // Quick-add custom block
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Deep Work');
  const [startHour, setStartHour] = useState(() => {
    const nowH = new Date().getHours();
    return Math.min(22, Math.max(6, nowH));
  });
  const [durationMin, setDurationMin] = useState(45);
  const [dragOverHour, setDragOverHour] = useState(null);
  const [nowMinutePct, setNowMinutePct] = useState(() => (new Date().getMinutes() / 60) * 100);
  const [currentHour, setCurrentHour] = useState(() => new Date().getHours());

  useEffect(() => {
    try {
      localStorage.setItem(BLOCKS_STORAGE_KEY, JSON.stringify(blocksByDate));
    } catch {
      // ignore
    }
  }, [blocksByDate]);

  useEffect(() => {
    const tick = setInterval(() => {
      const now = new Date();
      setCurrentHour(now.getHours());
      setNowMinutePct((now.getMinutes() / 60) * 100);
    }, 60000);
    return () => clearInterval(tick);
  }, []);

  const todayBlocks = useMemo(
    () => (blocksByDate[todayKey] || []).slice().sort((a, b) => a.startHour - b.startHour),
    [blocksByDate, todayKey]
  );

  const pendingTasks = useMemo(
    () => (tasks || []).filter((t) => !t.completed),
    [tasks]
  );

  const addBlock = ({ blockTitle, blockSubject, hour, minutes }) => {
    const cleanTitle = String(blockTitle || '').trim().slice(0, 100);
    if (!cleanTitle) return;
    const clampedHour = Math.min(23, Math.max(6, Number(hour) || 9));
    const clampedDuration = Math.min(180, Math.max(15, Number(minutes) || 45));
    const entry = {
      id: `tb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle,
      subject: String(blockSubject || 'Deep Work').trim().slice(0, 50) || 'Deep Work',
      startHour: clampedHour,
      durationMin: clampedDuration,
    };
    setBlocksByDate((prev) => ({
      ...prev,
      [todayKey]: [...(prev[todayKey] || []), entry],
    }));
  };

  const handleCreateCustom = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    addBlock({
      blockTitle: title,
      blockSubject: subject,
      hour: startHour,
      minutes: durationMin,
    });
    setTitle('');
  };

  const removeBlock = (id) => {
    setBlocksByDate((prev) => ({
      ...prev,
      [todayKey]: (prev[todayKey] || []).filter((b) => b.id !== id),
    }));
  };

  const handleDropOnHour = (e, hour) => {
    e.preventDefault();
    setDragOverHour(null);
    try {
      const payload = JSON.parse(e.dataTransfer.getData('application/json'));
      if (payload?.title) {
        addBlock({
          blockTitle: payload.title,
          blockSubject: payload.subject || 'Deep Work',
          hour,
          minutes: payload.durationMin || 45,
        });
      }
    } catch {
      // ignore invalid drag payload
    }
  };

  const handleExportIcs = () => {
    const nowStamp = formatIcsDateTime(new Date());
    const [year, month, day] = todayKey.split('-').map(Number);
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//FLOWSTATE//Study Schedule//EN',
      'CALSCALE:GREGORIAN',
    ];

    todayBlocks.forEach((block) => {
      const start = new Date(year, month - 1, day, block.startHour, 0, 0);
      const end = new Date(start.getTime() + block.durationMin * 60000);
      lines.push(
        'BEGIN:VEVENT',
        `UID:${block.id}@flowstate`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART:${formatIcsDateTime(start)}`,
        `DTEND:${formatIcsDateTime(end)}`,
        `SUMMARY:${escapeIcsText(`${block.subject}: ${block.title}`)}`,
        `DESCRIPTION:${escapeIcsText(`FLOWSTATE deep work block (${block.durationMin} min)`)}`,
        'END:VEVENT'
      );
    });

    (exams || []).forEach((exam) => {
      if (!exam.date) return;
      const compactDate = exam.date.replace(/-/g, '');
      lines.push(
        'BEGIN:VEVENT',
        `UID:exam-${exam.id}@flowstate`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART;VALUE=DATE:${compactDate}`,
        `SUMMARY:${escapeIcsText(`Exam: ${exam.title}`)}`,
        'END:VEVENT'
      );
    });

    lines.push('END:VCALENDAR');
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `flowstate-schedule-${todayKey}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const totalPlannedMin = todayBlocks.reduce((acc, b) => acc + (b.durationMin || 0), 0);

  return (
    <section className="fs-timeblocker" aria-label="Daily time-blocking schedule">
      <div className="fs-tb-header">
        <div>
          <span className="exam-planner-eyebrow">DAILY SCHEDULE</span>
          <h2>Time-Blocking Timeline</h2>
          <p className="fs-tb-sub">
            {todayBlocks.length} blocks planned · {Math.floor(totalPlannedMin / 60)}h {totalPlannedMin % 60}m total
          </p>
        </div>
        <button
          type="button"
          className="fs-subtle-btn"
          onClick={handleExportIcs}
          disabled={todayBlocks.length === 0 && (exams || []).length === 0}
          title="Download .ics calendar file for Apple Calendar, Outlook, or Google Calendar"
        >
          <IconDownload size={14} />
          <span>Export .ICS</span>
        </button>
      </div>

      {/* Quick Add Form */}
      <form className="fs-tb-form" onSubmit={handleCreateCustom}>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Schedule a deep work block..."
          maxLength={100}
          className="fs-tb-input"
        />
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Subject"
          maxLength={40}
          className="fs-tb-subject"
        />
        <select
          value={startHour}
          onChange={(e) => setStartHour(Number(e.target.value))}
          className="fs-inline-select"
          aria-label="Start hour"
        >
          {HOURS.map((h) => (
            <option key={h} value={h}>{formatHourLabel(h)}</option>
          ))}
        </select>
        <select
          value={durationMin}
          onChange={(e) => setDurationMin(Number(e.target.value))}
          className="fs-inline-select"
          aria-label="Duration in minutes"
        >
          {[25, 45, 50, 60, 90, 120].map((m) => (
            <option key={m} value={m}>{m}m</option>
          ))}
        </select>
        <button type="submit" className="fs-primary-btn" disabled={!title.trim()}>
          Add Block
        </button>
      </form>

      <div className="fs-tb-layout">
        {/* Pending Tasks Tray */}
        <div className="fs-tb-tasks-panel">
          <div className="fs-tb-panel-title">Pending Tasks (Drag or Schedule)</div>
          {pendingTasks.length === 0 ? (
            <p className="fs-tb-empty-note">
              No pending tasks. Open Tasks (T) to add items or create custom blocks above.
            </p>
          ) : (
            <div className="fs-tb-task-list">
              {pendingTasks.map((task) => (
                <div
                  key={task.id}
                  className="fs-tb-task-chip"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      'application/json',
                      JSON.stringify({
                        title: task.title || task.text,
                        subject: task.subject || 'Deep Work',
                        durationMin: 45,
                      })
                    );
                  }}
                >
                  <span className="fs-tb-task-text">{task.title || task.text}</span>
                  <button
                    type="button"
                    className="fs-tb-quick-place"
                    onClick={() =>
                      addBlock({
                        blockTitle: task.title || task.text,
                        blockSubject: task.subject || 'Deep Work',
                        hour: startHour,
                        minutes: durationMin,
                      })
                    }
                    title={`Place at ${formatHourLabel(startHour)}`}
                  >
                    + {formatHourLabel(startHour).replace(':00 ', '')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Hourly Grid */}
        <div className="fs-tb-timeline">
          {HOURS.map((hour) => {
            const slotBlocks = todayBlocks.filter((b) => b.startHour === hour);
            const isNowSlot = currentHour === hour;
            return (
              <div
                key={hour}
                className={`fs-tb-slot ${dragOverHour === hour ? 'is-drag-over' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverHour(hour);
                }}
                onDragLeave={() => setDragOverHour(null)}
                onDrop={(e) => handleDropOnHour(e, hour)}
              >
                <div className="fs-tb-hour-label">{formatHourLabel(hour)}</div>
                <div className="fs-tb-slot-body">
                  {isNowSlot && (
                    <div
                      className="fs-tb-now-line"
                      style={{ top: `${nowMinutePct}%` }}
                      aria-hidden="true"
                    />
                  )}
                  {slotBlocks.length === 0 ? (
                    <span className="fs-tb-slot-hint">Drop task here</span>
                  ) : (
                    slotBlocks.map((block) => (
                      <div key={block.id} className="fs-tb-block-card">
                        <div className="fs-tb-block-info">
                          <strong>{block.title}</strong>
                          <span>
                            {block.subject} · {block.durationMin} min
                          </span>
                        </div>
                        <div className="fs-tb-block-actions">
                          {onLaunchBlock && (
                            <button
                              type="button"
                              className="fs-tb-start-btn"
                              onClick={() =>
                                onLaunchBlock({
                                  subject: block.subject,
                                  durationSec: block.durationMin * 60,
                                  intent: block.title,
                                })
                              }
                            >
                              <IconPlay size={12} />
                              <span>Start</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="fs-icon-subtle-btn"
                            onClick={() => removeBlock(block.id)}
                            aria-label={`Remove ${block.title}`}
                          >
                            <IconTrash size={13} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default DailyTimeBlocker;
