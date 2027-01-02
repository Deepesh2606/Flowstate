import React from 'react';
import { IconTimer, IconClock, IconStats, IconHistory } from '../Icons';

const TABS = [
  { id: 'timer', label: 'Timer', icon: <IconTimer size={19} /> },
  { id: 'clock', label: 'Clock', icon: <IconClock size={19} /> },
  { id: 'stats', label: 'Stats', icon: <IconStats size={19} /> },
  { id: 'history', label: 'History', icon: <IconHistory size={19} /> },
];

const TabBar = ({ activeTab, onTabChange, onOpenTools, isToolsOpen = false, dueCount = 0 }) => {
  return (
    <nav className="tab-bar" role="tablist" aria-label="Main navigation">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          id={`nav-${tab.id}`}
          className={`tab-btn ${activeTab === tab.id ? 'active' : ''}`}
          onClick={() => onTabChange(tab.id)}
          role="tab"
          aria-selected={activeTab === tab.id}
          aria-controls={`panel-${tab.id}`}
        >
          <span className="tab-icon">{tab.icon}</span>
          <span className="tab-label">{tab.label}</span>
        </button>
      ))}
      {onOpenTools && (
        <button
          type="button"
          id="nav-tools"
          className={`tab-btn tab-btn--mobile-tools ${isToolsOpen ? 'active' : ''}`}
          onClick={onOpenTools}
          aria-expanded={isToolsOpen}
          aria-label="Open study tools menu"
        >
          <span className="tab-icon" style={{ position: 'relative' }}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="4" y="4" width="6" height="6" rx="1.5" />
              <rect x="14" y="4" width="6" height="6" rx="1.5" />
              <rect x="4" y="14" width="6" height="6" rx="1.5" />
              <rect x="14" y="14" width="6" height="6" rx="1.5" />
            </svg>
            {dueCount > 0 && <span className="mobile-tab-dot" aria-hidden="true" />}
          </span>
          <span className="tab-label">Tools</span>
        </button>
      )}
    </nav>
  );
};

export default TabBar;
