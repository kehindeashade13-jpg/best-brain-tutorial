import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Download,
  Eye,
  AlertCircle,
  CheckCircle2,
  XCircle,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { AdminSubmissionDetail, AdminSubmissionRow, Exam, OptionKey } from '../types/database';
import { supabase } from '../lib/supabase';
import { exportSubmissionsToCsv } from '../utils/csvExport';
import { formatDateTime } from '../utils/dateUtils';
import { isTrueFalseValues } from '../utils/questionParser';

interface AdminSubmissionsViewProps {
  exams: Exam[];
  selectedExamId: string | null;
  onSelectExam: (examId: string) => void;
  onRefreshExams: () => Promise<void>;
}

export const AdminSubmissionsView: React.FC<AdminSubmissionsViewProps> = ({
  exams,
  selectedExamId,
  onSelectExam,
  onRefreshExams,
}) => {
  const activeExamId = selectedExamId ?? exams[0]?.id ?? '';
  const activeExam = exams.find((e) => e.id === activeExamId) ?? null;

  const [submissions, setSubmissions] = useState<AdminSubmissionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyAttemptId, setBusyAttemptId] = useState<string | null>(null);
  const [examBusy, setExamBusy] = useState(false);

  const [detail, setDetail] = useState<AdminSubmissionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadSubmissions = useCallback(async () => {
    if (!supabase || !activeExamId) {
      setSubmissions([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data, error: rpcErr } = await supabase.rpc('get_exam_submissions', {
        p_exam_id: activeExamId,
      });
      if (rpcErr) throw rpcErr;
      setSubmissions((data as AdminSubmissionRow[]) ?? []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load submissions.');
    } finally {
      setLoading(false);
    }
  }, [activeExamId]);

  useEffect(() => {
    loadSubmissions();
  }, [loadSubmissions]);

  const stats = useMemo(() => {
    const graded = submissions.filter((s) => s.status === 'submitted' && s.score !== null);
    if (graded.length === 0) {
      return {
        totalSubmissions: 0,
        average: null as number | null,
        highest: null as number | null,
        lowest: null as number | null,
        passRate: null as number | null,
      };
    }

    const scores = graded.map((g) => Number(g.score));
    const sum = scores.reduce((acc, v) => acc + v, 0);
    const passMark = activeExam?.pass_mark ?? 50;
    const passed = scores.filter((v) => v >= passMark).length;

    return {
      totalSubmissions: graded.length,
      average: sum / graded.length,
      highest: Math.max(...scores),
      lowest: Math.min(...scores),
      passRate: (passed / graded.length) * 100,
    };
  }, [submissions, activeExam]);

  const handleToggleExamRelease = async () => {
    if (!supabase || !activeExam) return;
    setExamBusy(true);
    setError(null);
    try {
      const { error: rpcErr } = await supabase.rpc('toggle_exam_results_release', {
        p_exam_id: activeExam.id,
        p_released: !activeExam.results_released,
      });
      if (rpcErr) throw rpcErr;
      await onRefreshExams();
      await loadSubmissions();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to toggle exam results release.');
    } finally {
      setExamBusy(false);
    }
  };

  const handleToggleStudentRelease = async (row: AdminSubmissionRow) => {
    if (!supabase) return;
    setBusyAttemptId(row.attempt_id);
    setError(null);
    try {
      const { error: rpcErr } = await supabase.rpc('toggle_attempt_results_release', {
        p_attempt_id: row.attempt_id,
        p_released: !row.results_released,
      });
      if (rpcErr) throw rpcErr;
      await loadSubmissions();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to toggle student release.');
    } finally {
      setBusyAttemptId(null);
    }
  };

  const handleInspectSubmission = async (attemptId: string) => {
    if (!supabase) return;
    setDetailLoading(true);
    setError(null);
    try {
      const { data, error: rpcErr } = await supabase.rpc('get_submission_detail_admin', {
        p_attempt_id: attemptId,
      });
      if (rpcErr) throw rpcErr;
      setDetail(data as AdminSubmissionDetail);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to inspect student answers.');
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-brand-navy/15 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-brand-navy tracking-tight">
            Submissions &amp; Results
          </h1>
          <p className="mt-1 text-sm text-brand-navy/70">
            Review student scores, inspect answers, release results per exam or per student, and export CSV.
          </p>
        </div>

        {exams.length > 0 && activeExam && (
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
              disabled={examBusy}
              onClick={handleToggleExamRelease}
              className={`px-3.5 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap disabled:opacity-50 ${
                activeExam.results_released
                  ? 'text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover'
                  : 'text-white bg-brand-navy hover:bg-brand-navy-hover'
              }`}
            >
              {activeExam.results_released ? 'Hide Exam Results' : 'Release All Results'}
            </button>

            <button
              type="button"
              disabled={submissions.length === 0}
              onClick={() =>
                exportSubmissionsToCsv(
                  activeExam.title,
                  activeExam.course_code,
                  activeExam.pass_mark,
                  submissions
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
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

      {exams.length === 0 ? (
        <div className="bg-brand-surface border border-brand-navy/15 rounded-xl p-10 text-center text-sm text-brand-navy/75">
          No exams found. Create an exam first to monitor submissions.
        </div>
      ) : (
        <>
          {/* Summary Stats Row */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-brand-surface border border-brand-navy/15 rounded-xl p-4">
              <div className="text-xs font-medium text-brand-navy/70">Submitted</div>
              <div className="mt-1 text-2xl font-bold text-brand-navy tabular-nums">
                {stats.totalSubmissions}
              </div>
            </div>
            <div className="bg-brand-surface border border-brand-navy/15 rounded-xl p-4">
              <div className="text-xs font-medium text-brand-navy/70">Average Score</div>
              <div className="mt-1 text-2xl font-bold text-brand-navy tabular-nums">
                {stats.average !== null ? `${stats.average.toFixed(1)}%` : '—'}
              </div>
            </div>
            <div className="bg-brand-surface border border-brand-navy/15 rounded-xl p-4">
              <div className="text-xs font-medium text-brand-navy/70">Highest Score</div>
              <div className="mt-1 text-2xl font-bold text-brand-navy tabular-nums">
                {stats.highest !== null ? `${stats.highest.toFixed(1)}%` : '—'}
              </div>
            </div>
            <div className="bg-brand-surface border border-brand-navy/15 rounded-xl p-4">
              <div className="text-xs font-medium text-brand-navy/70">Lowest Score</div>
              <div className="mt-1 text-2xl font-bold text-brand-navy tabular-nums">
                {stats.lowest !== null ? `${stats.lowest.toFixed(1)}%` : '—'}
              </div>
            </div>
            <div className="bg-brand-surface border border-brand-navy/15 rounded-xl p-4 col-span-2 lg:col-span-1">
              <div className="text-xs font-medium text-brand-navy/70">
                Pass Rate ({activeExam?.pass_mark ?? 50}%+)
              </div>
              <div className="mt-1 text-2xl font-bold text-brand-navy tabular-nums">
                {stats.passRate !== null ? `${stats.passRate.toFixed(0)}%` : '—'}
              </div>
            </div>
          </div>

          {/* Submissions Table */}
          {loading ? (
            <div className="h-48 bg-brand-surface border border-brand-navy/10 rounded-xl animate-pulse" />
          ) : submissions.length === 0 ? (
            <div className="bg-brand-surface border border-brand-navy/15 rounded-xl p-10 text-center text-sm text-brand-navy/75">
              No student attempts have been recorded for this exam yet.
            </div>
          ) : (
            <div className="bg-white border border-brand-navy/15 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-brand-navy/15 bg-brand-surface text-xs font-semibold text-brand-navy">
                      <th className="py-3 px-4">Student</th>
                      <th className="py-3 px-4">Matric No.</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Score</th>
                      <th className="py-3 px-4 text-right">Left Screen</th>
                      <th className="py-3 px-4">Submitted</th>
                      <th className="py-3 px-4">Result Visibility</th>
                      <th className="py-3 px-4 text-right">Answers</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-navy/10 text-sm">
                    {submissions.map((row) => {
                      const passed =
                        row.status === 'submitted' &&
                        row.score !== null &&
                        activeExam &&
                        Number(row.score) >= activeExam.pass_mark;

                      const highViolations = row.tab_switch_count >= 3;

                      return (
                        <tr
                          key={row.attempt_id}
                          className={`transition-colors ${
                            highViolations
                              ? 'bg-red-50/40 hover:bg-red-50/70'
                              : 'hover:bg-brand-surface/70'
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-brand-navy">{row.full_name}</span>
                              {highViolations && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-50 border border-red-200 text-[11px] font-semibold text-red-700">
                                  3+ Leaves
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-brand-navy/65">{row.email}</div>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-brand-navy">
                            {row.matric_number}
                          </td>
                          <td className="py-3 px-4">
                            {row.status === 'submitted' ? (
                              <span className="text-xs font-semibold text-brand-navy">Submitted</span>
                            ) : (
                              <span className="text-xs font-medium text-brand-navy/65">In Progress</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums">
                            {row.status === 'submitted' && row.score !== null ? (
                              <div>
                                <span
                                  className={`font-semibold ${
                                    passed ? 'text-emerald-700' : 'text-red-700'
                                  }`}
                                >
                                  {Number(row.score).toFixed(1)}%
                                </span>
                                <span className="text-xs text-brand-navy/65 ml-1.5">
                                  ({row.correct_count}/{row.total_questions})
                                </span>
                              </div>
                            ) : (
                              <span className="text-brand-navy/40">—</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums">
                            {highViolations ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-red-200 bg-red-50 text-xs font-semibold text-red-700">
                                <ShieldAlert className="w-3.5 h-3.5" />
                                {row.tab_switch_count}
                              </span>
                            ) : row.tab_switch_count > 0 ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-navy">
                                <ShieldAlert className="w-3.5 h-3.5" />
                                {row.tab_switch_count}
                              </span>
                            ) : (
                              <span className="text-xs text-brand-navy/60">0</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-brand-navy/75 tabular-nums whitespace-nowrap">
                            {formatDateTime(row.submitted_at)}
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              disabled={busyAttemptId === row.attempt_id || row.status !== 'submitted'}
                              onClick={() => handleToggleStudentRelease(row)}
                              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap disabled:opacity-40 ${
                                row.results_released
                                  ? 'bg-brand-navy text-white hover:bg-brand-navy-hover'
                                  : 'bg-white text-brand-navy border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover'
                              }`}
                            >
                              {row.results_released ? 'Released' : 'Hidden — Release'}
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              disabled={detailLoading}
                              onClick={() => handleInspectSubmission(row.attempt_id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-brand-navy bg-white border border-brand-navy/30 hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-md transition-colors whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Inspect</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Detailed Student Submission Modal */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-brand-navy/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-brand-navy/20 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-xl">
            <div className="p-5 border-b border-brand-navy/15 flex items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-brand-navy">{detail.student.full_name}</h2>
                  {detail.tab_logs.length >= 3 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Left screen {detail.tab_logs.length} times (3+ alert)
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-brand-navy/75">
                  <span className="font-mono">{detail.student.matric_number}</span>
                  <span aria-hidden="true">·</span>
                  <span>{detail.student.email}</span>
                  {detail.status === 'submitted' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-brand-navy tabular-nums">
                        Score: {Number(detail.score).toFixed(1)}% ({detail.correct_count}/
                        {detail.total_questions})
                      </span>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="p-1.5 text-brand-navy/60 hover:text-brand-navy rounded-lg"
                aria-label="Close inspection dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {detail.tab_logs.length > 0 ? (
                <div
                  className={`p-3.5 rounded-lg border text-xs ${
                    detail.tab_logs.length >= 3
                      ? 'border-red-300 bg-red-50 text-red-900'
                      : 'border-brand-navy/25 bg-brand-surface text-brand-navy'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold mb-2">
                    <ShieldAlert
                      className={`w-4 h-4 shrink-0 ${
                        detail.tab_logs.length >= 3 ? 'text-red-700' : 'text-brand-navy'
                      }`}
                    />
                    <span>
                      Screen-Leave Events ({detail.tab_logs.length})
                      {detail.tab_logs.length >= 3 && ' — Left screen 3 or more times'}
                    </span>
                  </div>
                  <div className="divide-y divide-brand-navy/10 bg-white/80 rounded border border-brand-navy/10">
                    {detail.tab_logs.map((log, logIdx) => {
                      const label =
                        log.event_type === 'fullscreen_exit'
                          ? 'Exited fullscreen'
                          : log.event_type === 'window_blur'
                          ? 'Window lost focus'
                          : log.event_type === 'tab_hidden'
                          ? 'Left tab / hid screen'
                          : log.event_type;
                      return (
                        <div
                          key={log.id}
                          className="px-3 py-1.5 flex items-center justify-between gap-3 tabular-nums"
                        >
                          <span className="font-medium">
                            {logIdx + 1}. {label}{' '}
                            <span className="font-mono text-[11px] opacity-65">
                              ({log.event_type})
                            </span>
                          </span>
                          <span className="opacity-80 whitespace-nowrap">
                            {formatDateTime(log.occurred_at)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-lg border border-brand-navy/15 bg-brand-surface text-xs text-brand-navy/70">
                  No screen-leave events recorded for this attempt.
                </div>
              )}

              {detail.questions.length === 0 ? (
                <p className="text-sm text-brand-navy/75">
                  This attempt is still in progress and has not been graded yet.
                </p>
              ) : (
                detail.questions.map((q, idx) => {
                  const isCorrect = q.selected_option === q.correct_option;
                  const isTF = isTrueFalseValues(q.option_a, q.option_b, q.option_c, q.option_d);
                  const rawOpts: Array<{ key: OptionKey; text: string }> = [
                    { key: 'A', text: q.option_a },
                    { key: 'B', text: q.option_b },
                    { key: 'C', text: q.option_c },
                    { key: 'D', text: q.option_d },
                  ];
                  const opts = rawOpts.filter((opt) => opt.text.trim().length > 0);
                  return (
                    <div key={q.id} className="p-4 rounded-xl border border-brand-navy/15 bg-brand-surface space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-brand-navy/65">
                          Question {idx + 1} · {isTF ? 'True/False' : 'Multiple choice'}
                        </span>
                        {isCorrect ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Pass (Correct)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                            <XCircle className="w-3.5 h-3.5" />
                            {q.selected_option ? 'Fail (Incorrect)' : 'Unanswered'}
                          </span>
                        )}
                      </div>

                      <p className="text-sm font-medium text-brand-navy">{q.question_text}</p>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        {opts.map((opt) => {
                          const selected = opt.key === q.selected_option;
                          const correct = opt.key === q.correct_option;
                          let style = 'border-brand-navy/15 bg-white text-brand-navy';
                          if (correct) {
                            style = 'border-emerald-300 bg-emerald-50 text-emerald-900 font-medium';
                          } else if (selected && !correct) {
                            style = 'border-red-300 bg-red-50 text-red-900 font-medium';
                          }
                          return (
                            <div key={opt.key} className={`px-3 py-2 rounded-lg border ${style}`}>
                              {!isTF && <span className="font-mono font-semibold mr-1.5">{opt.key}.</span>}
                              <span>{opt.text}</span>
                              {selected && (
                                <span className="ml-2 text-[11px] uppercase tracking-wide opacity-75">
                                  (Picked)
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
