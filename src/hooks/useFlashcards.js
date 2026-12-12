import { useState, useEffect, useCallback, useMemo } from 'react';

const FLASHCARDS_STORAGE_KEY = 'flowstate_flashcards_v1';
const FLASHCARDS_EVENT = 'flowstate:flashcards-updated';

const DAY_MS = 24 * 60 * 60 * 1000;

const loadCards = () => {
  try {
    const raw = localStorage.getItem(FLASHCARDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveCards = (cards) => {
  try {
    localStorage.setItem(FLASHCARDS_STORAGE_KEY, JSON.stringify(cards));
    window.dispatchEvent(new CustomEvent(FLASHCARDS_EVENT, { detail: cards }));
  } catch {
    // ignore quota errors
  }
};

/**
 * Computes next SM-2 scheduling state for a flashcard.
 * quality: 0 = Again, 1 = Hard, 2 = Good, 3 = Easy
 */
export const computeNextSM2 = (card, quality, now = Date.now()) => {
  const prevReps = Number(card.repetitions) || 0;
  const prevInterval = Number(card.intervalDays) || 0;
  const prevEase = Number(card.easeFactor) || 2.5;
  const prevLapses = Number(card.lapses) || 0;

  if (quality === 0) {
    // Again — reset repetitions, schedule in 10 minutes
    return {
      repetitions: 0,
      intervalDays: 0,
      easeFactor: Math.max(1.3, Number((prevEase - 0.2).toFixed(2))),
      lapses: prevLapses + 1,
      dueAt: now + 10 * 60 * 1000,
      label: '10m',
    };
  }

  let repetitions = prevReps + 1;
  let intervalDays;
  let easeFactor = prevEase;

  if (quality === 1) {
    // Hard
    intervalDays = prevReps === 0 ? 0.5 : Math.max(1, Math.round(prevInterval * 1.2));
    easeFactor = Math.max(1.3, prevEase - 0.15);
  } else if (quality === 2) {
    // Good
    if (prevReps === 0) intervalDays = 1;
    else if (prevReps === 1) intervalDays = 6;
    else intervalDays = Math.max(2, Math.round(prevInterval * prevEase));
  } else {
    // Easy (quality === 3)
    if (prevReps === 0) intervalDays = 4;
    else if (prevReps === 1) intervalDays = 10;
    else intervalDays = Math.max(4, Math.round(prevInterval * prevEase * 1.3));
    easeFactor = Math.min(3.0, prevEase + 0.15);
  }

  const label =
    intervalDays < 1
      ? `${Math.round(intervalDays * 24)}h`
      : intervalDays === 1
        ? '1d'
        : intervalDays >= 30
          ? `${(intervalDays / 30).toFixed(1).replace(/\.0$/, '')}mo`
          : `${intervalDays}d`;

  return {
    repetitions,
    intervalDays,
    easeFactor: Number(easeFactor.toFixed(2)),
    lapses: prevLapses,
    dueAt: now + intervalDays * DAY_MS,
    label,
  };
};

export const previewIntervals = (card) => ({
  again: computeNextSM2(card, 0).label,
  hard: computeNextSM2(card, 1).label,
  good: computeNextSM2(card, 2).label,
  easy: computeNextSM2(card, 3).label,
});

export const addFlashcardsDirect = (items) => {
  const existing = loadCards();
  const now = Date.now();
  const normalizedExisting = new Set(
    existing.map((c) => `${(c.question || '').trim().toLowerCase()}::${(c.answer || '').trim().toLowerCase()}`)
  );

  const additions = [];
  for (const item of items) {
    const question = String(item?.question || '').trim().slice(0, 500);
    const answer = String(item?.answer || '').trim().slice(0, 1200);
    const subject = String(item?.subject || 'General').trim().slice(0, 60) || 'General';
    if (!question || !answer) continue;
    const dedupeKey = `${question.toLowerCase()}::${answer.toLowerCase()}`;
    if (normalizedExisting.has(dedupeKey)) continue;
    normalizedExisting.add(dedupeKey);
    additions.push({
      id: `fc_${now}_${Math.random().toString(36).slice(2, 8)}`,
      question,
      answer,
      subject,
      source: item?.source || 'manual',
      repetitions: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      lapses: 0,
      dueAt: now,
      createdAt: now,
      lastReviewedAt: null,
    });
  }

  if (additions.length === 0) return 0;
  saveCards([...additions, ...existing].slice(0, 600));
  return additions.length;
};

export const useFlashcards = () => {
  const [cards, setCards] = useState(loadCards);

  useEffect(() => {
    const sync = (event) => {
      if (event?.detail && Array.isArray(event.detail)) {
        setCards(event.detail);
      } else {
        setCards(loadCards());
      }
    };
    window.addEventListener(FLASHCARDS_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(FLASHCARDS_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const addCard = useCallback(({ question, answer, subject = 'General', source = 'manual' }) => {
    return addFlashcardsDirect([{ question, answer, subject, source }]);
  }, []);

  const addCardsBulk = useCallback((items) => {
    return addFlashcardsDirect(items);
  }, []);

  const reviewCard = useCallback((id, quality) => {
    const now = Date.now();
    const current = loadCards();
    const updated = current.map((card) => {
      if (card.id !== id) return card;
      const next = computeNextSM2(card, quality, now);
      return {
        ...card,
        repetitions: next.repetitions,
        intervalDays: next.intervalDays,
        easeFactor: next.easeFactor,
        lapses: next.lapses,
        dueAt: next.dueAt,
        lastReviewedAt: now,
      };
    });
    saveCards(updated);
  }, []);

  const deleteCard = useCallback((id) => {
    const current = loadCards();
    saveCards(current.filter((c) => c.id !== id));
  }, []);

  const dueCards = useMemo(() => {
    const now = Date.now();
    return cards
      .filter((c) => (Number(c.dueAt) || 0) <= now)
      .sort((a, b) => (Number(a.dueAt) || 0) - (Number(b.dueAt) || 0));
  }, [cards]);

  const subjects = useMemo(() => {
    const set = new Set(cards.map((c) => c.subject || 'General'));
    return ['All', ...Array.from(set).sort()];
  }, [cards]);

  return {
    cards,
    dueCards,
    dueCount: dueCards.length,
    subjects,
    addCard,
    addCardsBulk,
    reviewCard,
    deleteCard,
  };
};
