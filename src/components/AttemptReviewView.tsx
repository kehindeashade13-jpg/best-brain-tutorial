import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, XCircle, AlertCircle } from 'lucide-react';
import type { AttemptReviewPayload, OptionKey } from '../types/database';
import { supabase } from '../lib/supabase';
import { formatDateTime } from '../utils/dateUtils';
import { isTrueFalseValues } from '../utils/questionParser';
import { BrandLogo } from './BrandLogo';
import { BrandFooter } from './BrandFooter';

interface AttemptReviewViewProps {
  attemptId: string;
  onBack: () => void;
}

export const AttemptReviewView: React.FC<AttemptReviewViewProps> = ({ attemptId, onBack }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<AttemptReviewPayload | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadReview() {
      if (!supabase) return;
      setLoading(true);
      setError(null);
      try {
        const { data, error: rpcErr } = await supabase.rpc('get_attempt_review', {
          p_attempt_id: attemptId,
        });
        if (rpcErr) throw rpcErr;
        if (!cancelled) {
          setReview(data as AttemptReviewPayload);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load attempt review.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    loadReview();
    return () => {
      cancelled = true;
    };
  }, [attemptId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <div className="w-8 h-8 border-2 border-brand-navy border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (error || !review) {
    return (
      <div className="min-h-screen bg-white flex flex-col justify-between">
        <header className="min-h-16 py-2 bg-brand-navy text-white border-b border-white/15">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 h-full flex items-center">
            <BrandLogo variant="on-navy" size="md" />
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="bg-brand-surface border border-brand-navy/15 rounded-xl p-8 w-full max-w-md space-y-4">
            <div className="flex items-start gap-3 text-red-800">
              <AlertCircle className="w-5 h-5 mt-0.5 shrink-0 text-red-700" />
              <div>
                <h1 className="text-base font-bold text-brand-navy">Review unavailable</h1>
                <p className="mt-1 text-sm text-brand-navy/75">
                  {error ?? 'Results for this attempt have not been released yet.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onBack}
              className="w-full py-2.5 px-4 text-sm font-semibold text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors"
            >
              Back to Dashboard
            </button>
          </div>
        </main>

        <BrandFooter variant="on-surface" />
      </div>
    );
  }

  const passed = Number(review.score) >= review.exam.pass_mark;

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <header className="sticky top-0 z-20 min-h-16 py-2 bg-brand-navy text-white border-b border-white/15">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <BrandLogo variant="on-navy" size="sm" />
            <span className="hidden sm:inline-block h-4 w-px bg-white/25" aria-hidden="true" />
            <span className="hidden sm:inline font-mono text-xs font-semibold text-white/85 shrink-0">
              {review.exam.course_code}
            </span>
          </div>

          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-brand-navy bg-white hover:bg-brand-surface rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Dashboard</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Summary Card */}
        <section className="bg-brand-surface border border-brand-navy/15 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-mono font-semibold text-brand-navy/70">
              BEST BRAIN TUTORIAL · {review.exam.course_code}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-brand-navy mt-0.5">
              {review.exam.title}
            </h1>
            <p className="text-xs text-brand-navy/70 mt-1 tabular-nums">
              Submitted {formatDateTime(review.submitted_at)} · Pass mark {review.exam.pass_mark}%
            </p>
          </div>

          <div className="sm:text-right tabular-nums">
            <div className="text-3xl font-bold text-brand-navy">
              {Number(review.score).toFixed(1)}%
            </div>
            <div className="text-xs text-brand-navy/75 mt-0.5">
              {review.correct_count} of {review.total_questions} correct ·{' '}
              <span className={`font-semibold ${passed ? 'text-emerald-700' : 'text-red-700'}`}>
                {passed ? 'Passed' : 'Failed'}
              </span>
            </div>
          </div>
        </section>

        {/* Questions Breakdown */}
        <section className="space-y-4">
          {review.questions.map((q, idx) => {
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
              <div key={q.id} className="bg-brand-surface border border-brand-navy/15 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-brand-navy/65">
                    Question {idx + 1} · {isTF ? 'True/False' : 'Multiple choice'}
                  </span>
                  {isCorrect ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" />
                      Correct
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                      <XCircle className="w-4 h-4" />
                      {q.selected_option ? 'Incorrect' : 'Unanswered'}
                    </span>
                  )}
                </div>

                <p className="text-sm sm:text-base font-medium text-brand-navy">
                  {q.question_text}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                  {opts.map((opt) => {
                    const picked = q.selected_option === opt.key;
                    const correct = q.correct_option === opt.key;

                    let style = 'border-brand-navy/15 bg-white text-brand-navy';
                    if (correct) {
                      style = 'border-emerald-300 bg-emerald-50 text-emerald-900 font-medium';
                    } else if (picked && !correct) {
                      style = 'border-red-300 bg-red-50 text-red-900 font-medium';
                    }

                    return (
                      <div key={opt.key} className={`px-3.5 py-2.5 rounded-lg border ${style}`}>
                        {!isTF && <span className="font-mono font-semibold mr-2">{opt.key}.</span>}
                        <span>{opt.text}</span>
                        {picked && (
                          <span className="ml-2 text-xs opacity-80">(Your answer)</span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {q.explanation && (
                  <div className="pt-2 border-t border-brand-navy/10 text-xs sm:text-sm text-brand-navy/80">
                    <span className="font-semibold text-brand-navy">Explanation:</span>{' '}
                    {q.explanation}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      </main>

      <BrandFooter variant="on-surface" />
    </div>
  );
};
