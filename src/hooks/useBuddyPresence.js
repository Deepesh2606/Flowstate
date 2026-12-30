import { useEffect, useMemo, useRef, useState } from 'react';
import { getOrCreateBuddyHandle } from '../utils/buddyHandle';

/**
 * Keeps the current user registered as Online on /ws/rooms for as long as the
 * Flowstate tab is open (even when the Live Rooms modal is closed).
 * Also delivers incoming buddy nudges to the caller.
 */
export const useBuddyPresence = ({ currentUser, streakDays = 0, todayMinutes = 0, onNudged }) => {
  const displayName = currentUser?.displayName || 'Guest Scholar';
  const myHandle = useMemo(() => getOrCreateBuddyHandle(displayName), [displayName]);
  const [onlineBuddies, setOnlineBuddies] = useState([]);
  const [presenceConnected, setPresenceConnected] = useState(false);

  const wsRef = useRef(null);
  const statsRef = useRef({ displayName, streakDays, todayMinutes });
  const onNudgedRef = useRef(onNudged);

  useEffect(() => {
    statsRef.current = { displayName, streakDays, todayMinutes };
  }, [displayName, streakDays, todayMinutes]);

  useEffect(() => {
    onNudgedRef.current = onNudged;
  }, [onNudged]);

  useEffect(() => {
    let closedByUser = false;
    let reconnectTimer = null;
    let pingTimer = null;

    const sendRegister = (ws) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const { displayName: name, streakDays: s, todayMinutes: m } = statsRef.current;
      ws.send(
        JSON.stringify({
          type: 'buddy:register',
          handle: myHandle,
          displayName: name,
          streakDays: Number(s) || 0,
          todayMinutes: Number(m) || 0,
          status: 'In Flowstate',
        })
      );
    };

    const connect = () => {
      if (closedByUser) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/rooms`);
      wsRef.current = ws;

      ws.onopen = () => {
        setPresenceConnected(true);
        sendRegister(ws);
        if (pingTimer) clearInterval(pingTimer);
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
        if ((msg.type === 'connected' || msg.type === 'buddy:presence') && Array.isArray(msg.buddies)) {
          setOnlineBuddies(msg.buddies);
          return;
        }
        if (msg.type === 'buddy:nudged') {
          onNudgedRef.current?.(msg);
        }
      };

      ws.onclose = () => {
        setPresenceConnected(false);
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!closedByUser) {
          reconnectTimer = setTimeout(connect, 2500);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    const handleWake = () => {
      if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
        if (reconnectTimer) clearTimeout(reconnectTimer);
        connect();
      } else if (wsRef.current.readyState === WebSocket.OPEN) {
        sendRegister(wsRef.current);
      }
    };

    window.addEventListener('online', handleWake);
    document.addEventListener('visibilitychange', handleWake);

    return () => {
      closedByUser = true;
      window.removeEventListener('online', handleWake);
      document.removeEventListener('visibilitychange', handleWake);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [myHandle]);

  useEffect(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'buddy:register',
          handle: myHandle,
          displayName,
          streakDays: Number(streakDays) || 0,
          todayMinutes: Number(todayMinutes) || 0,
          status: 'In Flowstate',
        })
      );
    }
  }, [myHandle, displayName, streakDays, todayMinutes]);

  return { myHandle, onlineBuddies, presenceConnected };
};
