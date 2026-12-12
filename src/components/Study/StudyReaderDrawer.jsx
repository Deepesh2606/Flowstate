import React, { useState, useEffect, useRef, useMemo } from 'react';
import { addFlashcardsDirect } from '../../hooks/useFlashcards';
import { IconX, IconSparkles, IconTrash, IconCheck } from '../Icons';

const DOCS_STORAGE_KEY = 'flowstate_study_docs_v1';

const loadSavedDocs = () => {
  try {
    const raw = localStorage.getItem(DOCS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveDocs = (docs) => {
  try {
    // Only persist text/markdown docs & highlights (PDF blob URLs are session-scoped)
    const persistable = docs
      .filter((d) => d.kind === 'text')
      .slice(0, 15)
      .map((d) => ({
        id: d.id,
        title: d.title,
        kind: 'text',
        content: d.content.slice(0, 25000),
        highlights: Array.isArray(d.highlights) ? d.highlights : [],
        notes: (d.notes || '').slice(0, 4000),
        updatedAt: d.updatedAt,
      }));
    localStorage.setItem(DOCS_STORAGE_KEY, JSON.stringify(persistable));
  } catch {
    // ignore storage quota errors
  }
};

const StudyReaderDrawer = ({ onClose }) => {
  const [docs, setDocs] = useState(loadSavedDocs);
  const [activeDocId, setActiveDocId] = useState(() => loadSavedDocs()[0]?.id || null);
  const [pasteMode, setPasteMode] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');

  // Quiz state
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState('');
  const [quizData, setQuizData] = useState(null);
  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [savedQuizCount, setSavedQuizCount] = useState(0);

  const fileInputRef = useRef(null);
  const blobUrlsRef = useRef([]);

  useEffect(() => {
    saveDocs(docs);
  }, [docs]);

  useEffect(() => {
    return () => {
      blobUrlsRef.current.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      });
    };
  }, []);

  const activeDoc = useMemo(
    () => docs.find((d) => d.id === activeDocId) || null,
    [docs, activeDocId]
  );

  const paragraphs = useMemo(() => {
    if (!activeDoc || activeDoc.kind !== 'text') return [];
    return activeDoc.content
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
  }, [activeDoc]);

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (file.type === 'application/pdf' || ext === 'pdf') {
      const objectUrl = URL.createObjectURL(file);
      blobUrlsRef.current.push(objectUrl);
      const newDoc = {
        id: `doc_${Date.now()}`,
        title: file.name.replace(/\.pdf$/i, ''),
        kind: 'pdf',
        pdfUrl: objectUrl,
        content: '',
        notes: '',
        highlights: [],
        updatedAt: Date.now(),
      };
      setDocs((prev) => [newDoc, ...prev]);
      setActiveDocId(newDoc.id);
      setPasteMode(false);
      setQuizData(null);
      return;
    }

    // Text / Markdown file
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (!text.trim()) return;
      const newDoc = {
        id: `doc_${Date.now()}`,
        title: file.name.replace(/\.(txt|md|markdown)$/i, ''),
        kind: 'text',
        content: text.slice(0, 25000),
        notes: '',
        highlights: [],
        updatedAt: Date.now(),
      };
      setDocs((prev) => [newDoc, ...prev]);
      setActiveDocId(newDoc.id);
      setPasteMode(false);
      setQuizData(null);
    };
    reader.readAsText(file);
  };

  const handleSavePasted = (e) => {
    e.preventDefault();
    if (!draftContent.trim()) return;
    const newDoc = {
      id: `doc_${Date.now()}`,
      title: draftTitle.trim() || 'Lecture Notes',
      kind: 'text',
      content: draftContent.trim().slice(0, 25000),
      notes: '',
      highlights: [],
      updatedAt: Date.now(),
    };
    setDocs((prev) => [newDoc, ...prev]);
    setActiveDocId(newDoc.id);
    setDraftTitle('');
    setDraftContent('');
    setPasteMode(false);
    setQuizData(null);
  };

  const toggleParagraphHighlight = (index) => {
    if (!activeDoc) return;
    setDocs((prev) =>
      prev.map((d) => {
        if (d.id !== activeDoc.id) return d;
        const set = new Set(d.highlights || []);
        if (set.has(index)) set.delete(index);
        else set.add(index);
        return { ...d, highlights: Array.from(set).sort((a, b) => a - b), updatedAt: Date.now() };
      })
    );
  };

  const updateDocNotes = (notes) => {
    if (!activeDoc) return;
    setDocs((prev) =>
      prev.map((d) => (d.id === activeDoc.id ? { ...d, notes, updatedAt: Date.now() } : d))
    );
  };

  const deleteDoc = (id) => {
    setDocs((prev) => {
      const remaining = prev.filter((d) => d.id !== id);
      if (activeDocId === id) {
        setActiveDocId(remaining[0]?.id || null);
      }
      return remaining;
    });
    setQuizData(null);
  };

  const handleQuizMe = async () => {
    if (!activeDoc || quizLoading) return;
    const highlightedText =
      activeDoc.kind === 'text' && activeDoc.highlights?.length
        ? activeDoc.highlights.map((idx) => paragraphs[idx]).filter(Boolean).join('\n\n')
        : '';

    const sourceContent = [
      highlightedText ? `Highlighted excerpts:\n${highlightedText}` : '',
      activeDoc.notes?.trim() ? `Reader notes:\n${activeDoc.notes.trim()}` : '',
      activeDoc.kind === 'text' ? activeDoc.content : '',
    ]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 12000);

    if (sourceContent.trim().length < 20) {
      setQuizError('Add study text or jot down a few notes from this PDF before generating a quiz.');
      return;
    }

    setQuizLoading(true);
    setQuizError('');
    setQuizData(null);
    setSelectedAnswers({});
    setSavedQuizCount(0);

    try {
      const res = await fetch('/api/gemini/study-quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeDoc.title,
          content: sourceContent,
          count: 4,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Quiz request failed (${res.status})`);
      }
      setQuizData(data);
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : 'Unable to generate quiz right now.');
    } finally {
      setQuizLoading(false);
    }
  };

  const handleSaveQuizToDeck = () => {
    if (!quizData?.questions?.length || !activeDoc) return;
    const added = addFlashcardsDirect(
      quizData.questions.map((q) => ({
        question: q.question,
        answer: q.answer,
        subject: activeDoc.title.slice(0, 50) || 'Study Reader',
        source: 'reader-quiz',
      }))
    );
    setSavedQuizCount(added > 0 ? added : quizData.questions.length);
  };

  return (
    <aside
      className="fs-study-reader-panel"
      role="complementary"
      aria-label="Study Reader workspace"
    >
      <header className="fs-study-drawer-header">
        <div>
          <h2 className="fs-study-drawer-title">Study Reader</h2>
          <p className="fs-study-drawer-meta">
            Read PDFs or notes alongside your timer · Click paragraphs to highlight
          </p>
        </div>
        <div className="fs-reader-header-actions">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt,.md,.markdown,application/pdf,text/plain,text/markdown"
            onChange={handleFileUpload}
            style={{ display: 'none' }}
          />
          <button
            type="button"
            className="fs-subtle-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            Upload PDF / Notes
          </button>
          <button
            type="button"
            className="fs-subtle-btn"
            onClick={() => setPasteMode((v) => !v)}
          >
            {pasteMode ? 'Cancel' : 'Paste Text'}
          </button>
          <button type="button" className="fs-icon-close-btn" onClick={onClose} aria-label="Close Study Reader">
            <IconX size={16} />
          </button>
        </div>
      </header>

      {docs.length > 0 && !pasteMode && (
        <div className="fs-reader-doc-bar" role="tablist" aria-label="Open documents">
          {docs.map((doc) => (
            <div
              key={doc.id}
              className={`fs-reader-doc-tab ${doc.id === activeDocId ? 'is-active' : ''}`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={doc.id === activeDocId}
                className="fs-reader-doc-tab-btn"
                onClick={() => {
                  setActiveDocId(doc.id);
                  setQuizData(null);
                  setQuizError('');
                }}
              >
                {doc.title}
              </button>
              <button
                type="button"
                className="fs-reader-doc-del"
                onClick={() => deleteDoc(doc.id)}
                aria-label={`Remove ${doc.title}`}
              >
                <IconTrash size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="fs-reader-body">
        {pasteMode ? (
          <form className="fs-reader-paste-form" onSubmit={handleSavePasted}>
            <label className="fs-field">
              <span>Document Title</span>
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="e.g. Chapter 4 — Neuroplasticity"
                maxLength={80}
              />
            </label>
            <label className="fs-field">
              <span>Lecture Notes or Excerpt</span>
              <textarea
                rows={12}
                value={draftContent}
                onChange={(e) => setDraftContent(e.target.value)}
                placeholder="Paste your slides, textbook excerpt, or markdown notes here..."
                required
              />
            </label>
            <button type="submit" className="fs-primary-btn" disabled={!draftContent.trim()}>
              Open in Reader
            </button>
          </form>
        ) : !activeDoc ? (
          <div className="fs-empty-box">
            <h3>Bring your study material beside your timer</h3>
            <p>
              Upload a PDF, Markdown, or text file — or paste lecture notes to highlight key passages and generate instant recall quizzes.
            </p>
            <div className="fs-reader-empty-actions">
              <button
                type="button"
                className="fs-primary-btn"
                onClick={() => fileInputRef.current?.click()}
              >
                Upload PDF / .txt / .md
              </button>
              <button type="button" className="fs-subtle-btn" onClick={() => setPasteMode(true)}>
                Paste Study Notes
              </button>
            </div>
          </div>
        ) : (
          <div className="fs-reader-workspace">
            <div className="fs-reader-toolbar">
              <span className="fs-reader-doc-info">
                {activeDoc.kind === 'pdf'
                  ? 'PDF Document'
                  : `${paragraphs.length} sections · ${(activeDoc.highlights || []).length} highlighted`}
              </span>
              <button
                type="button"
                className="fs-primary-btn fs-quiz-trigger-btn"
                onClick={handleQuizMe}
                disabled={quizLoading}
              >
                <IconSparkles size={14} />
                <span>{quizLoading ? 'Building Quiz...' : 'Quiz Me on This'}</span>
              </button>
            </div>

            {quizError && <div className="fs-inline-alert">{quizError}</div>}

            {quizData && (
              <section className="fs-reader-quiz-box" aria-label="Generated study quiz">
                <div className="fs-reader-quiz-head">
                  <div>
                    <strong>Active Recall Check</strong>
                    {quizData.summary && <p className="fs-reader-quiz-summary">{quizData.summary}</p>}
                  </div>
                  <div className="fs-reader-quiz-head-actions">
                    <button
                      type="button"
                      className="fs-subtle-btn"
                      onClick={handleSaveQuizToDeck}
                    >
                      {savedQuizCount > 0 ? (
                        <>
                          <IconCheck size={13} /> Saved to SM-2
                        </>
                      ) : (
                        'Save All to SM-2'
                      )}
                    </button>
                    <button
                      type="button"
                      className="fs-icon-subtle-btn"
                      onClick={() => setQuizData(null)}
                      aria-label="Dismiss quiz"
                    >
                      <IconX size={14} />
                    </button>
                  </div>
                </div>

                <div className="fs-reader-quiz-list">
                  {(quizData.questions || []).map((q, qIdx) => {
                    const chosen = selectedAnswers[qIdx];
                    const hasAnswered = chosen !== undefined;
                    return (
                      <div key={qIdx} className="fs-quiz-question">
                        <div className="fs-quiz-q-title">
                          {qIdx + 1}. {q.question}
                        </div>
                        <div className="fs-quiz-options">
                          {(q.options || []).map((opt, optIdx) => {
                            const isCorrect = optIdx === q.correctIndex;
                            const isSelected = chosen === optIdx;
                            let stateClass = '';
                            if (hasAnswered) {
                              if (isCorrect) stateClass = 'is-correct';
                              else if (isSelected) stateClass = 'is-wrong';
                            }
                            return (
                              <button
                                key={optIdx}
                                type="button"
                                className={`fs-quiz-option ${stateClass}`}
                                onClick={() =>
                                  setSelectedAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))
                                }
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                        {hasAnswered && (
                          <p className="fs-quiz-explanation">{q.answer}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {activeDoc.kind === 'pdf' ? (
              <div className="fs-pdf-split">
                <iframe
                  title={activeDoc.title}
                  src={activeDoc.pdfUrl}
                  className="fs-pdf-frame"
                />
                <div className="fs-reader-notes-box">
                  <label htmlFor="fs-pdf-notes" className="fs-filter-label">
                    Key Takeaways (used for Quiz Me on This)
                  </label>
                  <textarea
                    id="fs-pdf-notes"
                    rows={4}
                    value={activeDoc.notes || ''}
                    onChange={(e) => updateDocNotes(e.target.value)}
                    placeholder="Jot key definitions, formulas, or slide takeaways while reading..."
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="fs-reader-content">
                  {paragraphs.map((para, idx) => {
                    const isHighlighted = (activeDoc.highlights || []).includes(idx);
                    return (
                      <p
                        key={idx}
                        className={`fs-reader-para ${isHighlighted ? 'is-highlighted' : ''}`}
                        onClick={() => toggleParagraphHighlight(idx)}
                        title="Click to toggle highlight"
                      >
                        {para}
                      </p>
                    );
                  })}
                </div>
                <div className="fs-reader-notes-box">
                  <label htmlFor="fs-text-notes" className="fs-filter-label">
                    Margin Notes
                  </label>
                  <textarea
                    id="fs-text-notes"
                    rows={3}
                    value={activeDoc.notes || ''}
                    onChange={(e) => updateDocNotes(e.target.value)}
                    placeholder="Summarize in your own words..."
                  />
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};

export default StudyReaderDrawer;
