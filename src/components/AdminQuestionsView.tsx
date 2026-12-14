import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  Plus,
  Upload,
  Trash2,
  Pencil,
  AlertCircle,
  CheckCircle2,
  Download,
  ChevronDown,
  ChevronUp,
  X,
} from 'lucide-react';
import type {
  Exam,
  OptionKey,
  QuestionAdmin,
  QuestionDraft,
  QuestionType,
} from '../types/database';
import { supabase } from '../lib/supabase';
import { downloadSampleQuestionsCsv, isTrueFalseValues } from '../utils/questionParser';
import {
  createEmptyComposerState,
  QuestionComposerSection,
  type QuestionComposerState,
} from './QuestionComposerSection';

interface AdminQuestionsViewProps {
  exams: Exam[];
  selectedExamId: string | null;
  onSelectExam: (examId: string) => void;
  onQuestionsChanged: () => Promise<void>;
}

const emptyDraft: QuestionDraft = {
  question_text: '',
  option_a: '',
  option_b: '',
  option_c: '',
  option_d: '',
  correct_option: 'A',
  explanation: '',
};

export const AdminQuestionsView: React.FC<AdminQuestionsViewProps> = ({
  exams,
  selectedExamId,
  onSelectExam,
  onQuestionsChanged,
}) => {
  const activeExamId = selectedExamId ?? exams[0]?.id ?? '';
  const activeExam = exams.find((e) => e.id === activeExamId) ?? null;

  const [questions, setQuestions] = useState<QuestionAdmin[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [manualOpen, setManualOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<QuestionAdmin | null>(null);
  const [manualType, setManualType] = useState<QuestionType>('multiple_choice');
  const [draft, setDraft] = useState<QuestionDraft>(emptyDraft);
  const [manualError, setManualError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [composerExpanded, setComposerExpanded] = useState(true);
  const [composerState, setComposerState] = useState<QuestionComposerState>(
    createEmptyComposerState
  );
  const [savingComposed, setSavingComposed] = useState(false);
  const composerRef = useRef<HTMLDivElement | null>(null);

  const [confirmDeleteQuestion, setConfirmDeleteQuestion] = useState<QuestionAdmin | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadQuestions = useCallback(async () => {
    if (!supabase || !activeExamId) {
      setQuestions([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data: qData, error: qErr } = await supabase
        .from('questions')
        .select('id, exam_id, question_text, option_a, option_b, option_c, option_d, order_index')
        .eq('exam_id', activeExamId)
        .order('order_index', { ascending: true });
      if (qErr) throw qErr;

      const { data: kData, error: kErr } = await supabase
        .from('question_keys')
        .select('question_id, correct_option, explanation')
        .eq('exam_id', activeExamId);
      if (kErr) throw kErr;

      const keyMap = new Map<string, { correct_option: OptionKey; explanation: string }>();
      (kData ?? []).forEach((k) => {
        keyMap.set(k.question_id, {
          correct_option: k.correct_option as OptionKey,
          explanation: k.explanation ?? '',
        });
      });

      const merged: QuestionAdmin[] = (qData ?? []).map((q) => {
        const keyInfo = keyMap.get(q.id);
        return {
          ...q,
          correct_option: keyInfo?.correct_option ?? 'A',
          explanation: keyInfo?.explanation ?? '',
        };
      });
      setQuestions(merged);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load questions.');
    } finally {
      setLoading(false);
    }
  }, [activeExamId]);

  useEffect(() => {
    loadQuestions();
  }, [loadQuestions]);

  const openAddManual = () => {
    setEditingQuestion(null);
    setManualType('multiple_choice');
    setDraft(emptyDraft);
    setManualError(null);
    setError(null);
    setManualOpen(true);
  };

  const openEditManual = (q: QuestionAdmin) => {
    const isTF = isTrueFalseValues(q.option_a, q.option_b, q.option_c, q.option_d);
    setEditingQuestion(q);
    setManualType(isTF ? 'true_false' : 'multiple_choice');
    setDraft({
      question_text: q.question_text,
      option_a: isTF ? '' : q.option_a,
      option_b: isTF ? '' : q.option_b,
      option_c: isTF ? '' : q.option_c,
      option_d: isTF ? '' : q.option_d,
      correct_option: isTF && q.correct_option !== 'B' ? 'A' : q.correct_option,
      explanation: q.explanation,
    });
    setManualError(null);
    setError(null);
    setManualOpen(true);
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !activeExamId) return;

    const qText = draft.question_text.trim();
    if (!qText) {
      setManualError('Question text is required.');
      return;
    }

    let payloadOptionA = '';
    let payloadOptionB = '';
    let payloadOptionC = '';
    let payloadOptionD = '';
    let payloadCorrect: OptionKey = draft.correct_option;

    if (manualType === 'true_false') {
      payloadOptionA = 'True';
      payloadOptionB = 'False';
      payloadOptionC = '';
      payloadOptionD = '';
      payloadCorrect = draft.correct_option === 'B' ? 'B' : 'A';
    } else {
      payloadOptionA = draft.option_a.trim();
      payloadOptionB = draft.option_b.trim();
      payloadOptionC = draft.option_c.trim();
      payloadOptionD = draft.option_d.trim();

      if (!payloadOptionA || !payloadOptionB) {
        setManualError('Multiple choice questions require at least Options A and B.');
        return;
      }
      if (!payloadOptionC && payloadOptionD) {
        setManualError('Option C cannot be empty when Option D is provided.');
        return;
      }

      const validKeys: OptionKey[] = ['A', 'B'];
      if (payloadOptionC) validKeys.push('C');
      if (payloadOptionD) validKeys.push('D');

      if (!validKeys.includes(payloadCorrect)) {
        setManualError(`Answer ${payloadCorrect} is not one of the filled options.`);
        return;
      }
    }

    setSaving(true);
    setManualError(null);
    setError(null);
    setNotice(null);

    try {
      if (editingQuestion) {
        const { error: qUpdErr } = await supabase
          .from('questions')
          .update({
            question_text: qText,
            option_a: payloadOptionA,
            option_b: payloadOptionB,
            option_c: payloadOptionC,
            option_d: payloadOptionD,
          })
          .eq('id', editingQuestion.id);
        if (qUpdErr) throw qUpdErr;

        const { error: kUpdErr } = await supabase
          .from('question_keys')
          .upsert({
            question_id: editingQuestion.id,
            exam_id: activeExamId,
            correct_option: payloadCorrect,
            explanation: draft.explanation.trim(),
          });
        if (kUpdErr) throw kUpdErr;
        setNotice('Question updated.');
      } else {
        const { error: rpcErr } = await supabase.rpc('admin_bulk_insert_questions', {
          p_exam_id: activeExamId,
          p_items: [
            {
              question_text: qText,
              option_a: payloadOptionA,
              option_b: payloadOptionB,
              option_c: payloadOptionC,
              option_d: payloadOptionD,
              correct_option: payloadCorrect,
              explanation: draft.explanation.trim(),
            },
          ],
        });
        if (rpcErr) throw rpcErr;
        setNotice('Question added.');
      }

      setManualOpen(false);
      await loadQuestions();
      await onQuestionsChanged();
    } catch (err: unknown) {
      setManualError(err instanceof Error ? err.message : 'Failed to save question.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveComposedQuestions = async (items: QuestionDraft[]) => {
    if (!supabase || !activeExamId || items.length === 0) return;
    setSavingComposed(true);
    setError(null);
    setNotice(null);

    try {
      const { data: insertedCount, error: rpcErr } = await supabase.rpc(
        'admin_bulk_insert_questions',
        {
          p_exam_id: activeExamId,
          p_items: items,
        }
      );
      if (rpcErr) throw rpcErr;

      const count = insertedCount ?? items.length;
      setComposerState(createEmptyComposerState());
      setNotice(
        `Saved ${count} ${count === 1 ? 'question' : 'questions'} to ${activeExam?.course_code ?? 'exam'}.`
      );
      await loadQuestions();
      await onQuestionsChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save questions.');
    } finally {
      setSavingComposed(false);
    }
  };

  const handleDeleteQuestion = async () => {
    if (!supabase || !confirmDeleteQuestion) return;
    setDeleting(true);
    setError(null);
    setNotice(null);
    try {
      const { error: delErr } = await supabase
        .from('questions')
        .delete()
        .eq('id', confirmDeleteQuestion.id);
      if (delErr) throw delErr;
      setConfirmDeleteQuestion(null);
      setNotice('Question deleted.');
      await loadQuestions();
      await onQuestionsChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete question.');
    } finally {
      setDeleting(false);
    }
  };

  const handleFocusBulkUpload = () => {
    setComposerExpanded(true);
    setTimeout(() => {
      composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-brand-navy/15 pb-5">
        <div>
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="text-2xl font-bold text-brand-navy tracking-tight">Questions</h1>
            {activeExam && (
              <span className="text-sm font-mono font-semibold text-brand-navy/70 tabular-nums">
                {activeExam.course_code} · {questions.length}{' '}
                {questions.length === 1 ? 'question' : 'questions'}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-brand-navy/70">
            Paste question blocks, upload CSV, or add and edit individual questions. Answer keys are stored securely in question_keys.
          </p>
        </div>

        {exams.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Select exam"
              value={activeExamId}
              onChange={(e) => {
                setNotice(null);
                setError(null);
                onSelectExam(e.target.value);
              }}
              className="px-3 py-2 text-sm border border-brand-navy/30 rounded-lg bg-white text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy max-w-xs"
            >
              {exams.map((exam) => (
                <option key={exam.id} value={exam.id}>
                  {exam.course_code} — {exam.title} ({exam.question_count ?? 0})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={downloadSampleQuestionsCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>Sample CSV</span>
            </button>

            <button
              type="button"
              onClick={handleFocusBulkUpload}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>Bulk Upload</span>
            </button>

            <button
              type="button"
              onClick={openAddManual}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Question</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-red-800 text-sm flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-700" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="text-red-700 hover:text-red-900 p-0.5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-700" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="text-emerald-700 hover:text-emerald-900 p-0.5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {exams.length === 0 ? (
        <div className="bg-brand-surface border border-brand-navy/15 rounded-xl p-10 text-center text-sm text-brand-navy/75">
          Create an exam first in the Exams tab before adding questions.
        </div>
      ) : (
        <>
          {/* Inline Paste / CSV Upload / Manual Add Section */}
          <div
            ref={composerRef}
            className="bg-white border border-brand-navy/20 rounded-xl p-4 sm:p-5"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-brand-navy">
                  Paste, Upload CSV, or Add Questions
                </h2>
                <p className="text-xs text-brand-navy/70">
                  Add questions to {activeExam?.course_code ?? 'this exam'} and preview before saving.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposerExpanded((prev) => !prev)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-brand-navy bg-brand-surface border border-brand-navy/20 hover:bg-brand-navy-hover hover:text-white rounded-lg transition-colors whitespace-nowrap"
              >
                <span>{composerExpanded ? 'Hide' : 'Show'}</span>
                {composerExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {composerExpanded && (
              <div className="mt-4">
                <QuestionComposerSection
                  state={composerState}
                  onChange={setComposerState}
                  onSaveQuestions={handleSaveComposedQuestions}
                  saving={savingComposed}
                  heading="Add Questions to Exam"
                  subtitle="Paste formatted question blocks, upload a CSV file, or add questions manually, then save."
                />
              </div>
            )}
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-32 bg-brand-surface border border-brand-navy/10 rounded-xl animate-pulse"
                />
              ))}
            </div>
          ) : questions.length === 0 ? (
            <div className="bg-brand-surface border border-brand-navy/15 rounded-xl p-10 text-center">
              <h2 className="text-base font-semibold text-brand-navy">
                No saved questions in this exam yet
              </h2>
              <p className="mt-1 text-sm text-brand-navy/70">
                Use the section above to paste questions, upload a CSV file, or click Add Question.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {questions.map((q, index) => {
                const isTF = isTrueFalseValues(q.option_a, q.option_b, q.option_c, q.option_d);
                const rawOpts: Array<{ key: OptionKey; text: string }> = [
                  { key: 'A', text: q.option_a },
                  { key: 'B', text: q.option_b },
                  { key: 'C', text: q.option_c },
                  { key: 'D', text: q.option_d },
                ];
                const opts = rawOpts.filter((opt) => opt.text.trim().length > 0);
                const correctDisplay = isTF
                  ? q.correct_option === 'B'
                    ? 'False'
                    : 'True'
                  : q.correct_option;
                return (
                  <div
                    key={q.id}
                    className="bg-brand-surface border border-brand-navy/15 rounded-xl p-5"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-3 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-brand-navy/65 tabular-nums">
                          <span>Question {index + 1}</span>
                          <span>·</span>
                          <span className="px-2 py-0.5 rounded border border-brand-navy/20 bg-white font-sans font-semibold text-brand-navy">
                            {isTF ? 'True/False' : 'Multiple choice'}
                          </span>
                          <span>·</span>
                          <span>Correct: {correctDisplay}</span>
                        </div>
                        <p className="text-sm sm:text-base font-medium text-brand-navy">
                          {q.question_text}
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {opts.map((opt) => {
                            const isCorrect = opt.key === q.correct_option;
                            return (
                              <div
                                key={opt.key}
                                className={`px-3 py-2 rounded-lg border text-sm flex items-start gap-2 ${
                                  isCorrect
                                    ? 'border-brand-navy bg-brand-navy text-white font-medium'
                                    : 'border-brand-navy/15 bg-white text-brand-navy'
                                }`}
                              >
                                {!isTF && (
                                  <span className="font-mono font-semibold shrink-0">{opt.key}.</span>
                                )}
                                <span className="flex-1">{opt.text}</span>
                                {isCorrect && (
                                  <CheckCircle2 className="w-4 h-4 text-white shrink-0 mt-0.5" />
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {q.explanation && (
                          <p className="text-xs text-brand-navy/75 pt-1">
                            <span className="font-semibold text-brand-navy">Explanation:</span>{' '}
                            {q.explanation}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditManual(q)}
                          aria-label={`Edit question ${index + 1}`}
                          className="p-2 text-brand-navy bg-white border border-brand-navy/20 hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteQuestion(q)}
                          aria-label={`Delete question ${index + 1}`}
                          className="p-2 text-brand-navy bg-white border border-brand-navy/20 hover:bg-red-700 hover:text-white hover:border-red-700 rounded-lg transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Add / Edit Question Modal */}
      {manualOpen && (
        <div className="fixed inset-0 z-50 bg-brand-navy/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-brand-navy/20 rounded-xl w-full max-w-xl p-6 my-8 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-brand-navy/15">
              <h2 className="text-lg font-bold text-brand-navy">
                {editingQuestion ? 'Edit Question' : 'Add Question'}
              </h2>
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                aria-label="Close question form"
                className="p-1.5 text-brand-navy/60 hover:text-brand-navy rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveManual} className="mt-5 space-y-4">
              {manualError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-800 text-xs sm:text-sm flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-700" />
                  <span>{manualError}</span>
                </div>
              )}

              <div>
                <span className="block text-sm font-medium text-brand-navy mb-1.5">
                  Question Type
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setManualType('multiple_choice');
                      setManualError(null);
                    }}
                    className={`py-2 px-3 rounded-lg border text-xs sm:text-sm font-semibold transition-colors ${
                      manualType === 'multiple_choice'
                        ? 'border-brand-navy bg-brand-navy text-white'
                        : 'border-brand-navy/25 bg-white text-brand-navy hover:border-brand-navy'
                    }`}
                  >
                    Multiple choice (2–4 options)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setManualType('true_false');
                      setManualError(null);
                      setDraft((prev) => ({
                        ...prev,
                        correct_option: prev.correct_option === 'B' ? 'B' : 'A',
                      }));
                    }}
                    className={`py-2 px-3 rounded-lg border text-xs sm:text-sm font-semibold transition-colors ${
                      manualType === 'true_false'
                        ? 'border-brand-navy bg-brand-navy text-white'
                        : 'border-brand-navy/25 bg-white text-brand-navy hover:border-brand-navy'
                    }`}
                  >
                    True / False
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-brand-navy mb-1">
                  Question Text
                </label>
                <textarea
                  rows={3}
                  required
                  value={draft.question_text}
                  onChange={(e) => setDraft({ ...draft, question_text: e.target.value })}
                  placeholder="Enter the question text..."
                  className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                />
              </div>

              {manualType === 'multiple_choice' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(['A', 'B', 'C', 'D'] as OptionKey[]).map((key) => {
                    const field = `option_${key.toLowerCase()}` as
                      | 'option_a'
                      | 'option_b'
                      | 'option_c'
                      | 'option_d';
                    const isRequired = key === 'A' || key === 'B';
                    return (
                      <div key={key}>
                        <label className="block text-xs font-semibold text-brand-navy mb-1">
                          Option {key}{' '}
                          {!isRequired && (
                            <span className="font-normal text-brand-navy/55">(optional)</span>
                          )}
                        </label>
                        <input
                          type="text"
                          required={isRequired}
                          value={draft[field]}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setDraft((prev) => {
                              const updated = { ...prev, [field]: nextVal };
                              if (!nextVal.trim() && updated.correct_option === key) {
                                updated.correct_option = 'A';
                              }
                              return updated;
                            });
                          }}
                          placeholder={`Option ${key}`}
                          className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                        />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-3 rounded-lg border border-brand-navy/15 bg-brand-surface text-xs text-brand-navy/80">
                  Options will be saved automatically as <strong>True</strong> and{' '}
                  <strong>False</strong>.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-brand-navy mb-1">
                    Correct Answer
                  </label>
                  {manualType === 'true_false' ? (
                    <select
                      aria-label="Correct Answer"
                      value={draft.correct_option === 'B' ? 'B' : 'A'}
                      onChange={(e) =>
                        setDraft({ ...draft, correct_option: e.target.value as OptionKey })
                      }
                      className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg bg-white text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                    >
                      <option value="A">True</option>
                      <option value="B">False</option>
                    </select>
                  ) : (
                    <select
                      aria-label="Correct Answer"
                      value={draft.correct_option}
                      onChange={(e) =>
                        setDraft({ ...draft, correct_option: e.target.value as OptionKey })
                      }
                      className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg bg-white text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                    >
                      <option value="A">A</option>
                      <option value="B">B</option>
                      {draft.option_c.trim() && <option value="C">C</option>}
                      {draft.option_d.trim() && <option value="D">D</option>}
                    </select>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-brand-navy mb-1">
                    Explanation (optional)
                  </label>
                  <input
                    type="text"
                    value={draft.explanation}
                    onChange={(e) => setDraft({ ...draft, explanation: e.target.value })}
                    placeholder="Shown to students after results are released"
                    className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-brand-navy/15 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setManualOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-50 rounded-lg transition-colors"
                >
                  {saving ? 'Saving...' : editingQuestion ? 'Update Question' : 'Save Question'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Question Confirmation Modal */}
      {confirmDeleteQuestion && (
        <div className="fixed inset-0 z-50 bg-brand-navy/60 flex items-center justify-center p-4">
          <div className="bg-white border border-brand-navy/20 rounded-xl w-full max-w-md p-6 shadow-xl">
            <h2 className="text-lg font-bold text-brand-navy">Delete Question</h2>
            <p className="mt-2 text-sm text-brand-navy/75">
              Are you sure you want to permanently remove this question from{' '}
              <span className="font-semibold text-brand-navy">
                {activeExam?.course_code ?? 'this exam'}
              </span>
              ?
            </p>
            <div className="mt-3 p-3 rounded-lg bg-brand-surface border border-brand-navy/15 text-xs text-brand-navy line-clamp-3">
              {confirmDeleteQuestion.question_text}
            </div>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteQuestion(null)}
                className="px-4 py-2 text-sm font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteQuestion}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded-lg transition-colors"
              >
                {deleting ? 'Deleting...' : 'Delete Question'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
