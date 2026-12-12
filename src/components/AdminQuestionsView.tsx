import React, { useEffect, useState, useCallback } from 'react';
import {
  Plus,
  Upload,
  Trash2,
  Pencil,
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  X,
} from 'lucide-react';
import type { Exam, OptionKey, QuestionAdmin, QuestionDraft } from '../types/database';
import { supabase } from '../lib/supabase';
import { parseCsvQuestions, parsePastedTextQuestions } from '../utils/questionParser';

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
  const [draft, setDraft] = useState<QuestionDraft>(emptyDraft);
  const [saving, setSaving] = useState(false);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkMode, setBulkMode] = useState<'text' | 'csv'>('text');
  const [bulkRaw, setBulkRaw] = useState('');
  const [parsedPreview, setParsedPreview] = useState<QuestionDraft[]>([]);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);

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
    setDraft(emptyDraft);
    setManualOpen(true);
  };

  const openEditManual = (q: QuestionAdmin) => {
    setEditingQuestion(q);
    setDraft({
      question_text: q.question_text,
      option_a: q.option_a,
      option_b: q.option_b,
      option_c: q.option_c,
      option_d: q.option_d,
      correct_option: q.correct_option,
      explanation: q.explanation,
    });
    setManualOpen(true);
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !activeExamId) return;
    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      if (editingQuestion) {
        const { error: qUpdErr } = await supabase
          .from('questions')
          .update({
            question_text: draft.question_text.trim(),
            option_a: draft.option_a.trim(),
            option_b: draft.option_b.trim(),
            option_c: draft.option_c.trim(),
            option_d: draft.option_d.trim(),
          })
          .eq('id', editingQuestion.id);
        if (qUpdErr) throw qUpdErr;

        const { error: kUpdErr } = await supabase
          .from('question_keys')
          .upsert({
            question_id: editingQuestion.id,
            exam_id: activeExamId,
            correct_option: draft.correct_option,
            explanation: draft.explanation.trim(),
          });
        if (kUpdErr) throw kUpdErr;
        setNotice('Question updated.');
      } else {
        const { error: rpcErr } = await supabase.rpc('admin_bulk_insert_questions', {
          p_exam_id: activeExamId,
          p_items: [
            {
              question_text: draft.question_text.trim(),
              option_a: draft.option_a.trim(),
              option_b: draft.option_b.trim(),
              option_c: draft.option_c.trim(),
              option_d: draft.option_d.trim(),
              correct_option: draft.correct_option,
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
      setError(err instanceof Error ? err.message : 'Failed to save question.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    if (!supabase) return;
    setError(null);
    try {
      const { error: delErr } = await supabase.from('questions').delete().eq('id', questionId);
      if (delErr) throw delErr;
      await loadQuestions();
      await onQuestionsChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete question.');
    }
  };

  const handleParseBulk = (rawValue: string, modeValue: 'text' | 'csv') => {
    setBulkRaw(rawValue);
    if (!rawValue.trim()) {
      setParsedPreview([]);
      setParseErrors([]);
      return;
    }
    const res =
      modeValue === 'csv' ? parseCsvQuestions(rawValue) : parsePastedTextQuestions(rawValue);
    setParsedPreview(res.questions);
    setParseErrors(res.errors);
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setBulkMode('csv');
      handleParseBulk(content, 'csv');
    };
    reader.readAsText(file);
  };

  const handleCommitBulk = async () => {
    if (!supabase || !activeExamId || parsedPreview.length === 0) return;
    setImporting(true);
    setError(null);
    setNotice(null);

    try {
      const { data: insertedCount, error: rpcErr } = await supabase.rpc(
        'admin_bulk_insert_questions',
        {
          p_exam_id: activeExamId,
          p_items: parsedPreview,
        }
      );
      if (rpcErr) throw rpcErr;

      setBulkOpen(false);
      setBulkRaw('');
      setParsedPreview([]);
      setParseErrors([]);
      setNotice(`Imported ${insertedCount} questions into ${activeExam?.course_code ?? 'exam'}.`);
      await loadQuestions();
      await onQuestionsChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Bulk import failed.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-brand-navy/15 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-brand-navy tracking-tight">Question Bank</h1>
          <p className="mt-1 text-sm text-brand-navy/70">
            Answer keys and explanations are stored in a protected table inaccessible to students.
          </p>
        </div>

        {exams.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Select exam"
              value={activeExamId}
              onChange={(e) => onSelectExam(e.target.value)}
              className="px-3 py-2 text-sm border border-brand-navy/30 rounded-lg bg-white text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy max-w-xs"
            >
              {exams.map((exam) => (
                <option key={exam.id} value={exam.id}>
                  {exam.course_code} — {exam.title}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setBulkRaw('');
                setParsedPreview([]);
                setParseErrors([]);
                setBulkOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>Bulk Import</span>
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
        <div role="alert" className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-red-800 text-sm flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-700" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div role="status" className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-700" />
          <span>{notice}</span>
        </div>
      )}

      {exams.length === 0 ? (
        <div className="bg-brand-surface border border-brand-navy/15 rounded-xl p-10 text-center text-sm text-brand-navy/75">
          Create an exam first in the Exams tab before adding questions.
        </div>
      ) : loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 bg-brand-surface border border-brand-navy/10 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : questions.length === 0 ? (
        <div className="bg-brand-surface border border-brand-navy/15 rounded-xl p-10 text-center">
          <h2 className="text-base font-semibold text-brand-navy">No questions in this exam yet</h2>
          <p className="mt-1 text-sm text-brand-navy/70">
            Add questions manually one by one or bulk import via CSV or pasted text.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {questions.map((q, index) => {
            const opts: Array<{ key: OptionKey; text: string }> = [
              { key: 'A', text: q.option_a },
              { key: 'B', text: q.option_b },
              { key: 'C', text: q.option_c },
              { key: 'D', text: q.option_d },
            ];
            return (
              <div key={q.id} className="bg-brand-surface border border-brand-navy/15 rounded-xl p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-3 flex-1 min-w-0">
                    <div className="text-xs font-mono text-brand-navy/60">Question {index + 1}</div>
                    <p className="text-sm sm:text-base font-medium text-brand-navy">{q.question_text}</p>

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
                            <span className="font-mono font-semibold shrink-0">{opt.key}.</span>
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

                  <div className="flex items-center gap-1 shrink-0">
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
                      onClick={() => handleDeleteQuestion(q.id)}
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

      {/* Manual Question Modal */}
      {manualOpen && (
        <div className="fixed inset-0 z-50 bg-brand-navy/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-brand-navy/20 rounded-xl w-full max-w-xl p-6 my-8 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-brand-navy/15">
              <h2 className="text-lg font-bold text-brand-navy">
                {editingQuestion ? 'Edit Question' : 'Add Multiple-Choice Question'}
              </h2>
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="p-1.5 text-brand-navy/60 hover:text-brand-navy rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveManual} className="mt-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-brand-navy mb-1">Question</label>
                <textarea
                  rows={3}
                  required
                  value={draft.question_text}
                  onChange={(e) => setDraft({ ...draft, question_text: e.target.value })}
                  placeholder="Enter the question stem..."
                  className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(['A', 'B', 'C', 'D'] as OptionKey[]).map((key) => {
                  const field = `option_${key.toLowerCase()}` as
                    | 'option_a'
                    | 'option_b'
                    | 'option_c'
                    | 'option_d';
                  return (
                    <div key={key}>
                      <label className="block text-xs font-semibold text-brand-navy mb-1">
                        Option {key}
                      </label>
                      <input
                        type="text"
                        required
                        value={draft[field]}
                        onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                      />
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-brand-navy mb-1">
                    Correct Answer
                  </label>
                  <select
                    value={draft.correct_option}
                    onChange={(e) =>
                      setDraft({ ...draft, correct_option: e.target.value as OptionKey })
                    }
                    className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg bg-white text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                  >
                    <option value="A">Option A</option>
                    <option value="B">Option B</option>
                    <option value="C">Option C</option>
                    <option value="D">Option D</option>
                  </select>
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
                  {saving ? 'Saving...' : 'Save Question'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Import Modal */}
      {bulkOpen && (
        <div className="fixed inset-0 z-50 bg-brand-navy/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-brand-navy/20 rounded-xl w-full max-w-3xl p-6 my-8 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-brand-navy/15">
              <h2 className="text-lg font-bold text-brand-navy">Bulk Upload Questions</h2>
              <button
                type="button"
                onClick={() => setBulkOpen(false)}
                className="p-1.5 text-brand-navy/60 hover:text-brand-navy rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex p-1 bg-brand-surface border border-brand-navy/15 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setBulkMode('text');
                      handleParseBulk(bulkRaw, 'text');
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      bulkMode === 'text' ? 'bg-brand-navy text-white' : 'text-brand-navy'
                    }`}
                  >
                    Pasted Text Format
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBulkMode('csv');
                      handleParseBulk(bulkRaw, 'csv');
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      bulkMode === 'csv' ? 'bg-brand-navy text-white' : 'text-brand-navy'
                    }`}
                  >
                    CSV Format
                  </button>
                </div>

                <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg cursor-pointer transition-colors">
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Upload .CSV File</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleCsvFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="p-3 rounded-lg bg-brand-surface border border-brand-navy/15 text-xs text-brand-navy/80 font-mono whitespace-pre-wrap">
                {bulkMode === 'text'
                  ? `1. Which data structure uses LIFO?\nA) Queue\nB) Stack\nC) Graph\nD) Tree\nAnswer: B\nExplanation: Stack follows Last-In, First-Out.`
                  : `question,option_a,option_b,option_c,option_d,correct_option,explanation\n"Which data structure uses LIFO?",Queue,Stack,Graph,Tree,B,"Stack follows Last-In, First-Out."`}
              </div>

              <textarea
                rows={8}
                value={bulkRaw}
                onChange={(e) => handleParseBulk(e.target.value, bulkMode)}
                placeholder={
                  bulkMode === 'text'
                    ? 'Paste formatted questions separated by blank lines...'
                    : 'Paste CSV rows or upload a .csv file above...'
                }
                className="w-full px-3 py-2.5 text-xs font-mono border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
              />

              {parseErrors.length > 0 && (
                <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 space-y-1 max-h-32 overflow-y-auto">
                  {parseErrors.map((err, i) => (
                    <div key={i}>{err}</div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-brand-navy/15">
                <span className="text-sm text-brand-navy tabular-nums">
                  Ready to import:{' '}
                  <strong className="font-semibold">{parsedPreview.length}</strong> questions
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setBulkOpen(false)}
                    className="px-4 py-2 text-sm font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={importing || parsedPreview.length === 0}
                    onClick={handleCommitBulk}
                    className="px-4 py-2 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-50 rounded-lg transition-colors"
                  >
                    {importing ? 'Importing...' : `Import ${parsedPreview.length} Questions`}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
