import React, { useMemo } from 'react';

const formatHourShort = (h) => {
  if (h === 0) return '12a';
  if (h === 12) return '12p';
  return h < 12 ? `${h}a` : `${h - 12}p`;
};

const formatDurationShort = (sec) => {
  if (!sec) return '0m';
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
};

const FocusInsights = ({ sessions = [], thisWeekFocusTime = 0, lastWeekFocusTime = 0 }) => {
  const analytics = useMemo(() => {
    const hourlySeconds = new Array(24).fill(0);
    const hourlyDistractions = new Array(24).fill(0);
    const reasonCounts = {};

    const lengthBuckets = [
      { label: '<25m', min: 0, max: 25 * 60, count: 0, cleanCount: 0, totalSec: 0 },
      { label: '25–45m', min: 25 * 60, max: 45 * 60, count: 0, cleanCount: 0, totalSec: 0 },
      { label: '45–60m', min: 45 * 60, max: 60 * 60, count: 0, cleanCount: 0, totalSec: 0 },
      { label: '60m+', min: 60 * 60, max: Infinity, count: 0, cleanCount: 0, totalSec: 0 },
    ];

    let totalDistractions = 0;
    let distractionFreeCount = 0;
    let strictBrokenCount = 0;

    sessions.forEach((s) => {
      const dur = Number(s.duration) || 0;
      const dCount = Number(s.distractionCount) || (Array.isArray(s.distractions) ? s.distractions.length : 0);
      totalDistractions += dCount;
      if (dCount === 0) distractionFreeCount += 1;
      if (s.strictBroken) strictBrokenCount += 1;

      if (s.timestamp) {
        const hour = new Date(s.timestamp).getHours();
        if (hour >= 0 && hour < 24) {
          hourlySeconds[hour] += dur;
          hourlyDistractions[hour] += dCount;
        }
      }

      if (Array.isArray(s.distractions)) {
        s.distractions.forEach((item) => {
          const reason = typeof item === 'string' ? item : item?.reason || 'Other';
          reasonCounts[reason] = (reasonCounts[reason] || 0) + 1;
        });
      }

      const bucket = lengthBuckets.find((b) => dur >= b.min && dur < b.max) || lengthBuckets[3];
      bucket.count += 1;
      bucket.totalSec += dur;
      if (dCount === 0) bucket.cleanCount += 1;
    });

    const maxHourSec = Math.max(...hourlySeconds, 1);
    const peakHourIdx = hourlySeconds.indexOf(Math.max(...hourlySeconds));
    const hasHourlyData = hourlySeconds[peakHourIdx] > 0;

    const topReasons = Object.entries(reasonCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    const bestLengthBucket = lengthBuckets
      .filter((b) => b.count > 0)
      .sort((a, b) => b.totalSec - a.totalSec)[0] || null;

    const distractionFreePct =
      sessions.length > 0 ? Math.round((distractionFreeCount / sessions.length) * 100) : 100;

    const wowDeltaPct =
      lastWeekFocusTime > 0
        ? Math.round(((thisWeekFocusTime - lastWeekFocusTime) / lastWeekFocusTime) * 100)
        : thisWeekFocusTime > 0
          ? 100
          : 0;

    return {
      hourlySeconds,
      maxHourSec,
      peakHourLabel: hasHourlyData ? `${formatHourShort(peakHourIdx)}–${formatHourShort((peakHourIdx + 1) % 24)}` : '—',
      lengthBuckets,
      bestLengthBucket,
      totalDistractions,
      distractionFreePct,
      strictBrokenCount,
      topReasons,
      wowDeltaPct,
    };
  }, [sessions, thisWeekFocusTime, lastWeekFocusTime]);

  return (
    <section className="glass-card fs-insights-card" aria-label="Peak Focus Hours and Energy Insights">
      <div className="section-header">
        <div>
          <span className="section-title">Peak Focus & Energy Insights</span>
          <span className="section-sub" style={{ display: 'block', marginTop: 2 }}>
            Derived from your recorded session timestamps, block lengths, and distraction logs
          </span>
        </div>
        <span className={`fs-wow-delta tabular-nums ${analytics.wowDeltaPct >= 0 ? 'is-up' : 'is-down'}`}>
          {analytics.wowDeltaPct >= 0 ? `+${analytics.wowDeltaPct}%` : `${analytics.wowDeltaPct}%`} vs last week
        </span>
      </div>

      {/* Key Insight Metrics Row */}
      <div className="fs-insights-kpi-grid">
        <div className="fs-insight-kpi">
          <span className="fs-insight-kpi-label">Peak Focus Window</span>
          <strong className="fs-insight-kpi-val tabular-nums">{analytics.peakHourLabel}</strong>
        </div>
        <div className="fs-insight-kpi">
          <span className="fs-insight-kpi-label">Strongest Block Length</span>
          <strong className="fs-insight-kpi-val tabular-nums">
            {analytics.bestLengthBucket ? analytics.bestLengthBucket.label : '—'}
          </strong>
        </div>
        <div className="fs-insight-kpi">
          <span className="fs-insight-kpi-label">Distraction-Free Rate</span>
          <strong className="fs-insight-kpi-val tabular-nums">{analytics.distractionFreePct}%</strong>
        </div>
        <div className="fs-insight-kpi">
          <span className="fs-insight-kpi-label">Logged Distractions</span>
          <strong className="fs-insight-kpi-val tabular-nums">{analytics.totalDistractions}</strong>
        </div>
      </div>

      {/* 24-Hour Focus Energy Distribution */}
      <div className="fs-hourly-chart-wrap">
        <div className="fs-hourly-chart-title">24-Hour Focus Distribution</div>
        <div className="fs-hourly-bars" role="img" aria-label="24 hour focus distribution bar chart">
          {analytics.hourlySeconds.map((sec, hour) => {
            const heightPct = sec > 0 ? Math.max(8, Math.round((sec / analytics.maxHourSec) * 100)) : 3;
            return (
              <div
                key={hour}
                className="fs-hour-col"
                title={`${formatHourShort(hour)}: ${formatDurationShort(sec)}`}
              >
                <div className="fs-hour-bar-track">
                  <div
                    className={`fs-hour-bar-fill ${sec > 0 ? 'has-data' : ''}`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                {hour % 3 === 0 && <span className="fs-hour-tick tabular-nums">{formatHourShort(hour)}</span>}
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom split: Block Length Performance + Top Distraction Triggers */}
      <div className="fs-insights-bottom-grid">
        <div className="fs-insight-subpanel">
          <div className="fs-hourly-chart-title">Optimal Session Length</div>
          <div className="fs-bucket-list">
            {analytics.lengthBuckets.map((b) => (
              <div key={b.label} className="fs-bucket-row tabular-nums">
                <span className="fs-bucket-name">{b.label}</span>
                <span className="fs-bucket-meta">
                  {b.count} {b.count === 1 ? 'session' : 'sessions'} · {formatDurationShort(b.totalSec)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="fs-insight-subpanel">
          <div className="fs-hourly-chart-title">Top Distraction Triggers</div>
          {analytics.topReasons.length === 0 ? (
            <p className="fs-insight-empty">
              No distractions logged yet. Use the Distracted button on the timer to uncover focus leaks.
            </p>
          ) : (
            <div className="fs-bucket-list">
              {analytics.topReasons.map(([reason, count]) => (
                <div key={reason} className="fs-bucket-row tabular-nums">
                  <span className="fs-bucket-name">{reason}</span>
                  <span className="fs-bucket-meta">
                    {count} {count === 1 ? 'time' : 'times'}
                  </span>
                </div>
              ))}
              {analytics.strictBrokenCount > 0 && (
                <div className="fs-bucket-row tabular-nums">
                  <span className="fs-bucket-name">Strict Mode tab switches</span>
                  <span className="fs-bucket-meta">{analytics.strictBrokenCount} sessions</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

export default FocusInsights;
