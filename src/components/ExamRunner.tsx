import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Grid,
  Maximize2,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { OptionKey, QuestionPublic, StartOrResumePayload } from '../types/database';
import { supabase } from '../lib/supabase';
import { formatCountdown } from '../utils/dateUtils';
import { isTrueFalseValues } from '../utils/questionParser';
import { BrandLogo } from './BrandLogo';
import { BrandFooter } from './BrandFooter';

const MAX_VIOLATIONS = 3;

interface ExamRunnerProps {
  examId: string;
  initialFullscreenUnavailable?: boolean;
  onExitToDashboard: () => void;
}

export const ExamRunner: React.FC<ExamRunnerProps> = ({
  examId,
  initialFullscreenUnavailable = false,
  onExitToDashboard,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submittedState, setSubmittedState] = useState(false);
  const [autoSubmitReason, setAutoSubmitReason] = useState<'none' | 'violations'>('none');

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

  const [violationCount, setViolationCount] = useState(0);
  const [warningOverlayOpen, setWarningOverlayOpen] = useState(false);
  const [fullscreenOverlayOpen, setFullscreenOverlayOpen] = useState(false);

  const latestAnswersRef = useRef<Record<string, OptionKey>>({});
  const violationCountRef = useRef(0);
  const lastViolationAtRef = useRef(0);
  const submittedRef = useRef(false);
  const submittingRef = useRef(false);
  const wasInFullscreenRef = useRef(false);
  const fullscreenUnavailableRef = useRef(initialFullscreenUnavailable);

  useEffect(() => {
    latestAnswersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    submittedRef.current = submittedState;
  }, [submittedState]);

  useEffect(() => {
    submittingRef.current = submitting;
  }, [submitting]);

  const exitFullscreenSafely = useCallback(() => {
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const canUseFullscreen = useCallback(() => {
    return (
      typeof document !== 'undefined' &&
      typeof document.documentElement?.requestFullscreen === 'function' &&
      document.fullscreenEnabled !== false &&
      !fullscreenUnavailableRef.current
    );
  }, []);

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
          submittedRef.current = true;
          setSubmittedState(true);
          exitFullscreenSafely();
          setLoading(false);
          return;
        }

        // Load server-side violation count from tab_switch_logs so refresh does not reset it
        const { count: existingViolations } = await supabase
          .from('tab_switch_logs')
          .select('id', { count: 'exact', head: true })
          .eq('attempt_id', payload.attempt_id);
        if (cancelled) return;

        const serverCount = existingViolations ?? 0;
        violationCountRef.current = serverCount;
        setViolationCount(serverCount);

        if (serverCount >= MAX_VIOLATIONS) {
          submittingRef.current = true;
          await supabase.rpc('submit_attempt', {
            p_attempt_id: payload.attempt_id,
            p_answers: payload.answers ?? {},
          });
          if (cancelled) return;
          submittedRef.current = true;
          submittingRef.current = false;
          setAutoSubmitReason('violations');
          setSubmittedState(true);
          exitFullscreenSafely();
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

        if (document.fullscreenElement) {
          wasInFullscreenRef.current = true;
          setFullscreenOverlayOpen(false);
        } else if (canUseFullscreen()) {
          setFullscreenOverlayOpen(true);
        }

        if (serverCount > 0) {
          setWarningOverlayOpen(true);
        }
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
  }, [examId, canUseFullscreen, exitFullscreenSafely]);

  const handleFinalSubmit = useCallback(async () => {
    if (!supabase || !attemptId || submittingRef.current || submittedRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setConfirmSubmitOpen(false);
    setMobileNavOpen(false);
    setError(null);

    try {
      const { error: rpcErr } = await supabase.rpc('submit_attempt', {
        p_attempt_id: attemptId,
        p_answers: latestAnswersRef.current,
      });
      if (rpcErr) throw rpcErr;
      submittedRef.current = true;
      setSubmittedState(true);
      setFullscreenOverlayOpen(false);
      setWarningOverlayOpen(false);
      exitFullscreenSafely();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to submit exam. Please retry.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [attemptId, exitFullscreenSafely]);

  const handleAutoSubmitViolations = useCallback(async () => {
    if (!supabase || !attemptId || submittingRef.current || submittedRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setConfirmSubmitOpen(false);
    setMobileNavOpen(false);
    setError(null);

    try {
      const { error: rpcErr } = await supabase.rpc('submit_attempt', {
        p_attempt_id: attemptId,
        p_answers: latestAnswersRef.current,
      });
      if (rpcErr) throw rpcErr;
      submittedRef.current = true;
      setAutoSubmitReason('violations');
      setSubmittedState(true);
      setFullscreenOverlayOpen(false);
      setWarningOverlayOpen(false);
      exitFullscreenSafely();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to submit exam automatically. Please tap Submit.'
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [attemptId, exitFullscreenSafely]);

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

  // Focus protection, fullscreen check, shortcut blocking, and beforeunload prompt (active only until submitted)
  useEffect(() => {
    if (loading || submittedState || !attemptId) return;

    const recordViolation = (
      eventType: 'tab_hidden' | 'window_blur' | 'fullscreen_exit',
      options?: { exitedFullscreen?: boolean }
    ) => {
      if (submittedRef.current || submittingRef.current || !supabase) return;

      if (options?.exitedFullscreen) {
        setFullscreenOverlayOpen(true);
      }

      const now = Date.now();
      if (now - lastViolationAtRef.current < 2500) return;
      lastViolationAtRef.current = now;

      const nextCount = violationCountRef.current + 1;
      violationCountRef.current = nextCount;
      setViolationCount(nextCount);

      void supabase
        .rpc('log_tab_switch', {
          p_attempt_id: attemptId,
          p_event_type: eventType,
        })
        .then(
          () => {},
          () => {}
        );

      if (nextCount >= MAX_VIOLATIONS) {
        void handleAutoSubmitViolations();
      } else {
        setWarningOverlayOpen(true);
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        recordViolation('tab_hidden');
      }
    };

    const onBlur = () => {
      recordViolation('window_blur');
    };

    const onPageHide = () => {
      recordViolation('tab_hidden');
    };

    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        wasInFullscreenRef.current = true;
        setFullscreenOverlayOpen(false);
      } else if (
        wasInFullscreenRef.current &&
        !submittedRef.current &&
        !submittingRef.current
      ) {
        recordViolation('fullscreen_exit', { exitedFullscreen: true });
      }
    };

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (submittedRef.current || submittingRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };

    const preventDefaultEvent = (e: Event) => {
      e.preventDefault();
    };

    const blockShortcuts = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const hasModifier = e.ctrlKey || e.metaKey;
      if (
        e.key === 'F12' ||
        e.key === 'PrintScreen' ||
        (hasModifier && (key === 'c' || key === 'v' || key === 'p' || key === 's' || key === 'u'))
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('beforeunload', onBeforeUnload);

    document.addEventListener('contextmenu', preventDefaultEvent);
    document.addEventListener('copy', preventDefaultEvent);
    document.addEventListener('cut', preventDefaultEvent);
    document.addEventListener('paste', preventDefaultEvent);
    document.addEventListener('dragstart', preventDefaultEvent);
    document.addEventListener('selectstart', preventDefaultEvent);
    document.addEventListener('keydown', blockShortcuts, true);
    document.addEventListener('keyup', blockShortcuts, true);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('beforeunload', onBeforeUnload);

      document.removeEventListener('contextmenu', preventDefaultEvent);
      document.removeEventListener('copy', preventDefaultEvent);
      document.removeEventListener('cut', preventDefaultEvent);
      document.removeEventListener('paste', preventDefaultEvent);
      document.removeEventListener('dragstart', preventDefaultEvent);
      document.removeEventListener('selectstart', preventDefaultEvent);
      document.removeEventListener('keydown', blockShortcuts, true);
      document.removeEventListener('keyup', blockShortcuts, true);
    };
  }, [loading, submittedState, attemptId, handleAutoSubmitViolations]);

  const handleReturnToFullscreen = async () => {
    const docEl = document.documentElement;
    if (typeof docEl?.requestFullscreen === 'function' && document.fullscreenEnabled !== false) {
      try {
        await docEl.requestFullscreen();
        wasInFullscreenRef.current = true;
        setFullscreenOverlayOpen(false);
      } catch {
        fullscreenUnavailableRef.current = true;
        setFullscreenOverlayOpen(false);
      }
    } else {
      fullscreenUnavailableRef.current = true;
      setFullscreenOverlayOpen(false);
    }
  };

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
        submittedRef.current = true;
        setSubmittedState(true);
        exitFullscreenSafely();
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

  // Strictly show ONLY submission confirmation (no score, no answers)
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
            {autoSubmitReason === 'violations' ? (
              <ShieldAlert className="w-12 h-12 text-red-700 mx-auto" />
            ) : (
              <CheckCircle2 className="w-12 h-12 text-brand-navy mx-auto" />
            )}
            <h1 className="text-2xl font-bold text-brand-navy">
              {autoSubmitReason === 'violations' ? 'Exam submitted' : 'Submission received'}
            </h1>
            <p className="text-sm text-brand-navy/75">
              {autoSubmitReason === 'violations'
                ? 'Your exam was submitted because you left the exam screen too many times.'
                : 'Your responses have been recorded by BEST BRAIN TUTORIAL. Results will appear on your dashboard once released by your administrator.'}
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
  const hideQuestions =
    fullscreenOverlayOpen || warningOverlayOpen || violationCount >= MAX_VIOLATIONS;

  return (
    <div className="min-h-screen bg-white flex flex-col select-none">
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

      {error && (
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-4">
          <div role="alert" className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-800 text-sm">
            {error}
          </div>
        </div>
      )}

      {/* Main Split Workspace on White Background (hidden behind overlay when locked) */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {hideQuestions ? (
          <div className="lg:col-span-12 bg-brand-surface border border-brand-navy/15 rounded-xl p-10 text-center text-sm text-brand-navy/70">
            Questions are hidden until you return to the exam screen.
          </div>
        ) : (
          <>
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
          </>
        )}
      </main>

      <BrandFooter variant="on-surface" />

      {/* Fullscreen Required Overlay */}
      {fullscreenOverlayOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="fullscreen-overlay-title"
          className="fixed inset-0 z-50 bg-brand-navy flex items-center justify-center p-4"
        >
          <div className="bg-white border border-brand-navy/20 rounded-xl w-full max-w-md p-6 sm:p-8 text-center space-y-4 shadow-xl">
            <div className="w-12 h-12 rounded-xl bg-brand-surface border border-brand-navy/15 flex items-center justify-center mx-auto">
              <Maximize2 className="w-6 h-6 text-brand-navy" />
            </div>
            <h2 id="fullscreen-overlay-title" className="text-xl font-bold text-brand-navy">
              Return to fullscreen to continue
            </h2>
            <p className="text-sm text-brand-navy/75">
              Exam questions remain hidden until fullscreen mode is active. Your timer continues
              running on the server.
            </p>
            <button
              type="button"
              onClick={handleReturnToFullscreen}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-lg transition-colors"
            >
              Return to fullscreen
            </button>
          </div>
        </div>
      )}

      {/* Leave-Screen Warning Overlay */}
      {!fullscreenOverlayOpen && warningOverlayOpen && violationCount < MAX_VIOLATIONS && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="warning-overlay-title"
          className="fixed inset-0 z-50 bg-brand-navy/95 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-brand-navy/20 rounded-xl w-full max-w-md p-6 sm:p-8 text-center space-y-4 shadow-xl">
            <div className="w-12 h-12 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6 text-red-700" />
            </div>
            <h2 id="warning-overlay-title" className="text-lg font-bold text-brand-navy">
              Exam Focus Warning
            </h2>
            <p className="text-sm font-medium text-brand-navy leading-relaxed">
              Warning {Math.min(violationCount, MAX_VIOLATIONS)} of {MAX_VIOLATIONS}: You left the
              exam screen. This has been recorded. Leaving {MAX_VIOLATIONS} times will submit your
              exam automatically.
            </p>
            <button
              type="button"
              onClick={() => setWarningOverlayOpen(false)}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-lg transition-colors"
            >
              Continue exam
            </button>
          </div>
        </div>
      )}

      {/* 3-Violation Auto-Submit Finalizing / Retry Overlay */}
      {violationCount >= MAX_VIOLATIONS && !submittedState && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="autosubmit-overlay-title"
          className="fixed inset-0 z-50 bg-brand-navy/95 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-brand-navy/20 rounded-xl w-full max-w-md p-6 sm:p-8 text-center space-y-4 shadow-xl">
            <div className="w-12 h-12 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6 text-red-700" />
            </div>
            <h2 id="autosubmit-overlay-title" className="text-lg font-bold text-brand-navy">
              Submitting Exam
            </h2>
            <p className="text-sm text-brand-navy/80">
              You reached {MAX_VIOLATIONS} screen-leave warnings. Your exam is being submitted
              automatically.
            </p>
            {error && <p className="text-xs text-red-700 font-medium">{error}</p>}
            {!submitting && (
              <button
                type="button"
                onClick={handleAutoSubmitViolations}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-lg transition-colors"
              >
                Complete Submission
              </button>
            )}
          </div>
        </div>
      )}

      {/* Mobile Question Navigator Drawer */}
      {mobileNavOpen && !hideQuestions && (
        <div className="fixed inset-0 z-40 bg-brand-navy/60 flex items-end lg:hidden">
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
