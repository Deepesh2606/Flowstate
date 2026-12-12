import React, { useState, useEffect, useRef } from 'react';
import {
  IconDockTasks,
  IconMusicNote,
  IconEdit,
  IconCards,
  IconFileText,
  IconChat,
  IconMic,
} from '../Icons';

const INNER_RADIUS = 82;
const OUTER_RADIUS = 144;

const polarToOffset = (radius, angleDeg) => {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: Math.round(Math.cos(rad) * radius),
    y: -Math.round(Math.sin(rad) * radius),
  };
};

const RadialToolsDock = ({
  showTasks,
  onToggleTasks,
  showAudioDrawer,
  onToggleAudio,
  isAudioActive,
  showNotepad,
  onToggleNotepad,
  showFlashcards,
  onToggleFlashcards,
  dueCount = 0,
  showStudyReader,
  onToggleStudyReader,
  isGeminiChatOpen,
  onToggleGeminiChat,
  isGeminiVoiceOpen,
  onToggleGeminiVoice,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [hoveredItem, setHoveredItem] = useState(null);
  const containerRef = useRef(null);

  const hasActiveTool =
    showTasks ||
    showAudioDrawer ||
    showNotepad ||
    showFlashcards ||
    showStudyReader ||
    isGeminiChatOpen ||
    isGeminiVoiceOpen;

  // Close radial menu on outside click or Escape
  useEffect(() => {
    if (!isOpen) return undefined;

    const handlePointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
        setHoveredItem(null);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        setHoveredItem(null);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const items = [
    // Inner orbital ring — core daily focus tools
    {
      id: 'dock-tasks-btn',
      label: 'Tasks',
      shortcut: 'T',
      active: showTasks,
      onClick: onToggleTasks,
      icon: <IconDockTasks size={17} />,
      ...polarToOffset(INNER_RADIUS, 82),
      delay: 0,
    },
    {
      id: 'dock-music-btn',
      label: 'Audio & Ambience',
      shortcut: 'M',
      active: showAudioDrawer,
      hasAudioDot: isAudioActive,
      onClick: onToggleAudio,
      icon: <IconMusicNote size={17} />,
      ...polarToOffset(INNER_RADIUS, 45),
      delay: 25,
    },
    {
      id: 'dock-notepad-btn',
      label: 'Notepad',
      shortcut: 'N',
      active: showNotepad,
      onClick: onToggleNotepad,
      icon: <IconEdit size={17} />,
      ...polarToOffset(INNER_RADIUS, 8),
      delay: 50,
    },

    // Outer orbital ring — study & AI tools
    {
      id: 'dock-flashcards-btn',
      label: 'Flashcards',
      shortcut: 'K',
      active: showFlashcards,
      badge: dueCount > 0 ? (dueCount > 99 ? '99+' : String(dueCount)) : null,
      onClick: onToggleFlashcards,
      icon: <IconCards size={16} />,
      ...polarToOffset(OUTER_RADIUS, 86),
      delay: 45,
    },
    {
      id: 'dock-reader-btn',
      label: 'Study Reader',
      shortcut: 'P',
      active: showStudyReader,
      onClick: onToggleStudyReader,
      icon: <IconFileText size={16} />,
      ...polarToOffset(OUTER_RADIUS, 58),
      delay: 70,
    },
    {
      id: 'dock-gemini-chat-btn',
      testId: 'dock-gemini-chat-btn',
      label: 'Gemini Chat',
      shortcut: 'C',
      active: isGeminiChatOpen,
      isAccent: true,
      onClick: onToggleGeminiChat,
      icon: <IconChat size={16} />,
      ...polarToOffset(OUTER_RADIUS, 30),
      delay: 95,
    },
    {
      id: 'dock-live-voice-btn',
      testId: 'dock-live-voice-btn',
      label: 'Live Voice',
      shortcut: 'V',
      active: isGeminiVoiceOpen,
      isAccent: true,
      onClick: onToggleGeminiVoice,
      icon: <IconMic size={16} />,
      ...polarToOffset(OUTER_RADIUS, 2),
      delay: 120,
    },
  ];

  const handleSelectItem = (item) => {
    item.onClick();
    setIsOpen(false);
    setHoveredItem(null);
  };

  return (
    <div
      ref={containerRef}
      className={`bottom-left-dock radial-dock${isOpen ? ' radial-dock--open' : ''}`}
      role="group"
      aria-label="Workspace tools"
    >
      {/* Subtle concentric SVG orbital rings visible when expanded */}
      <svg
        className="radial-dock-guides"
        width="180"
        height="180"
        viewBox="0 0 180 180"
        aria-hidden="true"
      >
        <circle cx="24" cy="156" r={INNER_RADIUS} className="radial-dock-ring" />
        <circle cx="24" cy="156" r={OUTER_RADIUS} className="radial-dock-ring radial-dock-ring--outer" />
      </svg>

      {/* Active hover caption (clean minimal readout, zero overlapping pills) */}
      {isOpen && hoveredItem && (
        <div className="radial-dock-caption" role="status" aria-live="polite">
          <span>{hoveredItem.label}</span>
          <span className="radial-dock-caption-sep" aria-hidden="true">·</span>
          <kbd>{hoveredItem.shortcut}</kbd>
        </div>
      )}

      {/* Orbital Satellite Tool Buttons */}
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          id={item.id}
          data-testid={item.testId}
          className={`radial-dock-item${item.active ? ' active' : ''}${item.isAccent ? ' radial-dock-item--accent' : ''}`}
          style={{
            '--tx': `${item.x}px`,
            '--ty': `${item.y}px`,
            '--delay': `${item.delay}ms`,
          }}
          tabIndex={isOpen ? 0 : -1}
          aria-hidden={!isOpen}
          aria-label={`${item.label} (${item.shortcut})`}
          title={`${item.label} (${item.shortcut})`}
          onClick={() => handleSelectItem(item)}
          onMouseEnter={() => setHoveredItem(item)}
          onMouseLeave={() => setHoveredItem((curr) => (curr?.id === item.id ? null : curr))}
          onFocus={() => setHoveredItem(item)}
          onBlur={() => setHoveredItem((curr) => (curr?.id === item.id ? null : curr))}
        >
          {item.icon}
          {item.hasAudioDot && <span className="audio-badge-active" aria-hidden="true" />}
          {item.badge && <span className="fs-dock-due-badge tabular-nums">{item.badge}</span>}
        </button>
      ))}

      {/* Minimal Circular Hub Orb Trigger */}
      <button
        type="button"
        className={`radial-dock-hub${isOpen ? ' is-open' : ''}${hasActiveTool ? ' has-active' : ''}`}
        onClick={() => {
          setIsOpen((prev) => !prev);
          setHoveredItem(null);
        }}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Close workspace tools' : 'Open workspace tools'}
        title={isOpen ? 'Close tools (Esc)' : 'Workspace tools'}
        data-testid="radial-dock-hub"
      >
        <span className="radial-dock-hub-icon" aria-hidden="true">
          {isOpen ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="7" cy="7" r="2" fill="currentColor" stroke="none" />
              <circle cx="17" cy="7" r="2" fill="currentColor" stroke="none" />
              <circle cx="7" cy="17" r="2" fill="currentColor" stroke="none" />
              <circle cx="17" cy="17" r="2" fill="currentColor" stroke="none" />
            </svg>
          )}
        </span>
        {!isOpen && dueCount > 0 && (
          <span className="radial-hub-badge tabular-nums" aria-label={`${dueCount} flashcards due`}>
            {dueCount > 99 ? '99+' : dueCount}
          </span>
        )}
      </button>
    </div>
  );
};

export default RadialToolsDock;
