import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Grid,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { OptionKey, QuestionPublic, StartOrResumePayload } from '../types/database';
import { supabase } from '../lib/supabase';
import { formatCountdown } from '../utils/dateUtils';
import { isTrueFalseValues } from '../utils/questionParser';
import { BrandLogo } from './BrandLogo';
import { BrandFooter } from './BrandFooter';

interface ExamRunnerProps {
  examId: string;
  onExitToDashboard: () => void;
}

export const ExamRunner: React.FC<ExamRunnerProps> = ({ examId, onExitToDashboard }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submittedState, setSubmittedState] = useState(false);

  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [examTitle, setExamTitle] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [questions, setQuestions] = useState<QuestionPublic[]>([]);
  const [optionOrders, setOptionOrders] = useState<Record<string, OptionKey[]>>({});
  const [answers, setAnswers] = useState<Record<string, OptionKey>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [currentIndex, setCurrentIndex] = useState(0);

  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const timerAnchorRef = useRef<{ initialRemaining: number; startedAtPerf: number } | null>(null);
  const autoSubmittedRef = useRef(false);

  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [submitting, setSubmitting] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [tabWarningCount, setTabWarningCount] = useState(0);
  const [showTabWarning, setShowTabWarning] = useState(false);

  const latestAnswersRef = useRef<Record<string, OptionKey>>({});
  useEffect(() => {
    latestAnswersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    let cancelled = false;

    async function initAttempt() {
      if (!supabase) return;
      setLoading(true);
      setError(null);

      try {
        const { data, error: rpcErr } = await supabase.rpc('start_or_resume_attempt', {
          p_exam_id: examId,
        });
        if (rpcErr) throw rpcErr;
        if (cancelled) return;

        const payload = data as StartOrResumePayload;
        if (payload.status === 'already_submitted') {
          setSubmittedState(true);
          setLoading(false);
          return;
        }

        setAttemptId(payload.attempt_id);
        setExamTitle(payload.exam?.title ?? 'Exam');
        setCourseCode(payload.exam?.course_code ?? '');
        setQuestions(payload.questions ?? []);
        setOptionOrders(payload.option_orders ?? {});
        setAnswers(payload.answers ?? {});
        latestAnswersRef.current = payload.answers ?? {};

        const remaining = payload.remaining_seconds ?? 0;
        timerAnchorRef.current = {
          initialRemaining: remaining,
          startedAtPerf: performance.now(),
        };
        setSecondsLeft(remaining);
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to start exam.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    initAttempt();
    return () => {
      cancelled = true;
    };
  }, [examId]);

  const handleFinalSubmit = useCallback(async () => {
    if (!supabase || !attemptId || submitting || submittedState) return;
    setSubmitting(true);
    setConfirmSubmitOpen(false);
    setError(null);

    try {
      const { error: rpcErr } = await supabase.rpc('submit_attempt', {
        p_attempt_id: attemptId,
        p_answers: latestAnswersRef.current,
      });
      if (rpcErr) throw rpcErr;
      setSubmittedState(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to submit exam. Please retry.');
    } finally {
      setSubmitting(false);
    }
  }, [attemptId, submitting, submittedState]);

  useEffect(() => {
    if (loading || submittedState || !attemptId || !timerAnchorRef.current) return;

    const interval = window.setInterval(() => {
      const anchor = timerAnchorRef.current;
      if (!anchor) return;
      const elapsedSec = Math.floor((performance.now() - anchor.startedAtPerf) / 1000);
      const nextRemaining = Math.max(0, anchor.initialRemaining - elapsedSec);
      setSecondsLeft(nextRemaining);

      if (nextRemaining <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        handleFinalSubmit();
      }
    }, 500);

    return () => window.clearInterval(interval);
  }, [loading, submittedState, attemptId, handleFinalSubmit]);

  useEffect(() => {
    if (loading || submittedState || !attemptId) return;

    let lastLoggedAt = 0;
    const recordSwitch = (eventType: string) => {
      const now = Date.now();
      if (now - lastLoggedAt < 2500) return;
      lastLoggedAt = now;
      setTabWarningCount((c) => c + 1);
      setShowTabWarning(true);
      if (supabase) {
        void supabase
          .rpc('log_tab_switch', {
            p_attempt_id: attemptId,
            p_event_type: eventType,
          })
          .then(
            () => {},
            () => {}
          );
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        recordSwitch('tab_hidden');
      }
    };

    const onBlur = () => {
      recordSwitch('window_blur');
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onBlur);
    };
  }, [loading, submittedState, attemptId]);

  const handleSelectOption = async (questionId: string, canonicalOption: OptionKey) => {
    if (!supabase || !attemptId || submittedState) return;

    setAnswers((prev) => ({ ...prev, [questionId]: canonicalOption }));
    setSaveStatus('saving');

    try {
      const { data, error: rpcErr } = await supabase.rpc('save_attempt_answer', {
        p_attempt_id: attemptId,
        p_question_id: questionId,
        p_selected_option: canonicalOption,
      });
      if (rpcErr) throw rpcErr;
      if (data && (data as { expired?: boolean }).expired) {
        setSubmittedState(true);
        return;
      }
      setSaveStatus('saved');
    } catch {
      setSaveStatus('error');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <div className="bg-brand-surface border border-brand-navy/15 rounded-xl p-8 w-full max-w-md text-center space-y-3">
          <div className="w-8 h-8 border-2 border-brand-navy border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-brand-navy">Preparing your exam session...</p>
        </div>
      </div>
    );
  }

  // Strictly show ONLY "Submission received" (no score, no answers)
  if (submittedState) {
    return (
      <div className="min-h-screen bg-white flex flex-col justify-between">
        <header className="min-h-16 py-2 bg-brand-navy text-white border-b border-white/15">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-full flex items-center">
            <BrandLogo variant="on-navy" size="md" />
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="bg-brand-surface border border-brand-navy/15 rounded-xl p-8 w-full max-w-md text-center space-y-4">
            <CheckCircle2 className="w-12 h-12 text-brand-navy mx-auto" />
            <h1 className="text-2xl font-bold text-brand-navy">Submission received</h1>
            <p className="text-sm text-brand-navy/75">
              Your responses have been recorded by BEST BRAIN TUTORIAL. Results will appear on your
              dashboard once released by your administrator.
            </p>
            <button
              type="button"
              onClick={onExitToDashboard}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-lg transition-colors"
            >
              Back to Dashboard
            </button>
          </div>
        </main>

        <BrandFooter variant="on-surface" />
      </div>
    );
  }

  if (error && questions.length === 0) {
    return (
      <div className="min-h-screen bg-white flex flex-col justify-between">
        <header className="min-h-16 py-2 bg-brand-navy text-white border-b border-white/15">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-full flex items-center">
            <BrandLogo variant="on-navy" size="md" />
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="bg-brand-surface border border-brand-navy/15 rounded-xl p-8 w-full max-w-md space-y-4">
            <div className="flex items-start gap-3 text-red-800">
              <AlertCircle className="w-5 h-5 mt-0.5 shrink-0 text-red-700" />
              <div>
                <h1 className="text-base font-bold text-brand-navy">Cannot open exam</h1>
                <p className="mt-1 text-sm text-brand-navy/75">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onExitToDashboard}
              className="w-full py-2.5 px-4 text-sm font-semibold text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors"
            >
              Return to Dashboard
            </button>
          </div>
        </main>

        <BrandFooter variant="on-surface" />
      </div>
    );
  }

  const currentQuestion = questions[currentIndex];
  const answeredCount = Object.keys(answers).length;
  const unansweredCount = Math.max(0, questions.length - answeredCount);

  const optionTextMap: Record<OptionKey, string> = currentQuestion
    ? {
        A: currentQuestion.option_a,
        B: currentQuestion.option_b,
        C: currentQuestion.option_c,
        D: currentQuestion.option_d,
      }
    : { A: '', B: '', C: '', D: '' };

  const orderedOptionKeys: OptionKey[] =
    (currentQuestion && optionOrders[currentQuestion.id]) || ['A', 'B', 'C', 'D'];
  const visibleOptionKeys = orderedOptionKeys.filter(
    (key) => (optionTextMap[key] ?? '').trim().length > 0
  );
  const isTrueFalse = currentQuestion
    ? isTrueFalseValues(
        currentQuestion.option_a,
        currentQuestion.option_b,
        currentQuestion.option_c,
        currentQuestion.option_d
      )
    : false;
  const displayLabels = ['A', 'B', 'C', 'D'];

  return (
    <div className="min-h-screen bg-white flex flex-col">
      {/* Navy Timer Bar at Top */}
      <header className="sticky top-0 z-30 bg-brand-navy text-white border-b border-white/15">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 min-h-16 py-2 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="hidden md:block shrink-0">
              <BrandLogo variant="on-navy" size="sm" />
            </div>
            <div className="hidden md:block h-5 w-px bg-white/20" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-[11px] font-mono font-semibold text-white/75 truncate">
                {courseCode}
              </div>
              <div className="text-sm sm:text-base font-bold text-white truncate">
                {examTitle}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-white/80">
              {saveStatus === 'saving'
                ? 'Saving...'
                : saveStatus === 'saved'
                ? 'Saved'
                : saveStatus === 'error'
                ? 'Retrying...'
                : ''}
            </span>

            <div
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-brand-navy font-mono text-sm font-bold tabular-nums"
              aria-live="polite"
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span>{formatCountdown(secondsLeft)}</span>
            </div>

            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              disabled={submitting}
              className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-brand-navy bg-white hover:bg-brand-surface rounded-lg transition-colors whitespace-nowrap"
            >
              Submit
            </button>
          </div>
        </div>
      </header>

      {/* Anti-cheat Tab Switch Warning */}
      {showTabWarning && (
        <div className="bg-brand-surface border-b border-brand-navy/20 px-4 py-2.5">
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-3 text-xs sm:text-sm text-brand-navy">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-brand-navy shrink-0" />
              <span>
                Tab switch or window focus loss detected and logged ({tabWarningCount} recorded).
                Please remain on the exam screen.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowTabWarning(false)}
              className="text-brand-navy hover:text-brand-navy-hover p-1"
              aria-label="Dismiss warning"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-4">
          <div role="alert" className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-800 text-sm">
            {error}
          </div>
        </div>
      )}

      {/* Main Split Workspace on White Background */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Question Area */}
        <section className="lg:col-span-8 bg-brand-surface border border-brand-navy/15 rounded-xl p-5 sm:p-7 space-y-6">
          {currentQuestion && (
            <>
              <div className="flex items-center justify-between gap-4 border-b border-brand-navy/10 pb-4">
                <div className="text-xs font-mono font-semibold text-brand-navy tabular-nums">
                  Question {currentIndex + 1} of {questions.length}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setFlagged((prev) => ({
                        ...prev,
                        [currentQuestion.id]: !prev[currentQuestion.id],
                      }))
                    }
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                      flagged[currentQuestion.id]
                        ? 'border-brand-navy bg-brand-navy text-white'
                        : 'border-brand-navy/30 bg-white text-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover'
                    }`}
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>{flagged[currentQuestion.id] ? 'Flagged' : 'Flag'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMobileNavOpen(true)}
                    className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-brand-navy bg-white text-brand-navy hover:bg-brand-navy-hover hover:text-white"
                  >
                    <Grid className="w-3.5 h-3.5" />
                    <span>Navigator</span>
                  </button>
                </div>
              </div>

              <h2 className="text-base sm:text-lg font-semibold text-brand-navy leading-relaxed">
                {currentQuestion.question_text}
              </h2>

              <div className="space-y-3" role="radiogroup" aria-label="Answer options">
                {visibleOptionKeys.map((canonicalKey, idx) => {
                  const isSelected = answers[currentQuestion.id] === canonicalKey;
                  const displayLetter = displayLabels[idx] ?? canonicalKey;

                  return (
                    <button
                      key={canonicalKey}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => handleSelectOption(currentQuestion.id, canonicalKey)}
                      className={`w-full text-left p-4 rounded-xl border transition-colors flex items-start gap-3.5 min-h-[52px] ${
                        isSelected
                          ? 'border-brand-navy bg-white text-brand-navy ring-2 ring-brand-navy'
                          : 'border-brand-navy/20 bg-white hover:border-brand-navy-hover text-brand-navy'
                      }`}
                    >
                      {isTrueFalse ? (
                        <span
                          aria-hidden="true"
                          className={`mt-1 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'border-brand-navy bg-brand-navy'
                              : 'border-brand-navy/40 bg-white'
                          }`}
                        >
                          {isSelected && <span className="w-2 h-2 rounded-full bg-white" />}
                        </span>
                      ) : (
                        <span
                          className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 border ${
                            isSelected
                              ? 'bg-brand-navy border-brand-navy text-white'
                              : 'bg-brand-surface border-brand-navy/30 text-brand-navy'
                          }`}
                        >
                          {displayLetter}
                        </span>
                      )}
                      <span className="text-sm sm:text-base pt-0.5 leading-snug">
                        {optionTextMap[canonicalKey]}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Prev / Next Footer */}
              <div className="pt-4 border-t border-brand-navy/10 flex items-center justify-between gap-4">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Previous</span>
                </button>

                {currentIndex < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-lg transition-colors"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmSubmitOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-lg transition-colors"
                  >
                    <span>Review &amp; Submit</span>
                  </button>
                )}
              </div>
            </>
          )}
        </section>

        {/* Desktop Question Navigator: Current = highlighted navy, Answered = filled navy, Unanswered = outlined navy */}
        <aside className="hidden lg:block lg:col-span-4 bg-brand-surface border border-brand-navy/15 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-brand-navy">Question Navigator</h3>
            <span className="text-xs text-brand-navy/75 tabular-nums">
              {answeredCount}/{questions.length} answered
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {questions.map((q, idx) => {
              const isCurrent = idx === currentIndex;
              const isAnswered = Boolean(answers[q.id]);
              const isFlagged = Boolean(flagged[q.id]);

              // Unanswered = outlined navy; Answered = filled navy; Current = highlighted navy
              let btnStyle = 'border-brand-navy bg-white text-brand-navy hover:bg-brand-navy-hover hover:text-white';
              if (isCurrent) {
                btnStyle =
                  'border-2 border-brand-navy bg-brand-navy-hover text-white ring-2 ring-brand-navy/40 ring-offset-2';
              } else if (isAnswered) {
                btnStyle = 'border-brand-navy bg-brand-navy text-white hover:bg-brand-navy-hover';
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className={`relative h-10 rounded-lg border text-xs font-mono font-semibold tabular-nums transition-colors ${btnStyle}`}
                >
                  {idx + 1}
                  {isFlagged && (
                    <span
                      aria-label="Flagged"
                      className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${
                        isCurrent || isAnswered ? 'bg-white' : 'bg-brand-navy'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-brand-navy/10 grid grid-cols-2 gap-2 text-xs text-brand-navy/80">
            <div className="flex items-center gap-2">
              <span className="w-3.5 h-3.5 rounded bg-brand-navy-hover ring-2 ring-brand-navy/40 inline-block" />
              <span>Current</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3.5 h-3.5 rounded bg-brand-navy inline-block" />
              <span>Answered</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3.5 h-3.5 rounded border border-brand-navy bg-white inline-block" />
              <span>Unanswered</span>
            </div>
          </div>
        </aside>
      </main>

      <BrandFooter variant="on-surface" />

      {/* Mobile Question Navigator Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 bg-brand-navy/60 flex items-end lg:hidden">
          <div className="bg-white w-full rounded-t-2xl p-5 max-h-[75vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-brand-navy">
                Questions ({answeredCount}/{questions.length} answered)
              </h3>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 text-brand-navy/70 hover:text-brand-navy"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, idx) => {
                const isCurrent = idx === currentIndex;
                const isAnswered = Boolean(answers[q.id]);
                let btnStyle = 'border-brand-navy bg-white text-brand-navy';
                if (isCurrent) {
                  btnStyle =
                    'border-2 border-brand-navy bg-brand-navy-hover text-white ring-2 ring-brand-navy/40 ring-offset-1';
                } else if (isAnswered) {
                  btnStyle = 'border-brand-navy bg-brand-navy text-white';
                }

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(idx);
                      setMobileNavOpen(false);
                    }}
                    className={`h-11 rounded-lg border text-xs font-mono font-semibold tabular-nums ${btnStyle}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Final Submission Modal */}
      {confirmSubmitOpen && (
        <div className="fixed inset-0 z-50 bg-brand-navy/60 flex items-center justify-center p-4">
          <div className="bg-white border border-brand-navy/20 rounded-xl w-full max-w-md p-6 shadow-xl">
            <h2 className="text-lg font-bold text-brand-navy">Submit Exam?</h2>
            <p className="mt-2 text-sm text-brand-navy/75">
              You have answered <strong className="text-brand-navy">{answeredCount}</strong> of{' '}
              <strong className="text-brand-navy">{questions.length}</strong> questions.
              {unansweredCount > 0 && (
                <span className="block mt-1 text-red-700 font-medium">
                  {unansweredCount} question{unansweredCount === 1 ? '' : 's'} remain unanswered.
                </span>
              )}
            </p>
            <p className="mt-2 text-xs text-brand-navy/65">
              Only one attempt is permitted. Once submitted, your answers cannot be changed.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(false)}
                className="px-4 py-2 text-sm font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors"
              >
                Continue Exam
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleFinalSubmit}
                className="px-4 py-2 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-50 rounded-lg transition-colors"
              >
                {submitting ? 'Submitting...' : 'Confirm Submit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
