import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useStats } from '../../hooks/useStats';
import { useToast } from '../Toast/ToastProvider';
import { deleteSession, updateSession } from '../../firebase/firestore';
import { IconHistory, IconTrash, IconEdit, IconCheck } from '../Icons';
import GoogleSignInButton from '../Auth/GoogleSignInButton';
import { exportSessionsFile } from '../Stats/StatsTab';

const formatTime = (seconds) => {
  if (!seconds || seconds <= 0) return '0m';
  if (seconds > 0 && seconds < 60) return '< 1m';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
};

const formatDate = (dateStr) => {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr + 'T00:00:00');
    return d.toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' });
  } catch {
    return dateStr;
  }
};

const HistoryTab = ({ onTabChange }) => {
  const { currentUser } = useAuth();
  const { toast } = useToast();
  const { sessions, loading } = useStats();

  const [filterSubject, setFilterSubject] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [saving, setSaving] = useState(false);

  const allSubjects = [...new Set(sessions.map((s) => s.subject).filter(Boolean))];

  const filtered = sessions.filter((s) => {
    if (filterSubject && s.subject !== filterSubject) return false;
    if (filterFrom && s.date < filterFrom) return false;
    if (filterTo && s.date > filterTo) return false;
    return true;
  });

  const handleDelete = async (sessionId) => {
    setDeleting(sessionId);
    try {
      if (currentUser) {
        await deleteSession(currentUser.uid, sessionId);
      } else {
        const guest = JSON.parse(localStorage.getItem('flowstate_guest_sessions') || '[]');
        const next = guest.filter((s) => s.id !== sessionId);
        localStorage.setItem('flowstate_guest_sessions', JSON.stringify(next));
        window.dispatchEvent(new Event('flowstate_guest_sessions_updated'));
      }
      toast?.('Session deleted', 'info', 2000);
    } catch (e) {
      console.error('Delete failed:', e);
      toast?.('Failed to delete session', 'error', 3000);
    } finally {
      setDeleting(null);
    }
  };

  const handleStartEdit = (session) => {
    setEditingId(session.id);
    setEditName(session.subject || '');
  };

  const handleSaveEdit = async (sessionId) => {
    const trimmed = editName.trim() || 'Untitled Session';
    setSaving(true);
    try {
      if (currentUser) {
        await updateSession(currentUser.uid, sessionId, { subject: trimmed });
      } else {
        const guest = JSON.parse(localStorage.getItem('flowstate_guest_sessions') || '[]');
        const next = guest.map((s) => (s.id === sessionId ? { ...s, subject: trimmed } : s));
        localStorage.setItem('flowstate_guest_sessions', JSON.stringify(next));
        window.dispatchEvent(new Event('flowstate_guest_sessions_updated'));
      }
      setEditingId(null);
      toast?.('Session renamed', 'success', 2000);
    } catch (e) {
      console.error('Rename failed:', e);
      toast?.('Failed to rename session', 'error', 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditName('');
  };

  if (loading) return <div className="spinner" />;

  return (
    <div className="history-tab-shell">
      {!currentUser && (
        <div className="stats-guest-sync-bar" style={{ marginBottom: '16px' }}>
          <div className="stats-guest-sync-copy">
            <strong>Local Session Log</strong>
            <span>Sessions save on this device. Sign in to sync history across devices.</span>
          </div>
          <GoogleSignInButton size="sm" label="Sign in to Sync" />
        </div>
      )}
      {/* Header */}
      <div className="history-header">
        <div className="history-title-group">
          <IconHistory size={20} color="var(--accent)" />
          <h2 className="history-title">Session History</h2>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {filtered.length > 0 && (
            <div className="fs-history-export-group">
              <button
                type="button"
                className="history-leaderboard-btn"
                onClick={() => exportSessionsFile(filtered, 'csv')}
              >
                CSV
              </button>
              <button
                type="button"
                className="history-leaderboard-btn"
                onClick={() => exportSessionsFile(filtered, 'json')}
              >
                JSON
              </button>
              <button
                type="button"
                className="history-leaderboard-btn"
                onClick={() => exportSessionsFile(filtered, 'md')}
              >
                Markdown
              </button>
            </div>
          )}
          {onTabChange && (
            <button
              type="button"
              className="history-leaderboard-btn"
              onClick={() => onTabChange('stats', 'leaderboard')}
              title="View Community Leaderboard"
            >
              Leaderboard
            </button>
          )}
          <span className="history-count-meta tabular-nums">
            {filtered.length} {filtered.length === 1 ? 'session' : 'sessions'}
          </span>
        </div>
      </div>

      {/* Filters */}
      <div className="filter-bar">
        <select
          className="filter-select"
          value={filterSubject}
          onChange={(e) => setFilterSubject(e.target.value)}
          id="filter-subject"
          aria-label="Filter by subject"
        >
          <option value="">All Subjects</option>
          {allSubjects.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <div className="filter-date-group">
          <input
            className="filter-date"
            type="date"
            value={filterFrom}
            onChange={(e) => setFilterFrom(e.target.value)}
            id="filter-from-date"
            aria-label="From date"
            title="From date"
          />
          <input
            className="filter-date"
            type="date"
            value={filterTo}
            onChange={(e) => setFilterTo(e.target.value)}
            id="filter-to-date"
            aria-label="To date"
            title="To date"
          />
        </div>
        {(filterSubject || filterFrom || filterTo) && (
          <button
            className="filter-clear-btn"
            onClick={() => { setFilterSubject(''); setFilterFrom(''); setFilterTo(''); }}
            id="filter-clear-btn"
          >
            ✕ Clear
          </button>
        )}
      </div>

      {/* Session List */}
      {filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon"><IconHistory size={36} /></div>
          <div className="empty-state-text">
            {sessions.length === 0
              ? 'No sessions yet. Complete a Pomodoro to see history!'
              : 'No sessions match your filters.'}
          </div>
        </div>
      ) : (
        <div>
          {filtered.map((session) => (
            <div key={session.id} className="history-item">
              <div className="history-dot" />
              <div className="history-info">
                {editingId === session.id ? (
                  <form
                    className="history-edit-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSaveEdit(session.id);
                    }}
                  >
                    <input
                      type="text"
                      className="history-edit-input"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Session name..."
                      autoFocus
                      disabled={saving}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') handleCancelEdit();
                      }}
                      id={`edit-input-${session.id}`}
                    />
                    <div className="history-edit-actions">
                      <button
                        type="submit"
                        className="history-edit-btn history-edit-save"
                        disabled={saving || !editName.trim()}
                        title="Save changes (Enter)"
                        aria-label="Save session name"
                        id={`save-session-${session.id}`}
                      >
                        {saving ? '…' : <IconCheck size={14} />}
                      </button>
                      <button
                        type="button"
                        className="history-edit-btn history-edit-cancel"
                        onClick={handleCancelEdit}
                        disabled={saving}
                        title="Cancel (Esc)"
                        aria-label="Cancel editing"
                        id={`cancel-edit-${session.id}`}
                      >
                        ✕
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="history-subject-row">
                    <span className="history-subject" title={session.subject || 'Unknown'}>
                      {session.subject || 'Unknown'}
                    </span>
                    <button
                      type="button"
                      className="history-edit-trigger-btn"
                      onClick={() => handleStartEdit(session)}
                      title="Edit session name"
                      aria-label={`Edit session name: ${session.subject || 'Unknown'}`}
                      id={`edit-session-${session.id}`}
                    >
                      <IconEdit size={13} />
                    </button>
                  </div>
                )}
                {session.intent && (
                  <div className="fs-history-intent">{session.intent}</div>
                )}
                <div className="history-meta tabular-nums">
                  {formatDate(session.date)}
                  {(session.timerMode || session.mode) && (
                    <span style={{ marginLeft: '8px', opacity: 0.65 }}>· {session.timerMode || session.mode}</span>
                  )}
                  {Number(session.distractionCount) > 0 && (
                    <span style={{ marginLeft: '8px', opacity: 0.7 }}>
                      · {session.distractionCount} {session.distractionCount === 1 ? 'distraction' : 'distractions'}
                    </span>
                  )}
                  {session.strictBroken && (
                    <span style={{ marginLeft: '8px', color: '#f87171' }}>· Strict Broken</span>
                  )}
                </div>
              </div>
              <div className="history-duration tabular-nums">{formatTime(session.duration)}</div>
              <button
                className="delete-btn"
                onClick={() => handleDelete(session.id)}
                disabled={deleting === session.id}
                aria-label={`Delete session: ${session.subject}`}
                id={`delete-session-${session.id}`}
              >
                {deleting === session.id ? '…' : <IconTrash size={16} />}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default HistoryTab;
