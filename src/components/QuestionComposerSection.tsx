import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  OptionKey,
  PreviewQuestionItem,
  QuestionDraft,
  QuestionType,
} from '../types/database';
import {
  createPreviewItemId,
  downloadSampleQuestionsCsv,
  getPreviewItemError,
  parseQuestionsInput,
  toQuestionDraft,
} from '../utils/questionParser';

export interface QuestionComposerState {
  rawInput: string;
  parsedItems: PreviewQuestionItem[];
  manualItems: PreviewQuestionItem[];
  noticeError: string | null;
  hasPreviewed: boolean;
}

export function createEmptyComposerState(): QuestionComposerState {
  return {
    rawInput: '',
    parsedItems: [],
    manualItems: [],
    noticeError: null,
    hasPreviewed: false,
  };
}

export function resolveComposerForSave(state: QuestionComposerState):
  | { ok: true; items: QuestionDraft[] }
  | { ok: false; nextState: QuestionComposerState; message: string } {
  const trimmed = state.rawInput.trim();
  let parsedItems = state.parsedItems;
  let hasPreviewed = state.hasPreviewed;

  if (trimmed && !state.hasPreviewed) {
    const res = parseQuestionsInput(trimmed);
    parsedItems = res.items;
    hasPreviewed = true;
  }

  const combined = [...parsedItems, ...state.manualItems];
  const invalidCount = combined.filter((item) => getPreviewItemError(item) !== null).length;

  if (invalidCount > 0) {
    return {
      ok: false,
      nextState: {
        ...state,
        parsedItems,
        hasPreviewed,
        noticeError: `${invalidCount} ${
          invalidCount === 1 ? 'question has' : 'questions have'
        } errors in the preview below. Fix or remove them before saving.`,
      },
      message: 'Fix the highlighted question errors in the preview cards before saving.',
    };
  }

  return {
    ok: true,
    items: combined.map(toQuestionDraft),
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

interface ManualFormState {
  question_type: QuestionType;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: OptionKey;
  explanation: string;
}

const emptyManualForm: ManualFormState = {
  question_type: 'multiple_choice',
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
  subtitle = 'Paste numbered questions, upload a CSV file, or add questions manually.',
}) => {
  const [manualOpen, setManualOpen] = useState(false);
  const [manualForm, setManualForm] = useState<ManualFormState>(emptyManualForm);
  const [manualError, setManualError] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);

  const combinedItems: Array<{ source: 'parsed' | 'manual'; item: PreviewQuestionItem }> = [
    ...state.parsedItems.map((item) => ({ source: 'parsed' as const, item })),
    ...state.manualItems.map((item) => ({ source: 'manual' as const, item })),
  ];

  const totalCount = combinedItems.length;
  const validCount = combinedItems.filter(
    ({ item }) => getPreviewItemError(item) === null
  ).length;
  const errorCount = totalCount - validCount;

  const handleRawChange = (val: string) => {
    onChange({
      ...state,
      rawInput: val,
      hasPreviewed: false,
      noticeError: null,
      parsedItems: val.trim() ? state.parsedItems : [],
    });
  };

  const handlePreview = () => {
    const trimmed = state.rawInput.trim();
    if (!trimmed) {
      onChange({
        ...state,
        parsedItems: [],
        hasPreviewed: true,
        noticeError:
          state.manualItems.length === 0
            ? 'Paste questions or upload a CSV file to preview.'
            : null,
      });
      return;
    }

    const res = parseQuestionsInput(trimmed);
    setEditingCardId(null);
    onChange({
      ...state,
      parsedItems: res.items,
      hasPreviewed: true,
      noticeError:
        res.items.length === 0
          ? 'No questions were detected. Number each question (e.g. 1) or 2.) or check your CSV.'
          : null,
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
      setEditingCardId(null);
      onChange({
        ...state,
        rawInput: content,
        parsedItems: res.items,
        hasPreviewed: true,
        noticeError:
          res.items.length === 0 ? 'No question rows were found in the uploaded CSV.' : null,
      });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleAddManualQuestion = () => {
    setManualError(null);
    const qText = manualForm.question_text.trim();
    if (!qText) {
      setManualError('Enter the question text.');
      return;
    }

    if (manualForm.question_type === 'true_false') {
      const tfCorrect: OptionKey = manualForm.correct_option === 'B' ? 'B' : 'A';
      const newItem: PreviewQuestionItem = {
        id: createPreviewItemId(),
        question_type: 'true_false',
        question_text: qText,
        option_a: 'True',
        option_b: 'False',
        option_c: '',
        option_d: '',
        correct_option: tfCorrect,
        explanation: manualForm.explanation.trim(),
        parseError: null,
      };
      onChange({
        ...state,
        manualItems: [...state.manualItems, newItem],
        noticeError: null,
      });
      setManualForm(emptyManualForm);
      setManualOpen(false);
      return;
    }

    const optA = manualForm.option_a.trim();
    const optB = manualForm.option_b.trim();
    const optC = manualForm.option_c.trim();
    const optD = manualForm.option_d.trim();

    if (!optA || !optB) {
      setManualError('Multiple choice questions require at least Option A and Option B.');
      return;
    }
    if (!optC && optD) {
      setManualError('Fill Option C before adding Option D.');
      return;
    }

    const optMap: Record<OptionKey, string> = { A: optA, B: optB, C: optC, D: optD };
    if (!optMap[manualForm.correct_option]) {
      setManualError(`Answer ${manualForm.correct_option} is not one of the filled options.`);
      return;
    }

    const newItem: PreviewQuestionItem = {
      id: createPreviewItemId(),
      question_type: 'multiple_choice',
      question_text: qText,
      option_a: optA,
      option_b: optB,
      option_c: optC,
      option_d: optD,
      correct_option: manualForm.correct_option,
      explanation: manualForm.explanation.trim(),
      parseError: null,
    };

    onChange({
      ...state,
      manualItems: [...state.manualItems, newItem],
      noticeError: null,
    });
    setManualForm(emptyManualForm);
    setManualOpen(false);
  };

  const updateCardItem = (
    source: 'parsed' | 'manual',
    id: string,
    updater: (prev: PreviewQuestionItem) => PreviewQuestionItem
  ) => {
    if (source === 'parsed') {
      onChange({
        ...state,
        noticeError: null,
        parsedItems: state.parsedItems.map((it) => (it.id === id ? updater(it) : it)),
      });
    } else {
      onChange({
        ...state,
        noticeError: null,
        manualItems: state.manualItems.map((it) => (it.id === id ? updater(it) : it)),
      });
    }
  };

  const removeCardItem = (source: 'parsed' | 'manual', id: string) => {
    if (editingCardId === id) {
      setEditingCardId(null);
    }
    if (source === 'parsed') {
      onChange({
        ...state,
        noticeError: null,
        parsedItems: state.parsedItems.filter((it) => it.id !== id),
      });
    } else {
      onChange({
        ...state,
        noticeError: null,
        manualItems: state.manualItems.filter((it) => it.id !== id),
      });
    }
  };

  const switchCardType = (
    source: 'parsed' | 'manual',
    item: PreviewQuestionItem,
    nextType: QuestionType
  ) => {
    if (item.question_type === nextType) return;
    updateCardItem(source, item.id, (prev) => {
      if (nextType === 'true_false') {
        return {
          ...prev,
          question_type: 'true_false',
          option_a: 'True',
          option_b: 'False',
          option_c: '',
          option_d: '',
          correct_option:
            prev.correct_option === 'A' || prev.correct_option === 'B'
              ? prev.correct_option
              : null,
          parseError: null,
        };
      }
      return {
        ...prev,
        question_type: 'multiple_choice',
        parseError: null,
      };
    });
  };

  return (
    <div className="pt-4 border-t border-brand-navy/15 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-brand-navy">{heading}</h3>
          <p className="text-xs text-brand-navy/70 mt-0.5">{subtitle}</p>
        </div>
        <span className="text-xs font-mono font-semibold text-brand-navy tabular-nums">
          Ready: {validCount} {validCount === 1 ? 'question' : 'questions'}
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
          {`1) Which bone is the longest in the human body?\na. Humerus\nb. Femur\nc. Tibia\nd. Fibula\nAns: B\n2. The human heart has four chambers.\nAnswer: true (L4-S2)`}
        </div>

        <textarea
          rows={6}
          value={state.rawInput}
          onChange={(e) => handleRawChange(e.target.value)}
          placeholder="Paste numbered questions (1), 2., 10:), True/False questions, or upload a CSV file..."
          className="w-full px-3 py-2.5 text-xs font-mono bg-white border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
        />

        {uploadedFileName && (
          <div className="text-xs text-brand-navy/70">
            Loaded file:{' '}
            <span className="font-mono font-medium text-brand-navy">{uploadedFileName}</span>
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

          {(state.hasPreviewed || totalCount > 0) && (
            <span className="text-xs font-medium text-brand-navy tabular-nums">
              Parsed: <strong className="font-bold">{validCount}</strong> of{' '}
              <strong className="font-bold">{totalCount}</strong>{' '}
              {totalCount === 1 ? 'question' : 'questions'}
            </span>
          )}
        </div>
      </div>

      {/* Notice / Global Validation Alert */}
      {state.noticeError && (
        <div
          role="alert"
          className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-red-700 mt-0.5" />
          <span>{state.noticeError}</span>
        </div>
      )}

      {/* Manual Single Question Sub-form (div-based to avoid nested forms) */}
      {manualOpen && (
        <div className="p-4 rounded-xl bg-white border border-brand-navy/25 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-brand-navy">Add question manually</h4>
            <div className="inline-flex p-0.5 bg-brand-surface border border-brand-navy/15 rounded-lg">
              <button
                type="button"
                onClick={() =>
                  setManualForm((prev) => ({
                    ...prev,
                    question_type: 'multiple_choice',
                  }))
                }
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  manualForm.question_type === 'multiple_choice'
                    ? 'bg-brand-navy text-white'
                    : 'text-brand-navy'
                }`}
              >
                Multiple choice
              </button>
              <button
                type="button"
                onClick={() =>
                  setManualForm((prev) => ({
                    ...prev,
                    question_type: 'true_false',
                    correct_option: prev.correct_option === 'B' ? 'B' : 'A',
                  }))
                }
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  manualForm.question_type === 'true_false'
                    ? 'bg-brand-navy text-white'
                    : 'text-brand-navy'
                }`}
              >
                True/False
              </button>
            </div>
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
              value={manualForm.question_text}
              onChange={(e) => setManualForm({ ...manualForm, question_text: e.target.value })}
              placeholder="Enter question text..."
              className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
            />
          </div>

          {manualForm.question_type === 'multiple_choice' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(['A', 'B', 'C', 'D'] as OptionKey[]).map((key) => {
                const field = `option_${key.toLowerCase()}` as
                  | 'option_a'
                  | 'option_b'
                  | 'option_c'
                  | 'option_d';
                const isOptional = key === 'C' || key === 'D';
                return (
                  <div key={key}>
                    <label className="block text-xs font-semibold text-brand-navy mb-1">
                      Option {key} {isOptional ? '(optional)' : ''}
                    </label>
                    <input
                      type="text"
                      value={manualForm[field]}
                      onChange={(e) => setManualForm({ ...manualForm, [field]: e.target.value })}
                      placeholder={`Option ${key}`}
                      className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                    />
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">
                Correct Answer
              </label>
              <select
                aria-label="Manual correct answer"
                value={manualForm.correct_option}
                onChange={(e) =>
                  setManualForm({ ...manualForm, correct_option: e.target.value as OptionKey })
                }
                className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg bg-white text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
              >
                {manualForm.question_type === 'true_false' ? (
                  <>
                    <option value="A">True</option>
                    <option value="B">False</option>
                  </>
                ) : (
                  <>
                    <option value="A">A</option>
                    <option value="B">B</option>
                    <option value="C">C</option>
                    <option value="D">D</option>
                  </>
                )}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-brand-navy mb-1">
                Explanation (optional)
              </label>
              <input
                type="text"
                value={manualForm.explanation}
                onChange={(e) => setManualForm({ ...manualForm, explanation: e.target.value })}
                placeholder="Shown to students after results are released"
                className="w-full px-3 py-2 text-sm border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setManualForm(emptyManualForm);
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

      {/* Editable Preview Cards */}
      {totalCount > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-brand-navy tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              {errorCount === 0 ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-700" />
              )}
              <span>
                Parsed: {validCount} of {totalCount}{' '}
                {totalCount === 1 ? 'question' : 'questions'}
                {errorCount > 0
                  ? ` (${errorCount} ${errorCount === 1 ? 'needs' : 'need'} attention)`
                  : ''}
              </span>
            </span>
          </div>

          <div className="space-y-3 max-h-[28rem] overflow-y-auto pr-1">
            {combinedItems.map(({ source, item }, idx) => {
              const cardError = getPreviewItemError(item);
              const isEditing = editingCardId === item.id || cardError !== null;
              const isTF = item.question_type === 'true_false';

              const nonEmptyMcqOptions: Array<{ key: OptionKey; text: string }> = [
                { key: 'A' as OptionKey, text: item.option_a },
                { key: 'B' as OptionKey, text: item.option_b },
                { key: 'C' as OptionKey, text: item.option_c },
                { key: 'D' as OptionKey, text: item.option_d },
              ].filter((o) => o.text.trim().length > 0);

              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-4 space-y-3 transition-colors ${
                    cardError
                      ? 'border-red-300 bg-red-50/40'
                      : 'border-brand-navy/20 bg-white'
                  }`}
                >
                  {/* Card Top Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-brand-navy tabular-nums">
                        Q{idx + 1}
                      </span>
                      <span className="px-2 py-0.5 rounded border border-brand-navy/20 bg-brand-surface text-brand-navy font-medium">
                        {isTF ? 'True/False' : 'Multiple choice'}
                      </span>
                      {cardError ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{cardError}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Valid</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!cardError && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingCardId(isEditing ? null : item.id)
                          }
                          aria-label={isEditing ? `Done editing question ${idx + 1}` : `Edit question ${idx + 1}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-brand-navy bg-white border border-brand-navy/25 hover:bg-brand-navy-hover hover:text-white rounded-lg transition-colors"
                        >
                          {isEditing ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Done</span>
                            </>
                          ) : (
                            <>
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => removeCardItem(source, item.id)}
                        aria-label={`Delete question ${idx + 1}`}
                        className="p-1.5 text-brand-navy/70 bg-white border border-brand-navy/20 hover:bg-red-700 hover:text-white hover:border-red-700 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="space-y-3 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-brand-navy">
                          Question Type
                        </span>
                        <div className="inline-flex p-0.5 bg-brand-surface border border-brand-navy/15 rounded-lg">
                          <button
                            type="button"
                            onClick={() => switchCardType(source, item, 'multiple_choice')}
                            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                              !isTF ? 'bg-brand-navy text-white' : 'text-brand-navy'
                            }`}
                          >
                            Multiple choice
                          </button>
                          <button
                            type="button"
                            onClick={() => switchCardType(source, item, 'true_false')}
                            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                              isTF ? 'bg-brand-navy text-white' : 'text-brand-navy'
                            }`}
                          >
                            True/False
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-brand-navy mb-1">
                          Question Text
                        </label>
                        <textarea
                          rows={2}
                          value={item.question_text}
                          onChange={(e) =>
                            updateCardItem(source, item.id, (prev) => ({
                              ...prev,
                              question_text: e.target.value,
                              parseError: null,
                            }))
                          }
                          placeholder="Enter question text..."
                          className="w-full px-3 py-1.5 text-xs sm:text-sm bg-white border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                        />
                      </div>

                      {!isTF && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {(['A', 'B', 'C', 'D'] as OptionKey[]).map((key) => {
                            const field = `option_${key.toLowerCase()}` as
                              | 'option_a'
                              | 'option_b'
                              | 'option_c'
                              | 'option_d';
                            return (
                              <div key={key}>
                                <label className="block text-[11px] font-semibold text-brand-navy mb-0.5">
                                  Option {key} {key === 'C' || key === 'D' ? '(optional)' : ''}
                                </label>
                                <input
                                  type="text"
                                  value={item[field]}
                                  onChange={(e) =>
                                    updateCardItem(source, item.id, (prev) => ({
                                      ...prev,
                                      [field]: e.target.value,
                                      parseError: null,
                                    }))
                                  }
                                  placeholder={`Option ${key}`}
                                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                                />
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-brand-navy mb-0.5">
                            Correct Answer
                          </label>
                          <select
                            aria-label={`Correct answer for question ${idx + 1}`}
                            value={item.correct_option ?? ''}
                            onChange={(e) => {
                              const val = e.target.value as OptionKey | '';
                              updateCardItem(source, item.id, (prev) => ({
                                ...prev,
                                correct_option: val ? (val as OptionKey) : null,
                                parseError: null,
                              }));
                            }}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                          >
                            <option value="">Select answer...</option>
                            {isTF ? (
                              <>
                                <option value="A">True</option>
                                <option value="B">False</option>
                              </>
                            ) : (
                              (['A', 'B', 'C', 'D'] as OptionKey[]).map((key) => {
                                const field = `option_${key.toLowerCase()}` as
                                  | 'option_a'
                                  | 'option_b'
                                  | 'option_c'
                                  | 'option_d';
                                if (!item[field].trim()) return null;
                                return (
                                  <option key={key} value={key}>
                                    {key} — {item[field].trim().slice(0, 28)}
                                  </option>
                                );
                              })
                            )}
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-brand-navy mb-0.5">
                            Explanation (optional)
                          </label>
                          <input
                            type="text"
                            value={item.explanation}
                            onChange={(e) =>
                              updateCardItem(source, item.id, (prev) => ({
                                ...prev,
                                explanation: e.target.value,
                              }))
                            }
                            placeholder="Optional explanation..."
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-brand-navy/25 rounded-lg text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2 text-xs">
                      <p className="text-sm font-medium text-brand-navy">{item.question_text}</p>

                      {isTF ? (
                        <div className="grid grid-cols-2 gap-2 max-w-xs">
                          {(['A', 'B'] as OptionKey[]).map((key) => {
                            const label = key === 'A' ? 'True' : 'False';
                            const isCorrect = item.correct_option === key;
                            return (
                              <div
                                key={key}
                                className={`px-3 py-1.5 rounded-lg border flex items-center justify-between gap-2 ${
                                  isCorrect
                                    ? 'border-brand-navy bg-brand-navy text-white font-semibold'
                                    : 'border-brand-navy/15 bg-brand-surface text-brand-navy'
                                }`}
                              >
                                <span>{label}</span>
                                {isCorrect && <Check className="w-3.5 h-3.5 shrink-0" />}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {nonEmptyMcqOptions.map((opt) => {
                            const isCorrect = item.correct_option === opt.key;
                            return (
                              <div
                                key={opt.key}
                                className={`px-3 py-1.5 rounded-lg border flex items-start gap-2 ${
                                  isCorrect
                                    ? 'border-brand-navy bg-brand-navy text-white font-medium'
                                    : 'border-brand-navy/15 bg-brand-surface text-brand-navy'
                                }`}
                              >
                                <span className="font-mono font-semibold shrink-0">{opt.key}.</span>
                                <span className="flex-1 break-words">{opt.text}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-brand-navy/75 pt-0.5">
                        <span>
                          Correct Answer:{' '}
                          <strong className="font-semibold text-brand-navy">
                            {isTF
                              ? item.correct_option === 'A'
                                ? 'True'
                                : 'False'
                              : item.correct_option}
                          </strong>
                        </span>
                        {item.explanation && (
                          <span>
                            <strong className="font-semibold text-brand-navy">Explanation:</strong>{' '}
                            {item.explanation}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Optional direct Save button when used standalone on the Questions page */}
      {onSaveQuestions && (
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button
            type="button"
            disabled={saving || (totalCount === 0 && !state.rawInput.trim())}
            onClick={async () => {
              const resolved = resolveComposerForSave(state);
              if (!resolved.ok) {
                onChange(resolved.nextState);
                return;
              }
              if (resolved.items.length === 0) {
                onChange({
                  ...state,
                  noticeError: 'Add at least one valid question before saving.',
                });
                return;
              }
              await onSaveQuestions(resolved.items);
            }}
            className="px-4 py-2 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            {saving
              ? 'Saving Questions...'
              : `Save ${validCount > 0 ? validCount : ''} ${
                  validCount === 1 ? 'Question' : 'Questions'
                }`.trim()}
          </button>
        </div>
      )}
    </div>
  );
};
