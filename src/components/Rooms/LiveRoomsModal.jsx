import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { IconX, IconPlay, IconPause, IconRotateCcw, IconCheck } from '../Icons';
import { getOrCreateBuddyHandle, normalizeBuddyHandle } from '../../utils/buddyHandle';

const REACTIONS = ['🔥', '☕', '✨', '🧠', '👏', '🎯'];
const BUDDIES_LIST_KEY = 'flowstate_buddies_v1';

const loadSavedBuddies = () => {
  try {
    const raw = localStorage.getItem(BUDDIES_LIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const formatCountdown = (seconds) => {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = String(Math.floor(safe / 60)).padStart(2, '0');
  const s = String(safe % 60).padStart(2, '0');
  return `${m}:${s}`;
};

const computeDisplayRemaining = (timer) => {
  if (!timer) return 0;
  if (timer.isRunning && timer.endsAt) {
    return Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
  }
  return Math.max(0, Math.floor(Number(timer.remainingSec) || 0));
};

const LiveRoomsModal = ({
  onClose,
  onSyncTimer,
  currentUser,
  initialRoomCode = '',
  myStreak = 0,
  myTodayMinutes = 0,
  externalOnlineBuddies = [],
}) => {
  const [modalTab, setModalTab] = useState('rooms'); // 'rooms' | 'buddies'
  const [rooms, setRooms] = useState([]);
  const [activeRoom, setActiveRoom] = useState(null);
  const [myMemberId, setMyMemberId] = useState(null);
  const [connectionState, setConnectionState] = useState('connecting');
  const [roomError, setRoomError] = useState('');

  const [groupName, setGroupName] = useState('');
  const [customRoomCode, setCustomRoomCode] = useState('');
  const [myTopic, setMyTopic] = useState(() => localStorage.getItem('flowstate_room_topic') || 'Deep Work');
  const [myRoundGoal, setMyRoundGoal] = useState('');
  const [myGoalDone, setMyGoalDone] = useState(false);
  const [roundBanner, setRoundBanner] = useState('');

  const [chatText, setChatText] = useState('');
  const [synced, setSynced] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [reactionsList, setReactionsList] = useState([]);
  const [tickNow, setTickNow] = useState(() => Date.now());

  // Study Buddies state
  const displayName = currentUser?.displayName || 'Guest Scholar';
  const photoURL = currentUser?.photoURL || '';
  const myHandle = useMemo(() => getOrCreateBuddyHandle(displayName), [displayName]);
  const [buddies, setBuddies] = useState(loadSavedBuddies);
  const [newBuddyHandle, setNewBuddyHandle] = useState('');
  const [newBuddyAlias, setNewBuddyAlias] = useState('');
  const [onlineBuddies, setOnlineBuddies] = useState(externalOnlineBuddies);
  const [nudgeBanner, setNudgeBanner] = useState(null);
  const [nudgeStatus, setNudgeStatus] = useState('');

  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const modalCardRef = useRef(null);
  const chatContainerRef = useRef(null);
  const activeRoomIdRef = useRef(null);
  const hasAutoJoinedRef = useRef(false);
  const prevMsgCountRef = useRef(0);
  const pendingBuddyNudgeRef = useRef(null);
  const profileRef = useRef({ displayName, photoURL, myStreak, myTodayMinutes, myTopic });

  useEffect(() => {
    profileRef.current = { displayName, photoURL, myStreak, myTodayMinutes, myTopic };
  }, [displayName, photoURL, myStreak, myTodayMinutes, myTopic]);

  useEffect(() => {
    try {
      localStorage.setItem(BUDDIES_LIST_KEY, JSON.stringify(buddies));
    } catch {
      // ignore
    }
  }, [buddies]);

  const sendWs = useCallback((payload) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const joinRoomById = useCallback(
    (roomIdOrCode) => {
      setRoomError('');
      sendWs({
        type: 'room:join',
        roomId: roomIdOrCode,
        code: roomIdOrCode,
        displayName,
        photoURL,
        avatar: '⭐',
        topic: myTopic.trim() || 'Deep Work',
      });
    },
    [sendWs, displayName, photoURL, myTopic]
  );

  // Connect to authoritative /ws/rooms WebSocket server (stable connection — never tears down on stat ticks)
  useEffect(() => {
    let closedByUser = false;

    const connect = () => {
      setConnectionState((prev) => (prev === 'connected' ? 'connected' : 'connecting'));
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/rooms`);
      wsRef.current = ws;

      let pingTimer = null;

      ws.onopen = () => {
        setConnectionState('connected');
        setRoomError('');
        const { displayName: name, myStreak: streak, myTodayMinutes: todayMins } = profileRef.current;
        ws.send(
          JSON.stringify({
            type: 'buddy:register',
            handle: myHandle,
            displayName: name,
            streakDays: Number(streak) || 0,
            todayMinutes: Number(todayMins) || 0,
            status: 'In Flowstate',
          })
        );
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 20000);
      };

      ws.onmessage = (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'connected') {
          setMyMemberId(msg.memberId || null);
          const list = Array.isArray(msg.rooms) ? msg.rooms : [];
          setRooms(list);
          if (Array.isArray(msg.buddies)) {
            setOnlineBuddies(msg.buddies);
          }

          const targetId = activeRoomIdRef.current || initialRoomCode || list[0]?.id;
          if (targetId && (!hasAutoJoinedRef.current || activeRoomIdRef.current)) {
            hasAutoJoinedRef.current = true;
            const { displayName: name, photoURL: avatarUrl } = profileRef.current;
            ws.send(
              JSON.stringify({
                type: 'room:join',
                roomId: targetId,
                code: targetId,
                displayName: name,
                photoURL: avatarUrl,
                avatar: '⭐',
                topic: (localStorage.getItem('flowstate_room_topic') || 'Deep Work').trim(),
              })
            );
          }
          return;
        }

        if (msg.type === 'rooms:list') {
          setRooms(Array.isArray(msg.rooms) ? msg.rooms : []);
          return;
        }

        if (msg.type === 'room:state' && msg.room) {
          setActiveRoom(msg.room);
          activeRoomIdRef.current = msg.room.id;
          setRoomError('');

          // If this room was just created to invite a buddy, nudge them with the exact room code
          if (pendingBuddyNudgeRef.current && msg.room.isPrivate && msg.room.code) {
            const pending = pendingBuddyNudgeRef.current;
            pendingBuddyNudgeRef.current = null;
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'buddy:nudge',
                  targetHandle: pending.handle,
                  fromName: profileRef.current.displayName,
                  message: `Join my study room (${msg.room.code}) for a focus sprint!`,
                  roomCode: msg.room.code,
                })
              );
            }
          }
          return;
        }

        if (msg.type === 'room:roundComplete') {
          const total = Number(msg.totalGoals) || 0;
          const done = Number(msg.completedGoals) || 0;
          setRoundBanner(
            total > 0
              ? `Round finished! ${done} of ${total} room goals checked off. Enjoy your break!`
              : `Focus round complete in ${msg.roomName || 'your room'}! Enjoy your break.`
          );
          setTimeout(() => setRoundBanner(''), 9000);
          return;
        }

        if (msg.type === 'room:message' && msg.message) {
          setActiveRoom((prev) => {
            if (!prev) return prev;
            const exists = prev.messages?.some((m) => m.id === msg.message.id);
            if (exists) return prev;
            return {
              ...prev,
              messages: [...(prev.messages || []), msg.message].slice(-40),
            };
          });
          return;
        }

        if (msg.type === 'room:reaction' && msg.emoji) {
          const rxId = msg.id || `${Date.now()}_${Math.random()}`;
          setReactionsList((prev) => [
            ...prev,
            { id: rxId, emoji: msg.emoji, x: Math.random() * 64 + 18 },
          ]);
          setTimeout(() => {
            setReactionsList((prev) => prev.filter((r) => r.id !== rxId));
          }, 2100);
          return;
        }

        if (msg.type === 'buddy:presence') {
          const list = Array.isArray(msg.buddies)
            ? msg.buddies
            : Array.isArray(msg.online)
              ? msg.online
              : null;
          if (list) setOnlineBuddies(list);
          return;
        }

        if (msg.type === 'buddy:nudged') {
          setNudgeBanner({
            fromName: msg.fromName || 'A study buddy',
            message: msg.message || 'Ready for a focus block?',
            roomCode: msg.roomCode || '',
          });
          return;
        }

        if (msg.type === 'buddy:nudgeSent') {
          setNudgeStatus(
            msg.delivered
              ? `Nudge delivered to ${msg.targetHandle}`
              : `${msg.targetHandle} is currently offline`
          );
          setTimeout(() => setNudgeStatus(''), 3000);
          return;
        }

        if (msg.type === 'room:error') {
          setRoomError(msg.message || 'Unable to join room.');
        }
      };

      ws.onclose = () => {
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (closedByUser) return;
        setConnectionState('reconnecting');
        reconnectTimerRef.current = setTimeout(connect, 2000);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      closedByUser = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        try {
          if (wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'room:leave' }));
          }
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [initialRoomCode, myHandle]);

  useEffect(() => {
    if (modalTab !== 'buddies') return undefined;
    let active = true;
    const refresh = async () => {
      try {
        const res = await fetch('/api/rooms/buddies');
        if (!res.ok) return;
        const data = await res.json();
        if (active && Array.isArray(data.buddies)) {
          setOnlineBuddies(data.buddies);
        }
      } catch {
        // ignore transient errors
      }
    };
    refresh();
    const id = setInterval(refresh, 10000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [modalTab]);

  // Refresh buddy stats over the existing socket without reconnecting
  useEffect(() => {
    if (connectionState !== 'connected') return;
    sendWs({
      type: 'buddy:register',
      handle: myHandle,
      displayName,
      streakDays: Number(myStreak) || 0,
      todayMinutes: Number(myTodayMinutes) || 0,
      status: 'In Flowstate',
    });
  }, [connectionState, sendWs, myHandle, displayName, myStreak, myTodayMinutes]);

  useEffect(() => {
    if (!activeRoom?.timer?.isRunning) return undefined;
    const id = setInterval(() => setTickNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [activeRoom?.timer?.isRunning]);

  // Scroll only the chat messages container (never the entire modal) when new messages arrive
  useEffect(() => {
    const count = activeRoom?.messages?.length || 0;
    if (count > prevMsgCountRef.current && chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
    prevMsgCountRef.current = count;
  }, [activeRoom?.messages?.length]);

  useEffect(() => {
    if (modalCardRef.current) {
      modalCardRef.current.scrollTop = 0;
    }
  }, [modalTab]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleReaction = (emoji) => {
    sendWs({ type: 'room:reaction', emoji });
  };

  const handleCreateGroup = (e) => {
    e.preventDefault();
    const trimmed = groupName.trim();
    if (!trimmed) {
      setRoomError('Enter a name to create a private room.');
      return;
    }
    setRoomError('');
    sendWs({
      type: 'room:create',
      name: trimmed,
      focusMinutes: 45,
      breakMinutes: 10,
      displayName,
      photoURL,
      avatar: '⭐',
      topic: myTopic.trim() || 'Deep Work',
    });
    setGroupName('');
  };

  const handleJoinCustom = (e) => {
    e.preventDefault();
    const code = customRoomCode.trim().toUpperCase();
    if (!code) {
      setRoomError('Enter an invite code to join a private room.');
      return;
    }
    joinRoomById(code);
    setCustomRoomCode('');
  };

  const handleTopicSubmit = (e) => {
    e.preventDefault();
    const clean = myTopic.trim() || 'Deep Work';
    try {
      localStorage.setItem('flowstate_room_topic', clean);
    } catch {
      // ignore
    }
    sendWs({ type: 'member:status', topic: clean });
  };

  const handleGoalSubmit = (e) => {
    e.preventDefault();
    sendWs({ type: 'member:goal', goal: myRoundGoal.trim(), goalDone: myGoalDone });
  };

  const handleToggleMyGoalDone = () => {
    const next = !myGoalDone;
    setMyGoalDone(next);
    sendWs({ type: 'member:goal', goal: myRoundGoal.trim(), goalDone: next });
  };

  const handleSendChat = (e) => {
    e.preventDefault();
    const trimmed = chatText.trim();
    if (!trimmed) return;
    if (sendWs({ type: 'room:message', text: trimmed })) {
      setChatText('');
    }
  };

  const handleSyncClick = () => {
    if (!activeRoom || !onSyncTimer) return;
    const liveRemaining = computeDisplayRemaining(activeRoom.timer);
    setSynced(true);
    onSyncTimer({
      roomName: activeRoom.name,
      focusMinutes: activeRoom.timer?.focusMinutes || activeRoom.focusMinutes || 45,
      breakMinutes: activeRoom.timer?.breakMinutes || activeRoom.breakMinutes || 10,
      phase: activeRoom.timer?.phase || 'focus',
      remainingSec: liveRemaining,
      isRunning: Boolean(activeRoom.timer?.isRunning),
    });
    setTimeout(() => setSynced(false), 2000);
  };

  const handleAddBuddy = (e) => {
    e.preventDefault();
    const cleanHandle = normalizeBuddyHandle(newBuddyHandle);
    if (!cleanHandle || cleanHandle === myHandle) return;
    if (buddies.some((b) => b.handle === cleanHandle)) {
      setNewBuddyHandle('');
      setNewBuddyAlias('');
      return;
    }
    setBuddies((prev) => [
      {
        handle: cleanHandle,
        alias: newBuddyAlias.trim().slice(0, 32) || cleanHandle,
        addedAt: Date.now(),
      },
      ...prev,
    ]);
    setNewBuddyHandle('');
    setNewBuddyAlias('');
  };

  const handleRemoveBuddy = (handle) => {
    setBuddies((prev) => prev.filter((b) => b.handle !== handle));
  };

  const handleNudgeBuddy = (handle, roomCode = '') => {
    sendWs({
      type: 'buddy:nudge',
      targetHandle: handle,
      fromName: displayName,
      message: roomCode
        ? `Join my study room (${roomCode}) for a focus sprint!`
        : 'Time to lock in — ready for a focus block?',
      roomCode,
    });
  };

  const handleStartBuddyRoom = (buddy) => {
    setModalTab('rooms');
    pendingBuddyNudgeRef.current = { handle: buddy.handle };
    sendWs({
      type: 'room:create',
      name: `${displayName.split(' ')[0]} & ${buddy.alias}`,
      focusMinutes: 45,
      breakMinutes: 10,
      displayName,
      photoURL,
      avatar: '⭐',
      topic: myTopic.trim() || 'Deep Work',
    });
  };

  void tickNow;
  const remainingSec = computeDisplayRemaining(activeRoom?.timer);
  const timerRunning = Boolean(activeRoom?.timer?.isRunning);
  const timerPhase = activeRoom?.timer?.phase || 'focus';

  const membersWithGoals = (activeRoom?.members || []).filter((m) => m.roundGoal);
  const completedGoalsCount = membersWithGoals.filter((m) => m.goalDone).length;

  const onlineBuddyMap = useMemo(() => {
    const map = new Map();
    onlineBuddies.forEach((b) => map.set(b.handle, b));
    return map;
  }, [onlineBuddies]);

  return (
    <div className="rooms-modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Live Study Rooms and Accountability Buddies">
      <div className="rooms-modal-card" ref={modalCardRef} onClick={(e) => e.stopPropagation()} data-testid="live-rooms-modal">
        {/* Floating live reactions display */}
        <div className="rooms-floating-reactions-stage" aria-hidden="true">
          {reactionsList.map((r) => (
            <span key={r.id} className="rooms-floating-reaction" style={{ left: `${r.x}%` }}>
              {r.emoji}
            </span>
          ))}
        </div>

        {/* Modal Header */}
        <div className="rooms-modal-header">
          <div className="rooms-header-left">
            <div className="rooms-header-kicker">
              <span>Live Community</span>
              <span aria-hidden="true">·</span>
              <span>
                {connectionState === 'connected'
                  ? 'Connected'
                  : connectionState === 'reconnecting'
                    ? 'Reconnecting…'
                    : 'Connecting…'}
              </span>
            </div>
            <h2 className="rooms-title">Focus together in real time</h2>
            <p className="rooms-subtitle">
              Synchronized study halls, round accountability check-ins, and personal study buddies.
            </p>
          </div>
          <button
            type="button"
            className="rooms-close-btn"
            onClick={onClose}
            aria-label="Close Live Rooms"
          >
            <IconX size={16} />
          </button>
        </div>

        {/* Top Switcher: Live Rooms | Study Buddies */}
        <div className="fs-rooms-tab-bar" role="tablist" aria-label="Community views">
          <button
            type="button"
            role="tab"
            aria-selected={modalTab === 'rooms'}
            className={`fs-rooms-tab ${modalTab === 'rooms' ? 'is-active' : ''}`}
            onClick={() => setModalTab('rooms')}
          >
            Live Rooms
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={modalTab === 'buddies'}
            className={`fs-rooms-tab ${modalTab === 'buddies' ? 'is-active' : ''}`}
            onClick={() => setModalTab('buddies')}
          >
            Study Buddies ({buddies.length})
          </button>
        </div>

        {nudgeBanner && (
          <div className="fs-nudge-banner" role="status">
            <span>
              <strong>{nudgeBanner.fromName}</strong> nudged you: {nudgeBanner.message}
            </span>
            <div className="fs-nudge-banner-actions">
              {nudgeBanner.roomCode && (
                <button
                  type="button"
                  className="fs-primary-btn"
                  onClick={() => {
                    setModalTab('rooms');
                    joinRoomById(nudgeBanner.roomCode);
                    setNudgeBanner(null);
                  }}
                >
                  Join {nudgeBanner.roomCode}
                </button>
              )}
              <button type="button" className="fs-icon-subtle-btn" onClick={() => setNudgeBanner(null)}>
                ✕
              </button>
            </div>
          </div>
        )}

        {roundBanner && (
          <div className="fs-round-complete-banner" role="status">
            {roundBanner}
          </div>
        )}

        {roomError && (
          <div className="rooms-error-banner" role="alert">
            <span>{roomError}</span>
            <button type="button" onClick={() => setRoomError('')} aria-label="Dismiss error">
              ✕
            </button>
          </div>
        )}

        {modalTab === 'rooms' ? (
          <>
            {/* Public Rooms Grid */}
            <div className="rooms-selector-grid" data-testid="live-rooms-grid">
              {rooms.map((room) => {
                const isSelected = activeRoom?.id === room.id;
                return (
                  <button
                    key={room.id}
                    type="button"
                    className={`room-card-btn ${isSelected ? 'active' : ''}`}
                    onClick={() => joinRoomById(room.id)}
                    data-testid={`room-card-${room.id}`}
                  >
                    <div className="room-card-top">
                      <span className="room-card-name">{room.name}</span>
                      <span className="room-online-count tabular-nums">
                        {room.onlineCount || 0} online
                      </span>
                    </div>
                    <div className="room-card-meta tabular-nums">
                      <span>{room.pomodoro} min</span>
                      <span aria-hidden="true">·</span>
                      <span>{room.timer?.isRunning ? 'Running' : room.tag}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Room Detail Panel */}
            {activeRoom && (
              <div className="active-room-panel" data-testid="active-room-panel">
                <div className="active-room-header">
                  <div className="active-room-title-block">
                    <div>
                      <h3 className="active-room-heading" data-testid="active-room-heading">
                        {activeRoom.name}
                        {activeRoom.isPrivate && (
                          <span className="room-private-code-tag">{activeRoom.code}</span>
                        )}
                      </h3>
                      <span className="active-room-sub">
                        {activeRoom.ambience || 'Lofi Beats'} · {activeRoom.pomodoro} cadence
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className={`room-sync-timer-btn ${synced ? 'synced' : ''}`}
                    onClick={handleSyncClick}
                    title="Sync your personal Flowstate timer to this room"
                    data-testid="room-sync-timer-btn"
                  >
                    {synced ? 'Synced to Timer' : 'Sync My Timer'}
                  </button>
                </div>

                {/* Shared Authoritative Room Timer */}
                <div className="room-shared-timer-bar">
                  <div className="room-shared-timer-left">
                    <span className={`room-phase-label ${timerPhase === 'break' ? 'is-break' : ''}`}>
                      {timerPhase === 'focus' ? 'Focus' : 'Break'}
                    </span>
                    <span className="room-shared-countdown tabular-nums" data-testid="room-timer-countdown">
                      {formatCountdown(remainingSec)}
                    </span>
                    <span className="room-shared-meta">
                      {timerRunning
                        ? `Running${activeRoom.timer?.startedBy ? ` · started by ${activeRoom.timer.startedBy}` : ''}`
                        : 'Ready to start together'}
                    </span>
                  </div>
                  <div className="room-shared-timer-actions">
                    <button
                      type="button"
                      className="room-timer-btn room-timer-btn--primary"
                      onClick={() => sendWs({ type: timerRunning ? 'timer:pause' : 'timer:start' })}
                      data-testid="room-timer-toggle-btn"
                    >
                      {timerRunning ? <IconPause size={13} /> : <IconPlay size={13} />}
                      <span>{timerRunning ? 'Pause' : 'Start Room'}</span>
                    </button>
                    <button
                      type="button"
                      className="room-timer-btn"
                      onClick={() => sendWs({ type: 'timer:reset' })}
                      title="Reset room timer"
                    >
                      <IconRotateCcw size={13} />
                    </button>
                    <button
                      type="button"
                      className="room-timer-btn"
                      onClick={() => sendWs({ type: 'timer:switchPhase' })}
                      title="Switch between Focus and Break"
                    >
                      {timerPhase === 'focus' ? 'Break' : 'Focus'}
                    </button>
                  </div>
                </div>

                {/* Round Accountability Goals */}
                <div className="fs-round-goals-box">
                  <div className="fs-round-goals-head">
                    <span>Round Accountability Check-In</span>
                    <span className="tabular-nums">
                      {completedGoalsCount}/{membersWithGoals.length} goals checked off
                    </span>
                  </div>
                  <form className="fs-round-goal-form" onSubmit={handleGoalSubmit}>
                    <button
                      type="button"
                      className={`fs-goal-check-btn ${myGoalDone ? 'is-done' : ''}`}
                      onClick={handleToggleMyGoalDone}
                      aria-label="Mark round goal complete"
                      title="Mark round goal complete"
                    >
                      <IconCheck size={13} />
                    </button>
                    <input
                      type="text"
                      value={myRoundGoal}
                      onChange={(e) => setMyRoundGoal(e.target.value)}
                      onBlur={handleGoalSubmit}
                      placeholder="Declare your 1-line goal for this round..."
                      maxLength={120}
                    />
                    <button type="submit" className="fs-subtle-btn">
                      Set Goal
                    </button>
                  </form>
                  {membersWithGoals.length > 0 && (
                    <div className="fs-room-goals-list">
                      {membersWithGoals.map((m) => (
                        <div key={m.id} className={`fs-room-goal-row ${m.goalDone ? 'is-done' : ''}`}>
                          <span className="fs-room-goal-check">{m.goalDone ? '✓' : '○'}</span>
                          <strong>{m.name}:</strong>
                          <span>{m.roundGoal}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Active Members + Personal Focus Topic */}
                <div className="active-room-members-section">
                  <div className="members-section-header">
                    <span>In this room ({activeRoom.members?.length || 1})</span>
                    <form className="room-topic-form" onSubmit={handleTopicSubmit}>
                      <input
                        type="text"
                        value={myTopic}
                        onChange={(e) => setMyTopic(e.target.value)}
                        onBlur={handleTopicSubmit}
                        placeholder="What are you working on?"
                        maxLength={40}
                        aria-label="Your current study topic"
                      />
                    </form>
                  </div>

                  <div className="members-chips-list">
                    {(activeRoom.members || []).map((member) => {
                      const isYou = member.id === myMemberId;
                      const initial = (member.name || 'G').trim().charAt(0).toUpperCase();
                      return (
                        <div key={member.id} className={`member-chip ${isYou ? 'member-chip--you' : ''}`}>
                          <div className="member-avatar-box" style={{ borderColor: isYou ? '#f4f4f6' : 'rgba(255,255,255,0.18)' }}>
                            {member.photoURL ? (
                              <img src={member.photoURL} alt={member.name} className="member-img" referrerPolicy="no-referrer" />
                            ) : (
                              <span>{initial}</span>
                            )}
                          </div>
                          <div className="member-info">
                            <span className="member-name">
                              {member.name}
                              {isYou ? ' (You)' : ''}
                            </span>
                            <span className="member-status">{member.topic || member.status || 'In Flowstate'}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Live Room Check-In Chat */}
                <div className="room-checkin-section">
                  <div className="room-checkin-messages" ref={chatContainerRef} data-testid="room-checkin-messages">
                    {!activeRoom.messages || activeRoom.messages.length === 0 ? (
                      <div className="room-checkin-empty">
                        Share what you are tackling this block — check-ins stay brief and supportive.
                      </div>
                    ) : (
                      activeRoom.messages.map((m) => (
                        <div key={m.id} className="room-checkin-line">
                          <strong>{m.senderName}:</strong> <span>{m.text}</span>
                        </div>
                      ))
                    )}
                  </div>
                  <form className="room-checkin-form" onSubmit={handleSendChat}>
                    <input
                      type="text"
                      value={chatText}
                      onChange={(e) => setChatText(e.target.value)}
                      placeholder="Post a quick goal check-in..."
                      maxLength={180}
                      data-testid="room-checkin-input"
                    />
                    <button type="submit" disabled={!chatText.trim()} data-testid="room-checkin-send">
                      Send
                    </button>
                  </form>
                </div>

                {/* Cheer & Reaction Bar */}
                <div className="rooms-reactions-bar">
                  <span className="reactions-label">Send study energy to the room:</span>
                  <div className="reactions-btns-group">
                    {REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        className="reaction-burst-btn"
                        onClick={() => handleReaction(emoji)}
                        title={`Send ${emoji}`}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Private Study Group Controls */}
            <div className="custom-room-footer">
              <form className="create-group-form" onSubmit={handleCreateGroup}>
                <span className="custom-room-label">Create a private room</span>
                <input
                  type="text"
                  className="custom-room-input"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="e.g. Biology Finals"
                  maxLength={32}
                  data-testid="create-private-room-input"
                />
                <button type="submit" className="custom-room-submit-btn" data-testid="create-private-room-btn">
                  Create
                </button>
              </form>

              <form className="custom-room-form" onSubmit={handleJoinCustom}>
                <span className="custom-room-label">Join with invite code</span>
                <input
                  type="text"
                  className="custom-room-input"
                  value={customRoomCode}
                  onChange={(e) => setCustomRoomCode(e.target.value.toUpperCase())}
                  placeholder="e.g. BIOLO-492"
                  maxLength={16}
                  data-testid="join-private-room-input"
                />
                <button type="submit" className="custom-room-submit-btn" data-testid="join-private-room-btn">
                  Join
                </button>
              </form>

              {activeRoom?.isPrivate && activeRoom?.code && (
                <button
                  type="button"
                  className="group-share-code"
                  onClick={() => {
                    const shareUrl = `${window.location.origin}/?room=${encodeURIComponent(activeRoom.code)}`;
                    navigator.clipboard?.writeText(shareUrl).catch(() => {});
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 2200);
                  }}
                  title="Copy direct invite link"
                  data-testid="private-room-share-code"
                >
                  Invite Link <strong>{copiedCode ? 'COPIED!' : activeRoom.code}</strong> · {copiedCode ? 'direct URL copied' : 'click to copy link'}
                </button>
              )}
            </div>
          </>
        ) : (
          /* ════════════ STUDY BUDDIES TAB ════════════ */
          <div className="fs-buddies-panel">
            <div className="fs-my-handle-card">
              <div>
                <div className="fs-my-handle-label">Your Accountability Handle</div>
                <div className="fs-my-handle-value tabular-nums">{myHandle}</div>
                <div className="fs-my-handle-meta tabular-nums">
                  {myStreak}d streak · {myTodayMinutes}m focused today · keep both tabs on the same site link
                </div>
              </div>
              <button
                type="button"
                className="fs-subtle-btn"
                onClick={() => {
                  navigator.clipboard?.writeText(myHandle).catch(() => {});
                  setCopiedHandle(true);
                  setTimeout(() => setCopiedHandle(false), 1800);
                }}
              >
                {copiedHandle ? 'Handle Copied' : 'Copy Handle'}
              </button>
            </div>

            <form className="fs-add-buddy-form" onSubmit={handleAddBuddy}>
              <input
                type="text"
                value={newBuddyHandle}
                onChange={(e) => setNewBuddyHandle(e.target.value.toUpperCase())}
                placeholder="Buddy handle (e.g. SCHOLAR-4821)"
                maxLength={24}
              />
              <input
                type="text"
                value={newBuddyAlias}
                onChange={(e) => setNewBuddyAlias(e.target.value)}
                placeholder="Nickname (optional)"
                maxLength={32}
              />
              <button type="submit" className="fs-primary-btn" disabled={!newBuddyHandle.trim()}>
                Add Buddy
              </button>
            </form>

            {nudgeStatus && <div className="fs-nudge-status">{nudgeStatus}</div>}

            {buddies.length === 0 ? (
              <div className="fs-empty-box">
                <h3>No accountability partners yet</h3>
                <p>
                  Share your handle with a friend to compare daily focus minutes, send live nudges, and jump into private focus sprints.
                </p>
              </div>
            ) : (
              <div className="fs-buddies-list">
                {buddies.map((buddy) => {
                  const live = onlineBuddyMap.get(buddy.handle);
                  return (
                    <div key={buddy.handle} className="fs-buddy-row">
                      <div className="fs-buddy-info">
                        <div className="fs-buddy-name-line">
                          <strong>{buddy.alias}</strong>
                          <span className="fs-buddy-handle-text tabular-nums">{buddy.handle}</span>
                          <span className={`fs-buddy-presence ${live ? 'is-online' : ''}`}>
                            {live ? 'Online' : 'Offline'}
                          </span>
                        </div>
                        <div className="fs-buddy-stats tabular-nums">
                          {live
                            ? `${live.streakDays || 0}d streak · ${live.todayMinutes || 0}m today`
                            : 'Offline · stats update when connected'}
                        </div>
                      </div>
                      <div className="fs-buddy-actions">
                        <button
                          type="button"
                          className="fs-subtle-btn"
                          onClick={() => handleNudgeBuddy(buddy.handle)}
                        >
                          Nudge
                        </button>
                        <button
                          type="button"
                          className="fs-primary-btn"
                          onClick={() => handleStartBuddyRoom(buddy)}
                        >
                          Start Room
                        </button>
                        <button
                          type="button"
                          className="fs-icon-subtle-btn"
                          onClick={() => handleRemoveBuddy(buddy.handle)}
                          aria-label={`Remove ${buddy.alias}`}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default LiveRoomsModal;
