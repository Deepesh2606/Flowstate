import React, { useState, useMemo } from 'react';
import { useFlashcards, previewIntervals } from '../../hooks/useFlashcards';
import { IconX, IconTrash, IconCheck } from '../Icons';

const formatDueLabel = (dueAt) => {
  const diff = (Number(dueAt) || 0) - Date.now();
  if (diff <= 0) return 'Due now';
  const mins = Math.round(diff / 60000);
  if (mins < 60) return `In ${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `In ${hours}h`;
  const days = Math.round(hours / 24);
  return `In ${days}d`;
};

const FlashcardsDrawer = ({ onClose }) => {
  const { cards, dueCards, dueCount, subjects, addCard, reviewCard, deleteCard } = useFlashcards();
  const [activeTab, setActiveTab] = useState('review'); // 'review' | 'deck' | 'add'
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [isFlipped, setIsFlipped] = useState(false);
  const [reviewedInSession, setReviewedInSession] = useState(0);

  // Add card form
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [subject, setSubject] = useState('General');
  const [savedNotice, setSavedNotice] = useState(false);

  const filteredDue = useMemo(() => {
    if (subjectFilter === 'All') return dueCards;
    return dueCards.filter((c) => (c.subject || 'General') === subjectFilter);
  }, [dueCards, subjectFilter]);

  const filteredDeck = useMemo(() => {
    if (subjectFilter === 'All') return cards;
    return cards.filter((c) => (c.subject || 'General') === subjectFilter);
  }, [cards, subjectFilter]);

  const activeCard = filteredDue[0] || null;
  const intervals = useMemo(() => (activeCard ? previewIntervals(activeCard) : null), [activeCard]);

  const handleRate = (quality) => {
    if (!activeCard) return;
    reviewCard(activeCard.id, quality);
    setIsFlipped(false);
    setReviewedInSession((c) => c + 1);
  };

  const handleCreate = (e) => {
    e.preventDefault();
    if (!question.trim() || !answer.trim()) return;
    const added = addCard({
      question: question.trim(),
      answer: answer.trim(),
      subject: subject.trim() || 'General',
      source: 'manual',
    });
    if (added > 0) {
      setQuestion('');
      setAnswer('');
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    }
  };

  return (
    <div className="fs-drawer-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Spaced repetition flashcards">
      <aside className="fs-study-drawer fs-flashcards-drawer" onClick={(e) => e.stopPropagation()}>
        <header className="fs-study-drawer-header">
          <div>
            <h2 className="fs-study-drawer-title">Spaced Repetition</h2>
            <p className="fs-study-drawer-meta">
              <span>{dueCount} due</span>
              <span aria-hidden="true">·</span>
              <span>{cards.length} total cards</span>
              {reviewedInSession > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{reviewedInSession} reviewed</span>
                </>
              )}
            </p>
          </div>
          <button type="button" className="fs-icon-close-btn" onClick={onClose} aria-label="Close flashcards">
            <IconX size={16} />
          </button>
        </header>

        <div className="fs-drawer-tabs" role="tablist" aria-label="Flashcard sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'review'}
            className={`fs-drawer-tab ${activeTab === 'review' ? 'is-active' : ''}`}
            onClick={() => {
              setActiveTab('review');
              setIsFlipped(false);
            }}
          >
            Review Queue ({filteredDue.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'deck'}
            className={`fs-drawer-tab ${activeTab === 'deck' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('deck')}
          >
            All Cards ({cards.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'add'}
            className={`fs-drawer-tab ${activeTab === 'add' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('add')}
          >
            New Card
          </button>
        </div>

        {activeTab !== 'add' && subjects.length > 2 && (
          <div className="fs-filter-row">
            <label htmlFor="fc-subject-filter" className="fs-filter-label">Deck</label>
            <select
              id="fc-subject-filter"
              className="fs-inline-select"
              value={subjectFilter}
              onChange={(e) => {
                setSubjectFilter(e.target.value);
                setIsFlipped(false);
              }}
            >
              {subjects.map((sub) => (
                <option key={sub} value={sub}>{sub}</option>
              ))}
            </select>
          </div>
        )}

        <div className="fs-study-drawer-body">
          {activeTab === 'review' && (
            activeCard ? (
              <div className="fs-sm2-stage">
                <div className="fs-sm2-card-meta">
                  <span>{activeCard.subject || 'General'}</span>
                  <span aria-hidden="true">·</span>
                  <span>Rep {activeCard.repetitions || 0}</span>
                  <span aria-hidden="true">·</span>
                  <span>Ease {(activeCard.easeFactor || 2.5).toFixed(2)}</span>
                </div>

                <button
                  type="button"
                  className={`fs-sm2-card ${isFlipped ? 'is-flipped' : ''}`}
                  onClick={() => setIsFlipped((v) => !v)}
                  aria-label={isFlipped ? 'Showing answer, click to show question' : 'Showing question, click to reveal answer'}
                >
                  <span className="fs-sm2-side-label">{isFlipped ? 'Answer' : 'Question'}</span>
                  <div className="fs-sm2-card-text">
                    {isFlipped ? activeCard.answer : activeCard.question}
                  </div>
                  <span className="fs-sm2-hint">
                    {isFlipped ? 'Click card to flip back' : 'Click card to reveal answer'}
                  </span>
                </button>

                {!isFlipped ? (
                  <button
                    type="button"
                    className="fs-primary-btn fs-sm2-reveal-btn"
                    onClick={() => setIsFlipped(true)}
                  >
                    Reveal Answer
                  </button>
                ) : (
                  <div className="fs-sm2-rating-grid">
                    <button type="button" className="fs-sm2-rate-btn is-again" onClick={() => handleRate(0)}>
                      <strong>Again</strong>
                      <span>{intervals?.again}</span>
                    </button>
                    <button type="button" className="fs-sm2-rate-btn is-hard" onClick={() => handleRate(1)}>
                      <strong>Hard</strong>
                      <span>{intervals?.hard}</span>
                    </button>
                    <button type="button" className="fs-sm2-rate-btn is-good" onClick={() => handleRate(2)}>
                      <strong>Good</strong>
                      <span>{intervals?.good}</span>
                    </button>
                    <button type="button" className="fs-sm2-rate-btn is-easy" onClick={() => handleRate(3)}>
                      <strong>Easy</strong>
                      <span>{intervals?.easy}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="fs-empty-box">
                <div className="fs-empty-icon-circle">
                  <IconCheck size={20} />
                </div>
                <h3>{cards.length === 0 ? 'Your SM-2 deck is empty' : 'All caught up for now'}</h3>
                <p>
                  {cards.length === 0
                    ? 'Save cards directly from Active Recall, Gemini Chat, or Study Reader quizzes — or create your first card below.'
                    : 'Every due card in this deck has been reviewed. Your next cards will surface automatically on schedule.'}
                </p>
                <button type="button" className="fs-primary-btn" onClick={() => setActiveTab('add')}>
                  Create a Flashcard
                </button>
              </div>
            )
          )}

          {activeTab === 'deck' && (
            filteredDeck.length === 0 ? (
              <div className="fs-empty-box">
                <h3>No cards in this deck</h3>
                <p>Switch to New Card or save questions from Active Recall, Gemini Chat, or the Study Reader.</p>
              </div>
            ) : (
              <div className="fs-deck-list">
                {filteredDeck.map((card) => (
                  <article key={card.id} className="fs-deck-item">
                    <div className="fs-deck-item-head">
                      <span className="fs-deck-item-meta">
                        {card.subject || 'General'} · {formatDueLabel(card.dueAt)} · Rep {card.repetitions || 0}
                      </span>
                      <button
                        type="button"
                        className="fs-icon-subtle-btn"
                        onClick={() => deleteCard(card.id)}
                        aria-label="Delete flashcard"
                        title="Delete card"
                      >
                        <IconTrash size={14} />
                      </button>
                    </div>
                    <div className="fs-deck-item-q">{card.question}</div>
                    <div className="fs-deck-item-a">{card.answer}</div>
                  </article>
                ))}
              </div>
            )
          )}

          {activeTab === 'add' && (
            <form className="fs-fc-form" onSubmit={handleCreate}>
              <label className="fs-field">
                <span>Subject / Deck</span>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Organic Chemistry, Algorithms"
                  maxLength={60}
                />
              </label>

              <label className="fs-field">
                <span>Question (Front)</span>
                <textarea
                  rows={3}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="What is the time complexity of building a binary heap?"
                  maxLength={500}
                  required
                />
              </label>

              <label className="fs-field">
                <span>Answer (Back)</span>
                <textarea
                  rows={4}
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder="O(n) using Floyd's bottom-up heapify algorithm."
                  maxLength={1200}
                  required
                />
              </label>

              <div className="fs-fc-form-actions">
                <button type="submit" className="fs-primary-btn" disabled={!question.trim() || !answer.trim()}>
                  Save to SM-2 Deck
                </button>
                {savedNotice && <span className="fs-saved-inline">Saved to review queue</span>}
              </div>
            </form>
          )}
        </div>
      </aside>
    </div>
  );
};

export default FlashcardsDrawer;
