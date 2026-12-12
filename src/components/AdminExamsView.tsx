import React, { useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Globe,
  EyeOff,
  CheckCircle2,
  Clock,
  FileText,
  BarChart3,
  AlertCircle,
  X,
} from 'lucide-react';
import type { Exam } from '../types/database';
import { supabase } from '../lib/supabase';
import { formatDateTime, toLocalDateTimeInput } from '../utils/dateUtils';
import {
  createEmptyComposerState,
  QuestionComposerSection,
  resolveComposerForSave,
  type QuestionComposerState,
} from './QuestionComposerSection';

interface AdminExamsViewProps {
  exams: Exam[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onOpenQuestions: (examId: string) => void;
  onOpenSubmissions: (examId: string) => void;
}

interface ExamFormState {
  title: string;
  course_code: string;
  instructions: string;
  duration_minutes: number;
  start_time: string;
  end_time: string;
  pass_mark: number;
  shuffle_questions: boolean;
  shuffle_options: boolean;
}

function defaultFormState(): ExamFormState {
  const now = new Date();
  const start = new Date(now.getTime() + 5 * 60000);
  const end = new Date(now.getTime() + 7 * 24 * 60 * 60000);
  return {
    title: '',
    course_code: '',
    instructions: 'Read every question carefully before selecting an option. You have only one attempt.',
    duration_minutes: 45,
    start_time: toLocalDateTimeInput(start.toISOString()),
    end_time: toLocalDateTimeInput(end.toISOString()),
    pass_mark: 50,
    shuffle_questions: true,
    shuffle_options: true,
  };
}

export const AdminExamsView: React.FC<AdminExamsViewProps> = ({
  exams,
  loading,
  onRefresh,
  onOpenQuestions,
  onOpenSubmissions,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<Exam | null>(null);
  const [form, setForm] = useState<ExamFormState>(defaultFormState);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [confirmDeleteExam, setConfirmDeleteExam] = useState<Exam | null>(null);
  const [composerState, setComposerState] = useState<QuestionComposerState>(
    createEmptyComposerState
  );

  const openCreateModal = () => {
    setEditingExam(null);
    setForm(defaultFormState());
    setComposerState(createEmptyComposerState());
    setModalError(null);
    setModalOpen(true);
  };

  const openEditModal = (exam: Exam) => {
    setEditingExam(exam);
    setForm({
      title: exam.title,
      course_code: exam.course_code,
      instructions: exam.instructions,
      duration_minutes: exam.duration_minutes,
      start_time: toLocalDateTimeInput(exam.start_time),
      end_time: toLocalDateTimeInput(exam.end_time),
      pass_mark: exam.pass_mark,
      shuffle_questions: exam.shuffle_questions,
      shuffle_options: exam.shuffle_options,
    });
    setComposerState(createEmptyComposerState());
    setModalError(null);
    setModalOpen(true);
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setModalError(null);

    const startDate = new Date(form.start_time);
    const endDate = new Date(form.end_time);

    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      setModalError('Please enter valid start and end timestamps.');
      return;
    }
    if (endDate <= startDate) {
      setModalError('End time must be after start time.');
      return;
    }
    if (form.duration_minutes <= 0 || form.duration_minutes > 600) {
      setModalError('Duration must be between 1 and 600 minutes.');
      return;
    }
    if (form.pass_mark < 0 || form.pass_mark > 100) {
      setModalError('Pass mark must be between 0 and 100%.');
      return;
    }

    const resolved = resolveComposerForSave(composerState);
    if (!resolved.ok) {
      setComposerState(resolved.nextState);
      setModalError(resolved.message);
      return;
    }

    setSaving(true);
    let createdExamRecord: Exam | null = null;
    try {
      const payload = {
        title: form.title.trim(),
        course_code: form.course_code.trim().toUpperCase(),
        instructions: form.instructions.trim(),
        duration_minutes: Number(form.duration_minutes),
        start_time: startDate.toISOString(),
        end_time: endDate.toISOString(),
        pass_mark: Number(form.pass_mark),
        shuffle_questions: form.shuffle_questions,
        shuffle_options: form.shuffle_options,
      };

      let savedExamId: string;
      if (editingExam) {
        const { error: updateErr } = await supabase
          .from('exams')
          .update(payload)
          .eq('id', editingExam.id);
        if (updateErr) throw updateErr;
        savedExamId = editingExam.id;
      } else {
        const { data: insertedExam, error: insertErr } = await supabase
          .from('exams')
          .insert(payload)
          .select('*')
          .single();
        if (insertErr) throw insertErr;
        createdExamRecord = insertedExam as Exam;
        savedExamId = createdExamRecord.id;
      }

      if (resolved.items.length > 0) {
        const { error: qRpcErr } = await supabase.rpc('admin_bulk_insert_questions', {
          p_exam_id: savedExamId,
          p_items: resolved.items,
        });
        if (qRpcErr) {
          if (!editingExam && createdExamRecord) {
            setEditingExam(createdExamRecord);
            await onRefresh();
          }
          throw qRpcErr;
        }
      }

      setModalOpen(false);
      setComposerState(createEmptyComposerState());
      await onRefresh();
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Failed to save exam.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (exam: Exam) => {
    if (!supabase) return;
    if (!exam.is_published && (exam.question_count ?? 0) === 0) {
      setError('Add at least one question before publishing an exam.');
      return;
    }

    setError(null);
    setBusyId(exam.id);
    try {
      const { error: updateErr } = await supabase
        .from('exams')
        .update({ is_published: !exam.is_published })
        .eq('id', exam.id);
      if (updateErr) throw updateErr;
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update publish status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleReleaseResults = async (exam: Exam) => {
    if (!supabase) return;
    setError(null);
    setBusyId(exam.id);
    try {
      const { error: rpcErr } = await supabase.rpc('toggle_exam_results_release', {
        p_exam_id: exam.id,
        p_released: !exam.results_released,
      });
      if (rpcErr) throw rpcErr;
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update result release setting.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteExam = async () => {
    if (!supabase || !confirmDeleteExam) return;
    setError(null);
    setBusyId(confirmDeleteExam.id);
    try {
      const { error: delErr } = await supabase
        .from('exams')
        .delete()
        .eq('id', confirmDeleteExam.id);
      if (delErr) throw delErr;
      setConfirmDeleteExam(null);
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete exam.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-brand-navy/15 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-brand-navy tracking-tight">Exams</h1>
          <p className="mt-1 text-sm text-brand-navy/70">
            Create assessments, configure timing windows, publish to students, and control result visibility.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Exam</span>
        </button>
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
            className="text-red-700 hover:text-red-900 p-0.5"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 bg-brand-surface border border-brand-navy/10 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : exams.length === 0 ? (
        <div className="bg-brand-surface border border-brand-navy/15 rounded-xl p-10 text-center">
          <h2 className="text-base font-semibold text-brand-navy">No exams created yet</h2>
          <p className="mt-1.5 text-sm text-brand-navy/70 max-w-md mx-auto">
            Create your first exam to add multiple-choice questions and open it to registered students.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Create First Exam</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {exams.map((exam) => {
            const isBusy = busyId === exam.id;
            return (
              <div
                key={exam.id}
                className="bg-brand-surface border border-brand-navy/15 rounded-xl p-5 transition-colors"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-brand-navy/75">
                      <span className="font-mono font-semibold text-brand-navy">{exam.course_code}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-medium text-brand-navy">
                        {exam.is_published ? (
                          <span className="inline-flex items-center gap-1 font-semibold">
                            <Globe className="w-3.5 h-3.5" />
                            Published
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-brand-navy/65">
                            <EyeOff className="w-3.5 h-3.5" />
                            Draft
                          </span>
                        )}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        {exam.results_released ? (
                          <span className="font-semibold text-brand-navy inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Results Released
                          </span>
                        ) : (
                          <span className="text-brand-navy/65">Results Hidden</span>
                        )}
                      </span>
                    </div>

                    <h2 className="text-lg font-semibold text-brand-navy">{exam.title}</h2>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-brand-navy/75 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-brand-navy/50" />
                        {exam.duration_minutes} mins
                      </span>
                      <span>Pass mark: {exam.pass_mark}%</span>
                      <span>Questions: {exam.question_count ?? 0}</span>
                      <span>
                        Window: {formatDateTime(exam.start_time)} – {formatDateTime(exam.end_time)}
                      </span>
                    </div>
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenQuestions(exam.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Questions ({exam.question_count ?? 0})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenSubmissions(exam.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors whitespace-nowrap"
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                      <span>Submissions</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleTogglePublish(exam)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap disabled:opacity-50 ${
                        exam.is_published
                          ? 'text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover'
                          : 'text-white bg-brand-navy hover:bg-brand-navy-hover'
                      }`}
                    >
                      {exam.is_published ? 'Unpublish' : 'Publish'}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleReleaseResults(exam)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap disabled:opacity-50 ${
                        exam.results_released
                          ? 'text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover'
                          : 'text-white bg-brand-navy hover:bg-brand-navy-hover'
                      }`}
                    >
                      {exam.results_released ? 'Hide Results' : 'Release Results'}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(exam)}
                      aria-label={`Edit ${exam.title}`}
                      className="p-2 text-brand-navy bg-white border border-brand-navy/25 hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setConfirmDeleteExam(exam)}
                      aria-label={`Delete ${exam.title}`}
                      className="p-2 text-brand-navy bg-white border border-brand-navy/25 hover:bg-red-700 hover:text-white hover:border-red-700 rounded-lg transition-colors"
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

      {/* Create / Edit Exam Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-brand-navy/60 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white border border-brand-navy/20 rounded-xl w-full max-w-3xl p-5 sm:p-6 my-4 shadow-xl max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-brand-navy/15 shrink-0">
              <h2 className="text-lg font-bold text-brand-navy">
                {editingExam ? 'Edit Exam' : 'Create New Exam'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 text-brand-navy/60 hover:text-brand-navy rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveExam} className="mt-4 space-y-4 overflow-y-auto pr-1 flex-1">
              {modalError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-800 text-xs sm:text-sm flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-700" />
                  <span>{modalError}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-brand-navy mb-1">Exam Title</label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="Data Structures Mid-Semester CBT"
                    className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-brand-navy mb-1">Course Code</label>
                  <input
                    type="text"
                    required
                    value={form.course_code}
                    onChange={(e) => setForm({ ...form, course_code: e.target.value })}
                    placeholder="CSC 201"
                    className="w-full px-3 py-2 text-sm font-mono uppercase border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-brand-navy mb-1">Instructions</label>
                <textarea
                  rows={3}
                  value={form.instructions}
                  onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-brand-navy mb-1">
                    Duration (minutes)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    required
                    value={form.duration_minutes}
                    onChange={(e) =>
                      setForm({ ...form, duration_minutes: Number(e.target.value) || 1 })
                    }
                    className="w-full px-3 py-2 text-sm tabular-nums border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-brand-navy mb-1">
                    Pass Mark (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={form.pass_mark}
                    onChange={(e) => setForm({ ...form, pass_mark: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 text-sm tabular-nums border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-brand-navy mb-1">Start Time</label>
                  <input
                    type="datetime-local"
                    required
                    value={form.start_time}
                    onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                    className="w-full px-3 py-2 text-sm tabular-nums border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-brand-navy mb-1">End Time</label>
                  <input
                    type="datetime-local"
                    required
                    value={form.end_time}
                    onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                    className="w-full px-3 py-2 text-sm tabular-nums border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                  />
                </div>
              </div>

              <div className="pt-2 flex flex-col sm:flex-row gap-4">
                <label className="inline-flex items-center gap-2 text-sm text-brand-navy cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.shuffle_questions}
                    onChange={(e) => setForm({ ...form, shuffle_questions: e.target.checked })}
                    className="w-4 h-4 rounded border-brand-navy/30 accent-brand-navy"
                  />
                  <span>Shuffle questions per student</span>
                </label>

                <label className="inline-flex items-center gap-2 text-sm text-brand-navy cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.shuffle_options}
                    onChange={(e) => setForm({ ...form, shuffle_options: e.target.checked })}
                    className="w-4 h-4 rounded border-brand-navy/30 accent-brand-navy"
                  />
                  <span>Shuffle options per student</span>
                </label>
              </div>

              <QuestionComposerSection
                state={composerState}
                onChange={setComposerState}
                heading={editingExam ? 'Questions (Add to Exam)' : 'Questions'}
                subtitle={
                  editingExam
                    ? 'Paste question blocks, upload a CSV file, or add questions manually to append to this exam.'
                    : 'Paste question blocks, upload a CSV file, or add questions manually while creating this exam.'
                }
              />

              <div className="pt-4 border-t border-brand-navy/15 flex items-center justify-end gap-3 sticky bottom-0 bg-white">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-50 rounded-lg transition-colors"
                >
                  {saving ? 'Saving...' : 'Save Exam'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteExam && (
        <div className="fixed inset-0 z-50 bg-brand-navy/60 flex items-center justify-center p-4">
          <div className="bg-white border border-brand-navy/20 rounded-xl w-full max-w-md p-6 shadow-xl">
            <h2 className="text-lg font-bold text-brand-navy">Delete Exam</h2>
            <p className="mt-2 text-sm text-brand-navy/75">
              Are you sure you want to permanently delete{' '}
              <span className="font-semibold text-brand-navy">{confirmDeleteExam.title}</span>? All
              associated questions, student attempts, and grades will be removed.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteExam(null)}
                className="px-4 py-2 text-sm font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === confirmDeleteExam.id}
                onClick={handleDeleteExam}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 rounded-lg transition-colors"
              >
                {busyId === confirmDeleteExam.id ? 'Deleting...' : 'Delete Exam'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
