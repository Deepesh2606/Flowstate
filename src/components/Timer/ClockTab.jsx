import React, { useState, useEffect, useRef, useMemo } from 'react';
import FlipCard from './FlipCard';
import { IconMaximize, IconMinimize, IconPip } from '../Icons';
import { useFullscreen } from '../../utils/fullscreen';
import { getWallpaperPalette } from '../../utils/imageUtils';

const FLIP_FINISHES = [
  { id: 'obsidian', label: 'Obsidian', swatch: '#141416' },
  { id: 'ivory', label: 'Ivory', swatch: '#ebe7de' },
  { id: 'glass', label: 'Glass', swatch: 'rgba(255,255,255,0.28)' },
  { id: 'auto', label: 'Auto (Wallpaper)', swatch: 'adaptive' },
];

const ClockTab = ({ settings, onUpdateSettings, hasWallpaper, wallpaper, onTabChange, isActive = true }) => {
  const [time, setTime] = useState(() => new Date());
  const [is12Hour, setIs12Hour] = useState(() => (settings?.clockFormat || '12h') === '12h');
  const [showSeconds, setShowSeconds] = useState(() => settings?.showSeconds ?? true);
  const [flipTheme, setFlipTheme] = useState(() => {
    const saved = settings?.flipTheme;
    return FLIP_FINISHES.some((f) => f.id === saved) ? saved : 'obsidian';
  });
  const [flipSound, setFlipSound] = useState(() => settings?.flipSound ?? false);
  const [isPipActive, setIsPipActive] = useState(false);
  const [adaptivePalette, setAdaptivePalette] = useState(null);

  const { isFullscreen, toggleFullscreen } = useFullscreen();
  const pipVideoRef = useRef(null);
  const pipCanvasRef = useRef(null);
  const is12HourRef = useRef(is12Hour);
  const showSecondsRef = useRef(showSeconds);
  const flipThemeRef = useRef(flipTheme);
  const adaptivePaletteRef = useRef(adaptivePalette);

  useEffect(() => {
    is12HourRef.current = is12Hour;
  }, [is12Hour]);

  useEffect(() => {
    showSecondsRef.current = showSeconds;
  }, [showSeconds]);

  useEffect(() => {
    flipThemeRef.current = flipTheme;
  }, [flipTheme]);

  useEffect(() => {
    adaptivePaletteRef.current = adaptivePalette;
  }, [adaptivePalette]);

  // Extract a harmonious flip clock palette whenever the wallpaper changes
  useEffect(() => {
    let cancelled = false;
    const targetUrl = wallpaper || '/defaultpreset.jpg';
    getWallpaperPalette(targetUrl).then((palette) => {
      if (!cancelled && palette) {
        setAdaptivePalette(palette);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [wallpaper]);

  useEffect(() => {
    if (settings?.clockFormat) {
      setIs12Hour(settings.clockFormat === '12h');
    }
  }, [settings?.clockFormat]);

  useEffect(() => {
    if (settings?.showSeconds !== undefined) {
      setShowSeconds(settings.showSeconds);
    }
  }, [settings?.showSeconds]);

  useEffect(() => {
    if (settings?.flipTheme && FLIP_FINISHES.some((f) => f.id === settings.flipTheme)) {
      setFlipTheme(settings.flipTheme);
    }
  }, [settings?.flipTheme]);

  useEffect(() => {
    if (settings?.flipSound !== undefined) {
      setFlipSound(settings.flipSound);
    }
  }, [settings?.flipSound]);

  // Keep live real time synchronized to exact whole-second boundaries
  useEffect(() => {
    if (!isActive) return undefined;

    const updateTime = () => setTime(new Date());
    updateTime();

    const now = new Date();
    const delay = 1000 - now.getMilliseconds();
    let intervalId;

    const timeoutId = setTimeout(() => {
      updateTime();
      intervalId = setInterval(updateTime, 1000);
    }, delay);

    return () => {
      clearTimeout(timeoutId);
      if (intervalId) clearInterval(intervalId);
    };
  }, [isActive]);

  const handleToggleFormat = () => {
    const nextFormat = !is12Hour;
    setIs12Hour(nextFormat);
    onUpdateSettings?.({ clockFormat: nextFormat ? '12h' : '24h' });
  };

  const handleToggleSeconds = () => {
    const nextSec = !showSeconds;
    setShowSeconds(nextSec);
    onUpdateSettings?.({ showSeconds: nextSec });
  };

  const handleFlipThemeChange = (nextTheme) => {
    setFlipTheme(nextTheme);
    onUpdateSettings?.({ flipTheme: nextTheme });
  };

  const handleToggleFlipSound = () => {
    const nextSound = !flipSound;
    setFlipSound(nextSound);
    onUpdateSettings?.({ flipSound: nextSound });
  };

  // Compute hours, minutes, seconds, ampm
  const rawHours = time.getHours();
  const minutes = time.getMinutes();
  const seconds = time.getSeconds();
  const ampm = rawHours >= 12 ? 'PM' : 'AM';

  let displayHours = rawHours;
  if (is12Hour) {
    displayHours = rawHours % 12;
    if (displayHours === 0) displayHours = 12;
  }

  // Date formatting
  const dayName = time.toLocaleDateString(undefined, { weekday: 'long' });
  const dateLabel = time.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

  // Calculate nearest exam
  const showExamDeadline = settings?.showExamDeadline ?? true;
  const upcomingExams = useMemo(() => {
    if (!showExamDeadline || !settings?.exams || settings.exams.length === 0) return [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return settings.exams
      .filter((e) => {
        if (!e || !e.date) return false;
        const [y, m, d] = e.date.split('-').map(Number);
        const target = new Date(y, m - 1, d);
        return target - today >= 0;
      })
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((upcoming) => {
        const [y, m, d] = upcoming.date.split('-').map(Number);
        const target = new Date(y, m - 1, d);
        const daysLeft = Math.round((target - today) / 86400000);
        return { ...upcoming, daysLeft, target };
      });
  }, [showExamDeadline, settings?.exams]);

  // Live Floating Picture-in-Picture via Canvas
  const togglePip = async () => {
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        setIsPipActive(false);
        return;
      }

      if (!pipCanvasRef.current || !pipVideoRef.current) return;
      const canvas = pipCanvasRef.current;
      const video = pipVideoRef.current;

      const drawFrame = () => {
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const now = new Date();
        const hRaw = now.getHours();
        const mVal = now.getMinutes();
        const sVal = now.getSeconds();
        const use12 = is12HourRef.current;
        const incSec = showSecondsRef.current;
        const meridiem = hRaw >= 12 ? 'PM' : 'AM';
        let hDisp = hRaw;
        if (use12) {
          hDisp = hRaw % 12 || 12;
        }

        ctx.fillStyle = '#09090b';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const parts = incSec
          ? [String(hDisp).padStart(2, '0'), String(mVal).padStart(2, '0'), String(sVal).padStart(2, '0')]
          : [String(hDisp).padStart(2, '0'), String(mVal).padStart(2, '0')];

        const gap = 14;
        const cardW = incSec ? 116 : 164;
        const cardH = 148;
        const totalW = parts.length * cardW + (parts.length - 1) * gap;
        const startX = (canvas.width - totalW) / 2;
        const startY = (canvas.height - cardH) / 2;

        const activeTheme = flipThemeRef.current;
        const pal = adaptivePaletteRef.current;
        const cardFill =
          activeTheme === 'ivory'
            ? '#ebe7df'
            : activeTheme === 'auto' && pal
              ? pal.topHex
              : activeTheme === 'glass'
                ? '#1c222e'
                : '#18181b';
        const digitFill =
          activeTheme === 'ivory'
            ? '#161619'
            : activeTheme === 'auto' && pal
              ? pal.digitHex
              : '#f4f4f5';
        const seamFill =
          activeTheme === 'ivory'
            ? '#b8b3a8'
            : activeTheme === 'auto' && pal
              ? pal.seamHex
              : '#09090b';

        parts.forEach((digitStr, idx) => {
          const x = startX + idx * (cardW + gap);
          ctx.fillStyle = cardFill;
          ctx.beginPath();
          ctx.roundRect(x, startY, cardW, cardH, 14);
          ctx.fill();

          ctx.fillStyle = digitFill;
          ctx.font = `700 ${incSec ? 78 : 96}px "Barlow Condensed", system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(digitStr, x + cardW / 2, startY + cardH / 2 + 4);

          if (idx === 0 && use12) {
            ctx.fillStyle = activeTheme === 'ivory' ? 'rgba(22,22,26,0.65)' : 'rgba(244,244,245,0.68)';
            ctx.font = '700 13px system-ui, sans-serif';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(meridiem, x + 12, startY + 12);
          }

          ctx.fillStyle = seamFill;
          ctx.fillRect(x, startY + cardH / 2 - 1.5, cardW, 3);
        });
      };

      drawFrame();
      const stream = canvas.captureStream(10);
      video.srcObject = stream;
      await video.play();
      await video.requestPictureInPicture();
      setIsPipActive(true);

      const animInterval = setInterval(drawFrame, 1000);

      video.addEventListener(
        'leavepictureinpicture',
        () => {
          setIsPipActive(false);
          clearInterval(animInterval);
        },
        { once: true }
      );
    } catch (err) {
      console.warn('PiP not available or permission denied:', err);
    }
  };

  const isFlipStyle = (settings?.clockStyle || 'flip') === 'flip';

  return (
    <div
      className="live-clock-tab-wrapper"
      data-flip-theme={flipTheme}
      data-show-seconds={showSeconds ? 'true' : 'false'}
    >
      {!hasWallpaper && <div className="liquid-orb" />}

      {/* Top Mode Switcher — hidden automatically in Fullscreen */}
      <div className="liquid-pills-wrapper" role="group" aria-label="Clock mode navigation">
        <div className="liquid-pill-track">
          {onTabChange && (
            <button
              type="button"
              className="liquid-pill-btn"
              onClick={() => onTabChange('timer', 'pomodoro')}
              title="Switch to Timer"
            >
              <span className="liquid-pill-label">Timer</span>
            </button>
          )}
          {onTabChange && (
            <button
              type="button"
              className="liquid-pill-btn"
              onClick={() => onTabChange('timer', 'stopwatch')}
              title="Switch to Stopwatch"
            >
              <span className="liquid-pill-label">Stopwatch</span>
            </button>
          )}
          <button type="button" className="liquid-pill-btn active" aria-pressed="true">
            <span className="liquid-pill-label">Clock</span>
          </button>
        </div>
      </div>

      {/* Main Mechanical Split-Flap Clock Stage */}
      <div className="flocus-timer-wrapper flip-clock-stage">
        {isFlipStyle ? (
          <div
            className={`flip-clock-container live-flip-clock-container active ${
              showSeconds ? 'flip-clock-container--three' : 'flip-clock-container--two'
            }`}
            data-flip-theme={flipTheme}
            style={flipTheme === 'auto' && adaptivePalette ? adaptivePalette.vars : undefined}
            aria-live="polite"
            aria-atomic="true"
          >
            <FlipCard
              value={displayHours}
              cornerTopLeft={is12Hour ? ampm : ''}
              soundEnabled={flipSound && !showSeconds}
            />

            <div className="flip-clock-dots" aria-hidden="true">
              <span />
              <span />
            </div>

            <FlipCard value={minutes} soundEnabled={flipSound && !showSeconds} />

            {showSeconds && (
              <>
                <div className="flip-clock-dots" aria-hidden="true">
                  <span />
                  <span />
                </div>
                <FlipCard value={seconds} soundEnabled={flipSound} />
              </>
            )}
          </div>
        ) : (
          <div
            className="digital-clock-container active"
            aria-live="polite"
            aria-atomic="true"
            style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}
          >
            <div
              className="flocus-timer-digits"
              style={{
                fontFamily: 'var(--clock-font-family, "Plus Jakarta Sans", sans-serif)',
                fontWeight: 'var(--clock-font-weight, 800)',
                letterSpacing: 'var(--clock-letter-spacing, -0.04em)',
              }}
            >
              <span>
                {String(displayHours).padStart(2, '0')}:{String(minutes).padStart(2, '0')}
              </span>
              {showSeconds && (
                <span style={{ fontSize: '0.45em', opacity: 0.8, marginLeft: '12px', alignSelf: 'center' }}>
                  :{String(seconds).padStart(2, '0')}
                </span>
              )}
              {is12Hour && (
                <span
                  style={{
                    fontSize: '0.22em',
                    opacity: 0.65,
                    marginLeft: '16px',
                    textTransform: 'uppercase',
                    alignSelf: 'flex-start',
                    paddingTop: '12px',
                  }}
                >
                  {ampm}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Quiet Unboxed Editorial Date Line */}
      <div className="live-date-line" aria-label="Current date">
        <span className="live-date-day">{dayName}</span>
        <span className="live-date-sep" aria-hidden="true">
          ·
        </span>
        <span className="live-date-full">{dateLabel}</span>
      </div>

      {!isFullscreen && showExamDeadline && upcomingExams.length > 0 && (
        <div className="clock-exam-strip">
          {upcomingExams.slice(0, 2).map((exam) => (
            <div key={exam.id} className="clock-exam-item">
              <span>{exam.title}</span>
              <span aria-hidden="true">·</span>
              <span className="clock-exam-days">
                {exam.daysLeft === 0 ? 'Today' : exam.daysLeft === 1 ? 'Tomorrow' : `${exam.daysLeft} days left`}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Minimal Unified Desk Clock Controls Bar */}
      <div className="flocus-controls live-clock-controls clock-minimal-dock" role="toolbar" aria-label="Clock controls">
        <button
          type="button"
          className={`clock-dock-btn clock-format-toggle-btn ${is12Hour ? 'active' : ''}`}
          onClick={handleToggleFormat}
          aria-label={`Switch to ${is12Hour ? '24-hour' : '12-hour'} format`}
          title={`Switch to ${is12Hour ? '24-hour' : '12-hour'} format`}
        >
          {is12Hour ? '12H' : '24H'}
        </button>

        <button
          type="button"
          className={`clock-dock-btn clock-seconds-toggle-btn ${showSeconds ? 'active' : ''}`}
          onClick={handleToggleSeconds}
          aria-pressed={showSeconds}
          aria-label={showSeconds ? 'Hide seconds' : 'Show seconds'}
          title={showSeconds ? 'Hide seconds' : 'Show seconds'}
        >
          SEC
        </button>

        {isFlipStyle && (
          <>
            <span className="clock-dock-divider" aria-hidden="true" />
            <div className="clock-swatch-group" role="group" aria-label="Flip finish">
              {FLIP_FINISHES.map((finish) => {
                const isAuto = finish.id === 'auto';
                const dotBg = isAuto
                  ? adaptivePalette?.swatch || 'conic-gradient(from 140deg, #58c0a1, #38bdf8, #a78bfa, #f59e0b, #58c0a1)'
                  : finish.swatch;
                return (
                  <button
                    key={finish.id}
                    type="button"
                    className={`clock-swatch-dot-btn ${isAuto ? 'clock-swatch-dot-btn--auto' : ''} ${flipTheme === finish.id ? 'active' : ''}`}
                    aria-pressed={flipTheme === finish.id}
                    aria-label={isAuto ? 'Auto wallpaper color finish' : `${finish.label} finish`}
                    title={isAuto ? 'Auto — matches your wallpaper' : `${finish.label} finish`}
                    onClick={() => handleFlipThemeChange(finish.id)}
                  >
                    <span
                      className={`clock-swatch-dot ${isAuto ? 'clock-swatch-dot--auto' : ''}`}
                      style={{ background: dotBg }}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </>
        )}

        <span className="clock-dock-divider" aria-hidden="true" />

        {isFlipStyle && (
          <button
            type="button"
            className={`clock-dock-icon-btn ${flipSound ? 'active' : ''}`}
            onClick={handleToggleFlipSound}
            aria-pressed={flipSound}
            aria-label={flipSound ? 'Mute flip sound' : 'Enable flip sound'}
            title={flipSound ? 'Flip sound on' : 'Flip sound off'}
          >
            {flipSound ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              </svg>
            ) : (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <line x1="22" y1="9" x2="16" y2="15" />
                <line x1="16" y1="9" x2="22" y2="15" />
              </svg>
            )}
          </button>
        )}

        <button
          type="button"
          className={`clock-dock-icon-btn ${isFullscreen ? 'active' : ''}`}
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          title={isFullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F)'}
        >
          {isFullscreen ? <IconMinimize size={15} /> : <IconMaximize size={15} />}
        </button>

        {!isFullscreen && (
          <button
            type="button"
            className={`clock-dock-icon-btn ${isPipActive ? 'active' : ''}`}
            onClick={togglePip}
            aria-label="Picture-in-Picture"
            title="Floating mini clock (PiP)"
          >
            <IconPip size={15} />
          </button>
        )}
      </div>

      {/* Hidden canvas & video elements for Picture-in-Picture */}
      <canvas ref={pipCanvasRef} width={440} height={220} style={{ display: 'none' }} />
      <video ref={pipVideoRef} muted playsInline style={{ display: 'none' }} />
    </div>
  );
};

export default ClockTab;
