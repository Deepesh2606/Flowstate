import React, { useEffect } from 'react';
import {
  IconDockTasks,
  IconMusicNote,
  IconEdit,
  IconCards,
  IconFileText,
  IconChat,
  IconMic,
  IconImage,
  IconSettings,
  IconX,
} from '../Icons';

const MobileToolsSheet = ({
  isOpen,
  onClose,
  dueCount = 0,
  realOnlineCount = 0,
  isAudioActive = false,
  onAction,
}) => {
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const tools = [
    { id: 'tasks', label: 'Tasks', icon: <IconDockTasks size={20} /> },
    { id: 'audio', label: 'Audio', icon: <IconMusicNote size={20} />, active: isAudioActive },
    { id: 'notepad', label: 'Notepad', icon: <IconEdit size={20} /> },
    {
      id: 'flashcards',
      label: 'Flashcards',
      icon: <IconCards size={20} />,
      meta: dueCount > 0 ? `${dueCount} due` : null,
    },
    { id: 'reader', label: 'Reader', icon: <IconFileText size={20} /> },
    { id: 'chat', label: 'AI Chat', icon: <IconChat size={20} /> },
    { id: 'voice', label: 'Live Voice', icon: <IconMic size={20} /> },
    {
      id: 'rooms',
      label: 'Live Rooms',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      ),
      meta: realOnlineCount > 0 ? `${realOnlineCount} live` : null,
    },
    { id: 'wallpaper', label: 'Wallpapers', icon: <IconImage size={20} /> },
    { id: 'settings', label: 'Settings', icon: <IconSettings size={20} /> },
    {
      id: 'palette',
      label: 'Quick Jump',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="7" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      ),
    },
  ];

  return (
    <div
      className="mobile-tools-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Study tools"
    >
      <div className="mobile-tools-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="mobile-tools-handle" aria-hidden="true" />
        <div className="mobile-tools-header">
          <span className="mobile-tools-title">Tools &amp; Workspace</span>
          <button
            type="button"
            className="mobile-tools-close"
            onClick={onClose}
            aria-label="Close tools menu"
          >
            <IconX size={18} />
          </button>
        </div>
        <div className="mobile-tools-grid">
          {tools.map((tool) => (
            <button
              key={tool.id}
              type="button"
              className={`mobile-tool-tile${tool.active ? ' is-active' : ''}`}
              onClick={() => {
                onClose();
                onAction(tool.id);
              }}
            >
              <span className="mobile-tool-tile-icon" aria-hidden="true">
                {tool.icon}
              </span>
              <span className="mobile-tool-tile-label">{tool.label}</span>
              {tool.meta && (
                <span className="mobile-tool-tile-meta tabular-nums">{tool.meta}</span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default MobileToolsSheet;
