import React from 'react';

const STAGES = [
  { minHours: 0, name: 'Quiet Courtyard', subtitle: 'Lay the first stone with your first focus block.' },
  { minHours: 2, name: 'First Sapling', subtitle: 'Roots are taking hold in your weekly sanctuary.' },
  { minHours: 5, name: 'Stone Lantern', subtitle: 'Steady cadence — a calm study rhythm is forming.' },
  { minHours: 10, name: 'Pavilion Canopy', subtitle: 'Deep work momentum is visible across the week.' },
  { minHours: 18, name: 'Timber Observatory', subtitle: 'Sustained focus mastery — your sanctuary is thriving.' },
  { minHours: 30, name: 'Zen Citadel', subtitle: 'Peak weekly discipline achieved.' },
];

const FocusSanctuary = ({
  thisWeekFocusTime = 0,
  freezeTokensAvailable = 0,
  canFreezeYesterday = false,
  onUseStreakFreeze,
}) => {
  const hours = thisWeekFocusTime / 3600;
  let stageIdx = 0;
  for (let i = STAGES.length - 1; i >= 0; i--) {
    if (hours >= STAGES[i].minHours) {
      stageIdx = i;
      break;
    }
  }
  const currentStage = STAGES[stageIdx];
  const nextStage = STAGES[stageIdx + 1] || null;
  const pctToNext = nextStage
    ? Math.min(100, Math.round(((hours - currentStage.minHours) / (nextStage.minHours - currentStage.minHours)) * 100))
    : 100;

  return (
    <section className="glass-card fs-sanctuary-card" aria-label="Focus Sanctuary and Streak Freezes">
      <div className="fs-sanctuary-grid">
        {/* Minimalist Dark-Matte Architectural & Botanical SVG */}
        <div className="fs-sanctuary-visual" aria-hidden="true">
          <svg viewBox="0 0 280 150" className="fs-sanctuary-svg">
            <defs>
              <linearGradient id="fsSkyGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgba(56, 189, 248, 0.16)" />
                <stop offset="100%" stopColor="rgba(12, 14, 18, 0.05)" />
              </linearGradient>
              <radialGradient id="fsMoonGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(224, 242, 254, 0.45)" />
                <stop offset="100%" stopColor="rgba(56, 189, 248, 0)" />
              </radialGradient>
            </defs>

            <rect x="0" y="0" width="280" height="150" rx="12" fill="url(#fsSkyGrad)" />

            {/* Subtle crescent/moon glow */}
            <circle cx="225" cy="36" r={16 + stageIdx * 3} fill="url(#fsMoonGlow)" />
            <circle cx="225" cy="36" r="8" fill="rgba(240, 249, 255, 0.78)" />

            {/* Ground terrace */}
            <line x1="20" y1="126" x2="260" y2="126" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
            <rect x="44" y="120" width="192" height="6" rx="2" fill="rgba(255,255,255,0.12)" />

            {/* Stage 1+: Botanical Sapling / Bonsai */}
            {stageIdx >= 1 && (
              <g stroke="rgba(110, 231, 183, 0.85)" fill="none" strokeWidth="2" strokeLinecap="round">
                <path d="M74 120 Q76 102 68 90" />
                <ellipse cx="62" cy="86" rx="9" ry="5" fill="rgba(52, 211, 153, 0.25)" />
                <ellipse cx="80" cy="94" rx="7" ry="4" fill="rgba(52, 211, 153, 0.2)" />
              </g>
            )}

            {/* Stage 2+: Stone Lantern */}
            {stageIdx >= 2 && (
              <g>
                <rect x="196" y="106" width="12" height="14" rx="1" fill="rgba(255,255,255,0.16)" />
                <rect x="198" y="96" width="8" height="10" rx="1" fill="rgba(56, 189, 248, 0.55)" />
                <polygon points="191,96 213,96 202,88" fill="rgba(255,255,255,0.28)" />
              </g>
            )}

            {/* Stage 3+: Pavilion Columns & Roof */}
            {stageIdx >= 3 && (
              <g>
                <rect x="108" y="80" width="64" height="40" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.2)" strokeWidth="1" />
                <line x1="118" y1="80" x2="118" y2="120" stroke="rgba(255,255,255,0.3)" strokeWidth="2" />
                <line x1="162" y1="80" x2="162" y2="120" stroke="rgba(255,255,255,0.3)" strokeWidth="2" />
                <polygon points="96,80 184,80 170,68 110,68" fill="rgba(56, 189, 248, 0.28)" stroke="rgba(186, 230, 253, 0.45)" strokeWidth="1" />
              </g>
            )}

            {/* Stage 4+: Upper Timber Observatory Tier */}
            {stageIdx >= 4 && (
              <g>
                <rect x="120" y="50" width="40" height="18" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.25)" strokeWidth="1" />
                <polygon points="112,50 168,50 156,40 124,40" fill="rgba(56, 189, 248, 0.38)" stroke="rgba(224, 242, 254, 0.55)" strokeWidth="1" />
                <rect x="135" y="55" width="10" height="8" rx="1" fill="rgba(56, 189, 248, 0.7)" />
              </g>
            )}

            {/* Stage 5: Zen Citadel Spire & Aurora Arc */}
            {stageIdx >= 5 && (
              <g>
                <line x1="140" y1="40" x2="140" y2="22" stroke="rgba(224, 242, 254, 0.85)" strokeWidth="2" />
                <circle cx="140" cy="20" r="3" fill="#38bdf8" />
                <path d="M32 60 Q140 18 248 56" fill="none" stroke="rgba(56, 189, 248, 0.28)" strokeWidth="1.2" strokeDasharray="4 4" />
              </g>
            )}
          </svg>
        </div>

        {/* Sanctuary Progression & Streak Freeze Controls */}
        <div className="fs-sanctuary-details">
          <div className="fs-sanctuary-eyebrow">
            FOCUS SANCTUARY · STAGE {stageIdx + 1} OF {STAGES.length}
          </div>
          <h3 className="fs-sanctuary-title">{currentStage.name}</h3>
          <p className="fs-sanctuary-sub">{currentStage.subtitle}</p>

          <div className="fs-sanctuary-progress">
            <div className="fs-sanctuary-progress-meta tabular-nums">
              <span>{hours.toFixed(1)}h focused this week</span>
              <span>{nextStage ? `Next: ${nextStage.name} (${nextStage.minHours}h)` : 'Max stage reached'}</span>
            </div>
            <div className="level-progress-track">
              <div className="level-progress-fill" style={{ width: `${pctToNext}%` }} />
            </div>
          </div>

          <div className="fs-freeze-row">
            <div className="fs-freeze-copy">
              <strong className="tabular-nums">
                {freezeTokensAvailable} Streak Freeze {freezeTokensAvailable === 1 ? 'Token' : 'Tokens'}
              </strong>
              <span>Earn 1 token every 5 active study days to protect your streak on rest days.</span>
            </div>
            {canFreezeYesterday && onUseStreakFreeze && (
              <button
                type="button"
                className="fs-primary-btn fs-freeze-btn"
                onClick={() => onUseStreakFreeze()}
              >
                Freeze Yesterday
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

export default FocusSanctuary;
