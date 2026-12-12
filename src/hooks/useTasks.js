import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { subscribeTasks, addTask, updateTask, deleteTask } from '../firebase/firestore';

const GUEST_TASKS_KEY = 'flowstate_guest_tasks_v1';

const loadGuestTasks = () => {
  try {
    const raw = localStorage.getItem(GUEST_TASKS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveGuestTasks = (nextTasks) => {
  try {
    localStorage.setItem(GUEST_TASKS_KEY, JSON.stringify(nextTasks));
    window.dispatchEvent(new Event('flowstate:guest-tasks-updated'));
  } catch {
    // ignore storage errors
  }
};

export const useTasks = () => {
  const { currentUser } = useAuth();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!currentUser) {
      setTasks(loadGuestTasks());
      setLoading(false);
      const syncGuest = () => setTasks(loadGuestTasks());
      window.addEventListener('flowstate:guest-tasks-updated', syncGuest);
      return () => window.removeEventListener('flowstate:guest-tasks-updated', syncGuest);
    }
    setLoading(true);
    const unsub = subscribeTasks(currentUser.uid, (data, err) => {
      setTasks(data || []);
      setLoading(false);
      if (err) console.error('Tasks loading error:', err);
    });
    return unsub;
  }, [currentUser]);

  const handleAddTask = useCallback(async (text) => {
    const clean = (text || '').trim();
    if (!clean) return;
    if (!currentUser) {
      const current = loadGuestTasks();
      const next = [
        { id: `gt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, text: clean, completed: false, createdAt: Date.now() },
        ...current,
      ];
      saveGuestTasks(next);
      return;
    }
    await addTask(currentUser.uid, clean);
  }, [currentUser]);

  const handleToggleTask = useCallback(async (taskId, currentStatus) => {
    if (!currentUser) {
      const next = loadGuestTasks().map((t) => (t.id === taskId ? { ...t, completed: !currentStatus } : t));
      saveGuestTasks(next);
      return;
    }
    await updateTask(currentUser.uid, taskId, { completed: !currentStatus });
  }, [currentUser]);

  const handleDeleteTask = useCallback(async (taskId) => {
    if (!currentUser) {
      const next = loadGuestTasks().filter((t) => t.id !== taskId);
      saveGuestTasks(next);
      return;
    }
    await deleteTask(currentUser.uid, taskId);
  }, [currentUser]);

  return {
    tasks,
    loading,
    addTask: handleAddTask,
    toggleTask: handleToggleTask,
    deleteTask: handleDeleteTask,
  };
};
