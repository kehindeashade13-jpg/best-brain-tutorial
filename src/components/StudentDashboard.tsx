import React, { useState } from 'react';
import {
  Clock,
  ArrowRight,
  CheckCircle2,
  Lock,
  AlertCircle,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { Profile, StudentDashboardItem } from '../types/database';
import type { StudentTab } from './StudentLayout';
import { formatDateTime } from '../utils/dateUtils';

interface StudentDashboardProps {
  profile: Profile;
  activeTab: StudentTab;
  items: StudentDashboardItem[];
  serverNow: string | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  onStartExam: (examId: string, fullscreenUnavailable?: boolean) => void;
  onReviewAttempt: (attemptId: string) => void;
}

export const StudentDashboard: React.FC<StudentDashboardProps> = ({
  profile,
  activeTab,
  items,
  serverNow,
  loading,
  error,
  onRefresh,
  onStartExam,
  onReviewAttempt,
}) => {
  const [selectedForInstructions, setSelectedForInstructions] =
    useState<StudentDashboardItem | null>(null);
  const [startingExam, setStartingExam] = useState(false);

  const nowMs = serverNow ? new Date(serverNow).getTime() : Date.now();

  const availableItems = items.filter((item) => item.attempt?.status !== 'submitted');
  const completedItems = items.filter((item) => item.attempt?.status === 'submitted');

  const visibleItems = activeTab === 'available' ? availableItems : completedItems;

  const handleConfirmStartExam = async () => {
    if (!selectedForInstructions || startingExam) return;
    setStartingExam(true);

    let fullscreenUnavailable = false;
    const docEl = document.documentElement;
    if (typeof docEl?.requestFullscreen === 'function' && document.fullscreenEnabled !== false) {
      try {
        await docEl.requestFullscreen();
      } catch {
        fullscreenUnavailable = true;
      }
    } else {
      fullscreenUnavailable = true;
    }

    const examId = selectedForInstructions.exam.id;
    setSelectedForInstructions(null);
    setStartingExam(false);
    onStartExam(examId, fullscreenUnavailable);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-brand-navy/15 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-brand-navy tracking-tight">
            {activeTab === 'available' ? 'Available Exams' : 'Completed Exams'}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-brand-navy/75">
            <span>{profile.full_name}</span>
            {profile.matric_number && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-xs text-brand-navy">{profile.matric_number}</span>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors self-start sm:self-auto whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-red-800 text-sm flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-700" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 bg-brand-surface border border-brand-navy/10 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="bg-brand-surface border border-brand-navy/15 rounded-xl p-10 text-center">
          <h2 className="text-base font-semibold text-brand-navy">
            {activeTab === 'available' ? 'No available exams right now' : 'No completed exams yet'}
          </h2>
          <p className="mt-1.5 text-sm text-brand-navy/70">
            {activeTab === 'available'
              ? 'Published BEST BRAIN TUTORIAL exams assigned to your schedule will appear here.'
              : 'Submitted exams and released results will appear here.'}
          </p>
        </div>
      ) : activeTab === 'available' ? (
        <div className="space-y-4">
          {availableItems.map(({ exam, attempt }) => {
            const startMs = new Date(exam.start_time).getTime();
            const endMs = new Date(exam.end_time).getTime();
            const isInProgress = attempt?.status === 'in_progress';
            const isUpcoming = nowMs < startMs;
            const isClosed = nowMs > endMs && !isInProgress;
            const canEnter = isInProgress || (!isUpcoming && !isClosed && exam.question_count > 0);

            return (
              <div key={exam.id} className="bg-brand-surface border border-brand-navy/15 rounded-xl p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-brand-navy/75">
                      <span className="font-mono font-semibold text-brand-navy">
                        {exam.course_code}
                      </span>
                      <span aria-hidden="true">·</span>
                      {isInProgress ? (
                        <span className="font-semibold text-brand-navy">In Progress — Resume</span>
                      ) : isUpcoming ? (
                        <span className="text-brand-navy/70">
                          Opens {formatDateTime(exam.start_time)}
                        </span>
                      ) : isClosed ? (
                        <span className="text-brand-navy/60 font-medium">Window Closed</span>
                      ) : (
                        <span className="text-brand-navy font-semibold">Open Now</span>
                      )}
                    </div>

                    <h2 className="text-lg font-semibold text-brand-navy">{exam.title}</h2>

                    {exam.instructions && (
                      <p className="text-sm text-brand-navy/75 line-clamp-2">{exam.instructions}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-brand-navy/70 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {exam.duration_minutes} mins
                      </span>
                      <span>{exam.question_count} questions</span>
                      <span>Pass mark: {exam.pass_mark}%</span>
                      <span>Closes: {formatDateTime(exam.end_time)}</span>
                    </div>
                  </div>

                  <div className="shrink-0">
                    <button
                      type="button"
                      disabled={!canEnter}
                      onClick={() => setSelectedForInstructions({ exam, attempt })}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover disabled:bg-brand-navy/20 disabled:text-brand-navy/50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
                    >
                      <span>
                        {isInProgress
                          ? 'Resume Exam'
                          : isUpcoming
                          ? 'Not Yet Open'
                          : isClosed
                          ? 'Closed'
                          : 'Start Exam'}
                      </span>
                      {canEnter && <ArrowRight className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          {completedItems.map(({ exam, attempt }) => {
            if (!attempt) return null;
            const released = attempt.results_released;
            const passed =
              released && attempt.score !== null && Number(attempt.score) >= exam.pass_mark;

            return (
              <div key={exam.id} className="bg-brand-surface border border-brand-navy/15 rounded-xl p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-brand-navy/75">
                      <span className="font-mono font-semibold text-brand-navy">
                        {exam.course_code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Submitted {formatDateTime(attempt.submitted_at)}</span>
                      <span aria-hidden="true">·</span>
                      {released ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-brand-navy">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Results Released
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-brand-navy/70">
                          <Lock className="w-3.5 h-3.5" />
                          Awaiting release
                        </span>
                      )}
                    </div>

                    <h2 className="text-lg font-semibold text-brand-navy">{exam.title}</h2>

                    {released && attempt.score !== null && (
                      <div className="pt-1 flex flex-wrap items-center gap-3 text-sm tabular-nums">
                        <span className="font-bold text-brand-navy">
                          Score: {Number(attempt.score).toFixed(1)}%
                        </span>
                        <span className="text-brand-navy/75">
                          ({attempt.correct_count}/{attempt.total_questions} correct)
                        </span>
                        <span
                          className={`font-semibold ${passed ? 'text-emerald-700' : 'text-red-700'}`}
                        >
                          {passed ? 'Passed' : 'Failed'}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="shrink-0">
                    {released ? (
                      <button
                        type="button"
                        onClick={() => onReviewAttempt(attempt.id)}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors whitespace-nowrap"
                      >
                        <span>View attempt</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-brand-navy/75 bg-white border border-brand-navy/20 rounded-lg whitespace-nowrap">
                        <Lock className="w-3.5 h-3.5" />
                        <span>Awaiting release</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Exam Instructions Screen Before Start */}
      {selectedForInstructions && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="exam-instructions-title"
          className="fixed inset-0 z-50 bg-brand-navy/70 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white border border-brand-navy/20 rounded-xl w-full max-w-lg my-8 shadow-xl overflow-hidden">
            <div className="bg-brand-navy text-white px-5 py-4 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-mono font-semibold text-white/80">
                  {selectedForInstructions.exam.course_code} · Exam Instructions
                </div>
                <h2 id="exam-instructions-title" className="text-lg font-bold text-white mt-0.5">
                  {selectedForInstructions.exam.title}
                </h2>
              </div>
              <button
                type="button"
                disabled={startingExam}
                onClick={() => setSelectedForInstructions(null)}
                aria-label="Close instructions"
                className="p-1 text-white/80 hover:text-white rounded-lg shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="bg-brand-surface border border-brand-navy/15 rounded-lg p-3">
                  <div className="text-[11px] font-medium text-brand-navy/70">Duration</div>
                  <div className="mt-0.5 text-sm font-bold text-brand-navy tabular-nums">
                    {selectedForInstructions.exam.duration_minutes} mins
                  </div>
                </div>
                <div className="bg-brand-surface border border-brand-navy/15 rounded-lg p-3">
                  <div className="text-[11px] font-medium text-brand-navy/70">Questions</div>
                  <div className="mt-0.5 text-sm font-bold text-brand-navy tabular-nums">
                    {selectedForInstructions.exam.question_count}
                  </div>
                </div>
                <div className="bg-brand-surface border border-brand-navy/15 rounded-lg p-3">
                  <div className="text-[11px] font-medium text-brand-navy/70">Pass Mark</div>
                  <div className="mt-0.5 text-sm font-bold text-brand-navy tabular-nums">
                    {selectedForInstructions.exam.pass_mark}%
                  </div>
                </div>
              </div>

              {selectedForInstructions.exam.instructions && (
                <div className="bg-brand-surface border border-brand-navy/15 rounded-lg p-4 space-y-1">
                  <div className="text-xs font-bold text-brand-navy uppercase tracking-wide">
                    Instructions
                  </div>
                  <p className="text-sm text-brand-navy/85 whitespace-pre-line leading-relaxed">
                    {selectedForInstructions.exam.instructions}
                  </p>
                </div>
              )}

              <div className="p-4 rounded-lg border-2 border-brand-navy bg-brand-surface flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-brand-navy shrink-0 mt-0.5" />
                <div className="space-y-1 text-sm text-brand-navy">
                  <p className="font-semibold leading-snug">
                    Do not leave this screen during the exam. Leaving the screen is recorded, and
                    leaving it 3 times submits your exam automatically.
                  </p>
                  <p className="text-xs text-brand-navy/75">
                    You only have one attempt. Your timer runs on the server and does not pause if
                    you leave or refresh.
                  </p>
                </div>
              </div>

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5">
                <button
                  type="button"
                  disabled={startingExam}
                  onClick={() => setSelectedForInstructions(null)}
                  className="w-full sm:w-auto px-4 py-2.5 text-sm font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={startingExam}
                  onClick={handleConfirmStartExam}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-60 rounded-lg transition-colors"
                >
                  <span>
                    {startingExam
                      ? 'Starting...'
                      : selectedForInstructions.attempt?.status === 'in_progress'
                      ? 'Resume Exam'
                      : 'Start Exam'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
