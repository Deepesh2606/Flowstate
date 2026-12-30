import React, { useState, useEffect } from 'react';

let sharedClickCtx = null;

const playMechanicalFlipClick = () => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedClickCtx) {
      sharedClickCtx = new AudioCtx();
    }
    if (sharedClickCtx.state === 'suspended') {
      sharedClickCtx.resume().catch(() => {});
    }

    const now = sharedClickCtx.currentTime;

    // Soft filtered plastic/paper flap impact noise
    const bufferSize = Math.floor(sharedClickCtx.sampleRate * 0.022);
    const noiseBuffer = sharedClickCtx.createBuffer(1, bufferSize, sharedClickCtx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
    }

    const noise = sharedClickCtx.createBufferSource();
    noise.buffer = noiseBuffer;

    const filter = sharedClickCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1150, now);
    filter.Q.setValueAtTime(1.4, now);

    const gain = sharedClickCtx.createGain();
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.022);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(sharedClickCtx.destination);
    noise.start(now);
    noise.stop(now + 0.024);

    // Subtle low-end housing thump
    const osc = sharedClickCtx.createOscillator();
    const oscGain = sharedClickCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.025);
    oscGain.gain.setValueAtTime(0.032, now);
    oscGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.025);
    osc.connect(oscGain);
    oscGain.connect(sharedClickCtx.destination);
    osc.start(now);
    osc.stop(now + 0.028);
  } catch {
    // Ignore audio errors if autoplay is blocked
  }
};

/**
 * Mechanical 3D split-flap card inspired by Fliqlo, Twemco & Braun desk clocks.
 * Uses synchronized two-stage gravity rotation with dynamic fold shadows and
 * optional embedded corner indicators (e.g., AM/PM on the hours tile).
 */
const FlipCard = ({
  value,
  label,
  pad = true,
  cornerTopLeft = '',
  cornerBottomLeft = '',
  soundEnabled = false,
  className = '',
  wrapperClassName = '',
}) => {
  const [prevProp, setPrevProp] = useState(value);
  const [flipState, setFlipState] = useState(() => ({
    current: value,
    prev: value,
    flipId: 0,
    isFlipping: false,
  }));

  if (value !== prevProp) {
    setPrevProp(value);
    setFlipState((s) => ({
      current: value,
      prev: s.current,
      flipId: s.flipId + 1,
      isFlipping: true,
    }));
  }

  useEffect(() => {
    if (!flipState.isFlipping) return undefined;

    let soundTimer;
    if (soundEnabled) {
      soundTimer = setTimeout(() => {
        playMechanicalFlipClick();
      }, 390);
    }

    // Settle cleanly after the unified 460ms mechanical flip animation completes
    const settleTimer = setTimeout(() => {
      setFlipState((s) =>
        s.flipId === flipState.flipId
          ? { ...s, prev: s.current, isFlipping: false }
          : s
      );
    }, 520);

    return () => {
      if (soundTimer) clearTimeout(soundTimer);
      clearTimeout(settleTimer);
    };
  }, [flipState.flipId, flipState.isFlipping, soundEnabled]);

  const formatDisplay = (val) => {
    if (val === undefined || val === null) return '';
    const str = String(val);
    if (!pad) return str;
    return !isNaN(Number(str)) && str.trim() !== '' ? str.padStart(2, '0') : str;
  };

  const displayCurrent = formatDisplay(flipState.current);
  const displayPrev = formatDisplay(flipState.prev);
  const { isFlipping, flipId } = flipState;

  return (
    <div className={`flip-card-unit ${className}`.trim()}>
      <div
        className={`flip-card-wrapper ${isFlipping ? 'flipping' : ''} ${wrapperClassName}`.trim()}
      >
        {/* Upper Static Half — reveals incoming digit behind falling leaf */}
        <div className="flip-flap flip-top-static">
          {cornerTopLeft && (
            <span className="flip-corner-badge flip-corner-badge--tl" aria-hidden="true">
              {cornerTopLeft}
            </span>
          )}
          <span className="flip-digit">{displayCurrent}</span>
          {isFlipping && <div key={`reveal-${flipId}`} className="flip-reveal-shadow" aria-hidden="true" />}
        </div>

        {/* Lower Static Half — holds outgoing digit until incoming leaf lands */}
        <div className="flip-flap flip-bottom-static">
          <span className="flip-digit">{isFlipping ? displayPrev : displayCurrent}</span>
          {cornerBottomLeft && (
            <span className="flip-corner-badge flip-corner-badge--bl" aria-hidden="true">
              {cornerBottomLeft}
            </span>
          )}
          {isFlipping && <div key={`shadow-${flipId}`} className="flip-cast-shadow" aria-hidden="true" />}
        </div>

        {/* Animated Upper Leaf — falls from 0deg to -90deg with gravity acceleration */}
        {isFlipping && (
          <div key={`top-${flipId}`} className="flip-flap flip-leaf-top" aria-hidden="true">
            {cornerTopLeft && (
              <span className="flip-corner-badge flip-corner-badge--tl">
                {cornerTopLeft}
              </span>
            )}
            <span className="flip-digit">{displayPrev}</span>
            <div className="flip-leaf-shade flip-leaf-shade--top" />
          </div>
        )}

        {/* Animated Lower Leaf — continues past 90deg to 0deg and settles with mechanical rebound */}
        {isFlipping && (
          <div key={`bot-${flipId}`} className="flip-flap flip-leaf-bottom" aria-hidden="true">
            <span className="flip-digit">{displayCurrent}</span>
            {cornerBottomLeft && (
              <span className="flip-corner-badge flip-corner-badge--bl">
                {cornerBottomLeft}
              </span>
            )}
            <div className="flip-leaf-shade flip-leaf-shade--bottom" />
          </div>
        )}

        {/* Recessed Split-Flap Center Channel & Machined Side Hinge Pins */}
        <div className="flip-divider-seam" aria-hidden="true" />
        <span className="flip-hinge flip-hinge--left" aria-hidden="true" />
        <span className="flip-hinge flip-hinge--right" aria-hidden="true" />
      </div>
      {label && <div className="flip-card-label">{label}</div>}
    </div>
  );
};

export default FlipCard;
