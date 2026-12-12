import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  Plus,
  Trash2,
} from 'lucide-react';
import type { OptionKey, QuestionDraft } from '../types/database';
import {
  downloadSampleQuestionsCsv,
  parseQuestionsInput,
} from '../utils/questionParser';

export interface QuestionComposerState {
  rawInput: string;
  parsedQuestions: QuestionDraft[];
  manualQuestions: QuestionDraft[];
  errors: string[];
  totalDetected: number;
  hasPreviewed: boolean;
}

export function createEmptyComposerState(): QuestionComposerState {
  return {
    rawInput: '',
    parsedQuestions: [],
    manualQuestions: [],
    errors: [],
    totalDetected: 0,
    hasPreviewed: false,
  };
}

export function resolveComposerForSave(state: QuestionComposerState):
  | { ok: true; items: QuestionDraft[] }
  | { ok: false; nextState: QuestionComposerState; message: string } {
  const trimmed = state.rawInput.trim();
  let parsed = state.parsedQuestions;
  let errors = state.errors;
  let totalDetected = state.totalDetected;
  let hasPreviewed = state.hasPreviewed;

  if (trimmed && !state.hasPreviewed) {
    const res = parseQuestionsInput(trimmed);
    parsed = res.questions;
    errors = res.errors;
    totalDetected = res.totalRows;
    hasPreviewed = true;
  }

  if (errors.length > 0) {
    return {
      ok: false,
      nextState: {
        ...state,
        parsedQuestions: parsed,
        errors,
        totalDetected,
        hasPreviewed,
      },
      message: 'Please fix the highlighted question errors in the Questions section before saving.',
    };
  }

  return {
    ok: true,
    items: [...parsed, ...state.manualQuestions],
  };
}

interface QuestionComposerSectionProps {
  state: QuestionComposerState;
  onChange: (next: QuestionComposerState) => void;
  onSaveQuestions?: (items: QuestionDraft[]) => Promise<void>;
  saving?: boolean;
  heading?: string;
  subtitle?: string;
}

const emptyManualDraft: QuestionDraft = {
  question_text: '',
  option_a: '',
  option_b: '',
  option_c: '',
  option_d: '',
  correct_option: 'A',
  explanation: '',
};

export const QuestionComposerSection: React.FC<QuestionComposerSectionProps> = ({
  state,
  onChange,
  onSaveQuestions,
  saving = false,
  heading = 'Questions',
  subtitle = 'Paste question blocks, upload a CSV file, or add questions manually one at a time.',
}) => {
  const [manualOpen, setManualOpen] = useState(false);
  const [manualDraft, setManualDraft] = useState<QuestionDraft>(emptyManualDraft);
  const [manualError, setManualError] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);

  const totalReady = state.parsedQuestions.length + state.manualQuestions.length;

  const handleRawChange = (val: string) => {
    onChange({
      ...state,
      rawInput: val,
      hasPreviewed: false,
      errors: val.trim() ? state.errors : [],
      parsedQuestions: val.trim() ? state.parsedQuestions : [],
      totalDetected: val.trim() ? state.totalDetected : 0,
    });
  };

  const handlePreview = () => {
    const trimmed = state.rawInput.trim();
    if (!trimmed) {
      onChange({
        ...state,
        parsedQuestions: [],
        errors: state.manualQuestions.length === 0 ? ['Paste questions or upload a CSV file to preview.'] : [],
        totalDetected: 0,
        hasPreviewed: true,
      });
      return;
    }

    const res = parseQuestionsInput(trimmed);
    onChange({
      ...state,
      parsedQuestions: res.questions,
      errors: res.errors,
      totalDetected: res.totalRows,
      hasPreviewed: true,
    });
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const res = parseQuestionsInput(content);
      onChange({
        ...state,
        rawInput: content,
        parsedQuestions: res.questions,
        errors: res.errors,
        totalDetected: res.totalRows,
        hasPreviewed: true,
      });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleAddManualQuestion = () => {
    setManualError(null);
    const qText = manualDraft.question_text.trim();
    const optA = manualDraft.option_a.trim();
    const optB = manualDraft.option_b.trim();
    const optC = manualDraft.option_c.trim();
    const optD = manualDraft.option_d.trim();

    if (!qText || !optA || !optB || !optC || !optD) {
      setManualError('Enter the question text and all four options (A to D).');
      return;
    }

    onChange({
      ...state,
      manualQuestions: [
        ...state.manualQuestions,
        {
          question_text: qText,
          option_a: optA,
          option_b: optB,
          option_c: optC,
          option_d: optD,
          correct_option: manualDraft.correct_option,
          explanation: manualDraft.explanation.trim(),
        },
      ],
    });
    setManualDraft(emptyManualDraft);
    setManualOpen(false);
  };

  const handleRemoveParsed = (idx: number) => {
    onChange({
      ...state,
      parsedQuestions: state.parsedQuestions.filter((_, i) => i !== idx),
    });
  };

  const handleRemoveManual = (idx: number) => {
    onChange({
      ...state,
      manualQuestions: state.manualQuestions.filter((_, i) => i !== idx),
    });
  };

  const combinedPreview: Array<{ source: 'parsed' | 'manual'; index: number; item: QuestionDraft }> = [
    ...state.parsedQuestions.map((item, index) => ({ source: 'parsed' as const, index, item })),
    ...state.manualQuestions.map((item, index) => ({ source: 'manual' as const, index, item })),
  ];

  return (
    <div className="pt-4 border-t border-brand-navy/15 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-brand-navy">{heading}</h3>
          <p className="text-xs text-brand-navy/70 mt-0.5">{subtitle}</p>
        </div>
        <span className="text-xs font-mono font-semibold text-brand-navy tabular-nums">
          Total ready: {totalReady}
        </span>
      </div>

      {/* Paste & CSV Block */}
      <div className="p-4 rounded-xl bg-brand-surface border border-brand-navy/15 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-sm font-semibold text-brand-navy">
            Paste questions here
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={downloadSampleQuestionsCsv}
              className="text-xs font-medium text-brand-navy underline underline-offset-4 hover:text-brand-navy-hover transition-colors"
            >
              Download sample CSV
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg cursor-pointer transition-colors whitespace-nowrap">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Upload CSV</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvUpload}
                className="hidden"
              />
            </label>
          </div>
        </div>

        <div className="p-2.5 rounded-lg bg-white border border-brand-navy/15 text-[11px] leading-relaxed text-brand-navy/80 font-mono whitespace-pre-wrap">
          {`Q: Which bone is the longest in the human body?\nA) Humerus\nB) Femur\nC) Tibia\nD) Fibula\nAnswer: B\nExplanation: The femur is the longest bone.`}
        </div>

        <textarea
          rows={6}
          value={state.rawInput}
          onChange={(e) => handleRawChange(e.target.value)}
          placeholder="Paste questions here (separated by a blank line) or upload a CSV with columns: question_text, option_a, option_b, option_c, option_d, correct_option, explanation"
          className="w-full px-3 py-2.5 text-xs font-mono bg-white border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
        />

        {uploadedFileName && (
          <div className="text-xs text-brand-navy/70">
            Loaded file: <span className="font-mono font-medium text-brand-navy">{uploadedFileName}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePreview}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-lg transition-colors whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setManualError(null);
                setManualOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{manualOpen ? 'Hide Add question' : 'Add question'}</span>
            </button>
          </div>

          {state.hasPreviewed && (
            <span className="text-xs text-brand-navy/80 tabular-nums">
              Parsed: <strong className="text-brand-navy">{state.parsedQuestions.length}</strong> of{' '}
              {state.totalDetected} {state.totalDetected === 1 ? 'question' : 'questions'}
            </span>
          )}
        </div>
      </div>

      {/* Validation Errors */}
      {state.errors.length > 0 && (
        <div
          role="alert"
          className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 space-y-1.5 max-h-40 overflow-y-auto"
        >
          <div className="flex items-center gap-1.5 font-semibold text-red-900">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
            <span>
              {state.errors.length} {state.errors.length === 1 ? 'issue' : 'issues'} found — fix and click Preview again:
            </span>
          </div>
          {state.errors.map((err, i) => (
            <div key={i} className="pl-5">
              {err}
            </div>
          ))}
        </div>
      )}

      {/* Manual Single Question Sub-form (div-based to avoid nested forms) */}
      {manualOpen && (
        <div className="p-4 rounded-xl bg-white border border-brand-navy/25 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-brand-navy">Add question manually</h4>
            <button
              type="button"
              onClick={() => setManualOpen(false)}
              className="text-xs font-medium text-brand-navy/70 hover:text-brand-navy"
            >
              Close
            </button>
          </div>

          {manualError && (
            <div className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800">
              {manualError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-brand-navy mb-1">Question</label>
            <textarea
              rows={2}
              value={manualDraft.question_text}
              onChange={(e) => setManualDraft({ ...manualDraft, question_text: e.target.value })}
              placeholder="Enter question text..."
              className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                    value={manualDraft[field]}
                    onChange={(e) => setManualDraft({ ...manualDraft, [field]: e.target.value })}
                    placeholder={`Option ${key}`}
                    className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                  />
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">
                Correct Answer
              </label>
              <select
                aria-label="Manual correct answer"
                value={manualDraft.correct_option}
                onChange={(e) =>
                  setManualDraft({ ...manualDraft, correct_option: e.target.value as OptionKey })
                }
                className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg bg-white text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
              >
                <option value="A">A</option>
                <option value="B">B</option>
                <option value="C">C</option>
                <option value="D">D</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-brand-navy mb-1">
                Explanation (optional)
              </label>
              <input
                type="text"
                value={manualDraft.explanation}
                onChange={(e) => setManualDraft({ ...manualDraft, explanation: e.target.value })}
                placeholder="Shown to students after results are released"
                className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setManualDraft(emptyManualDraft);
                setManualOpen(false);
              }}
              className="px-3.5 py-2 text-xs font-medium text-brand-navy bg-white border border-brand-navy hover:bg-brand-navy-hover hover:text-white hover:border-brand-navy-hover rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleAddManualQuestion}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-lg transition-colors"
            >
              Add Question to List
            </button>
          </div>
        </div>
      )}

      {/* Preview List */}
      {combinedPreview.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-brand-navy tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
              Preview ({combinedPreview.length}{' '}
              {combinedPreview.length === 1 ? 'question' : 'questions'})
            </span>
          </div>
          <div className="border border-brand-navy/15 rounded-lg overflow-hidden max-h-60 overflow-y-auto divide-y divide-brand-navy/10 bg-white">
            {combinedPreview.map((entry, idx) => (
              <div key={`${entry.source}-${entry.index}`} className="p-3 text-xs flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="font-semibold text-brand-navy">
                    <span className="font-mono text-brand-navy/60 mr-1.5 tabular-nums">
                      {idx + 1}.
                    </span>
                    {entry.item.question_text}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5 text-brand-navy/80">
                    <div>
                      <span className="font-mono font-semibold">A)</span> {entry.item.option_a}
                    </div>
                    <div>
                      <span className="font-mono font-semibold">B)</span> {entry.item.option_b}
                    </div>
                    <div>
                      <span className="font-mono font-semibold">C)</span> {entry.item.option_c}
                    </div>
                    <div>
                      <span className="font-mono font-semibold">D)</span> {entry.item.option_d}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-brand-navy/75">
                    <span>
                      Answer:{' '}
                      <strong className="font-mono text-brand-navy">{entry.item.correct_option}</strong>
                    </span>
                    {entry.item.explanation && (
                      <span>Explanation: {entry.item.explanation}</span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    entry.source === 'parsed'
                      ? handleRemoveParsed(entry.index)
                      : handleRemoveManual(entry.index)
                  }
                  aria-label={`Remove question ${idx + 1}`}
                  className="p-1.5 text-brand-navy/60 hover:text-red-700 rounded-lg transition-colors shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Optional direct Save button when used standalone on the Questions page */}
      {onSaveQuestions && (
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button
            type="button"
            disabled={saving || (totalReady === 0 && !state.rawInput.trim())}
            onClick={async () => {
              const resolved = resolveComposerForSave(state);
              if (!resolved.ok) {
                onChange(resolved.nextState);
                return;
              }
              if (resolved.items.length === 0) {
                onChange({
                  ...state,
                  errors: ['Add at least one valid question before saving.'],
                });
                return;
              }
              await onSaveQuestions(resolved.items);
            }}
            className="px-4 py-2 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            {saving
              ? 'Saving Questions...'
              : `Save ${totalReady > 0 ? totalReady : ''} Questions`.trim()}
          </button>
        </div>
      )}
    </div>
  );
};
