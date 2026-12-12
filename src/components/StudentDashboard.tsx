import React from 'react';
import { Clock, ArrowRight, CheckCircle2, Lock, AlertCircle, RefreshCw } from 'lucide-react';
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
  onStartExam: (examId: string) => void;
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
  const nowMs = serverNow ? new Date(serverNow).getTime() : Date.now();

  const availableItems = items.filter((item) => item.attempt?.status !== 'submitted');
  const completedItems = items.filter((item) => item.attempt?.status === 'submitted');

  const visibleItems = activeTab === 'available' ? availableItems : completedItems;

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
                      onClick={() => onStartExam(exam.id)}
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
    </div>
  );
};
