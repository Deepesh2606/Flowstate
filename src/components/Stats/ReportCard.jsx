import React, { useRef, useState } from 'react';

const fmt = (secs) => {
  if (!secs) return '0m';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
};

/**
 * Weekly focus report card modal with share canvas and Markdown digest export.
 */
const ReportCard = ({
  isOpen,
  onClose,
  weeklyData,
  subjectBreakdown,
  currentStreak,
  totalFocusTime,
  totalSessions,
  lastWeekFocusTime = 0,
}) => {
  const canvasRef = useRef(null);
  const [copiedMd, setCopiedMd] = useState(false);

  if (!isOpen) return null;

  const thisWeekTotal = weeklyData?.reduce((acc, d) => acc + d.total, 0) || 0;
  const wowDelta =
    lastWeekFocusTime > 0
      ? Math.round(((thisWeekTotal - lastWeekFocusTime) / lastWeekFocusTime) * 100)
      : thisWeekTotal > 0
        ? 100
        : 0;
  const bestDay = weeklyData?.reduce((best, d) => (d.total > (best?.total || 0) ? d : best), null);
  const topSubject = subjectBreakdown?.[0];

  const handleCopyMarkdown = async () => {
    const lines = [
      `# FLOWSTATE Weekly Focus Digest`,
      '',
      `- **This Week:** ${fmt(thisWeekTotal)} (${wowDelta >= 0 ? `+${wowDelta}%` : `${wowDelta}%`} vs last week)`,
      `- **Current Streak:** ${currentStreak} days`,
      `- **Total Sessions:** ${totalSessions}`,
      `- **All-Time Focus:** ${fmt(totalFocusTime)}`,
      bestDay ? `- **Best Day:** ${bestDay.label} (${fmt(bestDay.total)})` : '',
      topSubject ? `- **Top Subject:** ${topSubject.subject} (${fmt(topSubject.total)})` : '',
      '',
      '## Daily Breakdown',
      ...(weeklyData || []).map((d) => `- ${d.date} (${d.label}): ${fmt(d.total)}`),
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;

    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0f172a');
    bg.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#06b6d4';
    ctx.font = 'bold 18px system-ui';
    ctx.fillText('FLOWSTATE', 32, 44);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '13px system-ui';
    ctx.fillText(`Weekly Focus Report (${wowDelta >= 0 ? `+${wowDelta}%` : `${wowDelta}%`} WoW)`, 32, 64);

    const stats = [
      ['This Week', fmt(thisWeekTotal)],
      ['Sessions', String(totalSessions)],
      ['Streak', `${currentStreak} days`],
      ['Top Subject', topSubject?.subject || '—'],
    ];

    stats.forEach(([label, value], i) => {
      const x = 32 + (i % 2) * 200;
      const y = 110 + Math.floor(i / 2) * 70;
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.beginPath();
      ctx.roundRect(x, y, 170, 55, 8);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = '11px system-ui';
      ctx.fillText(label.toUpperCase(), x + 12, y + 20);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px system-ui';
      ctx.fillText(value, x + 12, y + 42);
    });

    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.font = '11px system-ui';
    ctx.fillText('flowstate.app', 32, H - 20);

    const link = document.createElement('a');
    link.download = 'flowstate-report.png';
    link.href = canvas.toDataURL();
    link.click();
  };

  return (
    <div className="report-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Weekly Focus Report">
      <div className="report-card" onClick={(e) => e.stopPropagation()}>
        <div className="report-header">
          <div className="report-title">Weekly Focus Report</div>
          <button type="button" className="drawer-close" onClick={onClose} aria-label="Close report">
            ✕
          </button>
        </div>

        <div className="report-grid">
          <div className="report-stat">
            <div className="report-stat-label">This Week</div>
            <div className="report-stat-value tabular-nums">{fmt(thisWeekTotal)}</div>
          </div>
          <div className="report-stat">
            <div className="report-stat-label">vs Last Week</div>
            <div className="report-stat-value tabular-nums">
              {wowDelta >= 0 ? `+${wowDelta}%` : `${wowDelta}%`}
            </div>
          </div>
          <div className="report-stat">
            <div className="report-stat-label">Current Streak</div>
            <div className="report-stat-value tabular-nums">{currentStreak} days</div>
          </div>
          <div className="report-stat">
            <div className="report-stat-label">All-Time Focus</div>
            <div className="report-stat-value tabular-nums">{fmt(totalFocusTime)}</div>
          </div>
        </div>

        {bestDay && (
          <div className="report-insight">
            <span>
              Best day this week: <strong>{bestDay.label}</strong> — {fmt(bestDay.total)}
            </span>
          </div>
        )}
        {topSubject && (
          <div className="report-insight">
            <span>
              Most focused on: <strong>{topSubject.subject}</strong> — {fmt(topSubject.total)} total
            </span>
          </div>
        )}

        <div className="fs-report-actions">
          <button type="button" className="report-download-btn" onClick={handleDownload}>
            Download PNG Card
          </button>
          <button type="button" className="fs-subtle-btn fs-report-md-btn" onClick={handleCopyMarkdown}>
            {copiedMd ? 'Markdown Copied' : 'Copy Markdown Digest'}
          </button>
        </div>

        <canvas ref={canvasRef} width={440} height={260} style={{ display: 'none' }} />
      </div>
    </div>
  );
};

export default ReportCard;
