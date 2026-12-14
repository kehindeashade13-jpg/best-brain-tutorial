import type {
  OptionKey,
  PreviewQuestionItem,
  QuestionDraft,
} from '../types/database';

export interface ParseResult {
  items: PreviewQuestionItem[];
  totalDetected: number;
}

export const SAMPLE_CSV_CONTENT = [
  'question_text,option_a,option_b,option_c,option_d,correct_option,explanation',
  '"Which bone is the longest in the human body?",Humerus,Femur,Tibia,Fibula,B,"The femur is the longest bone."',
  '"The human heart has four chambers.",True,False,,,A,"Two atria and two ventricles."',
  '"Which planet is closest to the Sun?",Mercury,Venus,Earth,,A,"Mercury orbits closest to the Sun."',
].join('\r\n');

export function downloadSampleQuestionsCsv(): void {
  const blob = new Blob([SAMPLE_CSV_CONTENT], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'BEST_BRAIN_TUTORIAL_sample_questions.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

let nextItemSeq = 0;
export function createPreviewItemId(): string {
  nextItemSeq += 1;
  return `q_preview_${Date.now()}_${nextItemSeq}`;
}

export function isTrueFalseValues(
  optionA: string,
  optionB: string,
  optionC: string,
  optionD: string
): boolean {
  return (
    optionA.trim().toLowerCase() === 'true' &&
    optionB.trim().toLowerCase() === 'false' &&
    !optionC.trim() &&
    !optionD.trim()
  );
}

export function getPreviewItemError(item: PreviewQuestionItem): string | null {
  if (!item.question_text.trim()) {
    return item.parseError || 'Missing question text';
  }

  if (item.question_type === 'true_false') {
    if (item.correct_option !== 'A' && item.correct_option !== 'B') {
      return item.parseError || 'No answer found';
    }
    return null;
  }

  const a = item.option_a.trim();
  const b = item.option_b.trim();
  const c = item.option_c.trim();
  const d = item.option_d.trim();

  if (!a && !b && !c && !d) {
    return item.parseError || 'No options found (add 2 to 4 options or switch to True/False)';
  }
  if (!a || !b) {
    return item.parseError || 'Multiple choice questions require at least Options A and B';
  }
  if (!c && d) {
    return 'Option C cannot be empty when Option D is provided';
  }

  if (!item.correct_option) {
    return item.parseError || 'No answer found';
  }

  const optMap: Record<OptionKey, string> = { A: a, B: b, C: c, D: d };
  if (!optMap[item.correct_option]) {
    return `Answer ${item.correct_option} is not one of the options`;
  }

  return null;
}

export function toQuestionDraft(item: PreviewQuestionItem): QuestionDraft {
  const isTF = item.question_type === 'true_false';
  return {
    question_text: item.question_text.trim(),
    option_a: isTF ? 'True' : item.option_a.trim(),
    option_b: isTF ? 'False' : item.option_b.trim(),
    option_c: isTF ? '' : item.option_c.trim(),
    option_d: isTF ? '' : item.option_d.trim(),
    correct_option: item.correct_option ?? 'A',
    explanation: item.explanation.trim(),
  };
}

function cleanInlineExplanation(rawRest: string): string {
  const trimmed = rawRest.trim();
  if (!trimmed) return '';
  return trimmed.replace(/^[:=-]\s*/, '').trim();
}

function parseDelimitedRows(raw: string, delimiter: ',' | '\t'): string[][] {
  const text = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (ch === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' && !inQuotes) {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) {
    rows.push(row);
  }

  return rows;
}

function resolveMcqAnswerFromRaw(
  rawAnswer: string,
  options: Record<OptionKey, string>
): { correct: OptionKey | null; inlineExplanation: string; error: string | null } {
  const trimmed = rawAnswer.trim();
  if (!trimmed) {
    return { correct: null, inlineExplanation: '', error: 'No answer found' };
  }

  const lower = trimmed.toLowerCase();
  const keys: OptionKey[] = ['A', 'B', 'C', 'D'];

  // 1. Exact full-text match against any non-empty option
  for (const k of keys) {
    const optVal = options[k].trim();
    if (optVal && optVal.toLowerCase() === lower) {
      return { correct: k, inlineExplanation: '', error: null };
    }
  }

  // 2. True/False text or T/F when options are True/False
  if (isTrueFalseValues(options.A, options.B, options.C, options.D)) {
    const tfMatch = trimmed.match(/^([^\s,;:()[\]-]+)(.*)$/);
    if (tfMatch) {
      const token = tfMatch[1].replace(/[).:]+$/, '').toLowerCase();
      if (token === 'true' || token === 't' || token === 'a') {
        return {
          correct: 'A',
          inlineExplanation: cleanInlineExplanation(tfMatch[2]),
          error: null,
        };
      }
      if (token === 'false' || token === 'f' || token === 'b') {
        return {
          correct: 'B',
          inlineExplanation: cleanInlineExplanation(tfMatch[2]),
          error: null,
        };
      }
    }
  }

  // 3. First token as option letter (e.g. "B", "b)", "B (L4-S2)")
  const tokenMatch = trimmed.match(/^([^\s,;()[\]-]+)(.*)$/);
  if (tokenMatch) {
    const rawToken = tokenMatch[1];
    const rest = tokenMatch[2] ?? '';
    const letterMatch = rawToken.match(/^([A-Za-z])[).:]?$/);
    if (letterMatch) {
      const letter = letterMatch[1].toUpperCase();
      if (
        (letter === 'A' || letter === 'B' || letter === 'C' || letter === 'D') &&
        options[letter].trim()
      ) {
        const cleanedRest = cleanInlineExplanation(rest);
        const inlineExp =
          cleanedRest.toLowerCase() === options[letter].trim().toLowerCase()
            ? ''
            : cleanedRest;
        return { correct: letter, inlineExplanation: inlineExp, error: null };
      }
      return {
        correct: null,
        inlineExplanation: cleanInlineExplanation(rest),
        error: `Answer ${letter} is not one of the options`,
      };
    }
  }

  // 4. Prefix full-text match followed by note/parens, e.g. "Femur (longest bone)"
  for (const k of keys) {
    const optVal = options[k].trim();
    if (!optVal) continue;
    if (lower.startsWith(optVal.toLowerCase())) {
      const after = trimmed.slice(optVal.length);
      if (/^[\s(\[:=-]/.test(after)) {
        return {
          correct: k,
          inlineExplanation: cleanInlineExplanation(after),
          error: null,
        };
      }
    }
  }

  return {
    correct: null,
    inlineExplanation: '',
    error: `Answer "${trimmed}" is not one of the options`,
  };
}

function parseDelimitedQuestions(raw: string, delimiter: ',' | '\t'): ParseResult {
  const rows = parseDelimitedRows(raw, delimiter);
  if (rows.length === 0) {
    return { items: [], totalDetected: 0 };
  }

  let dataRows = rows;
  const first = rows[0];
  if (
    first.length >= 6 &&
    first[0].toLowerCase().includes('question') &&
    (first[5].toLowerCase().includes('correct') || first[5].toLowerCase().includes('answer'))
  ) {
    dataRows = rows.slice(1);
  }

  const items: PreviewQuestionItem[] = dataRows.map((cols) => {
    const question_text = (cols[0] ?? '').trim();
    const rawA = (cols[1] ?? '').trim();
    const rawB = (cols[2] ?? '').trim();
    const rawC = (cols[3] ?? '').trim();
    const rawD = (cols[4] ?? '').trim();
    const rawAns = (cols[5] ?? '').trim();
    const rawExp = (cols[6] ?? '').trim();

    const isNoOptsTF =
      !rawA &&
      !rawB &&
      !rawC &&
      !rawD &&
      /^(true|false|t|f)\b/i.test(rawAns);

    if (isNoOptsTF || isTrueFalseValues(rawA, rawB, rawC, rawD)) {
      const m = rawAns.match(/^([^\s,;:()[\]-]+)(.*)$/);
      const word = m ? m[1].replace(/[).:]+$/, '').toLowerCase() : '';
      const inlineExp = m ? cleanInlineExplanation(m[2]) : '';
      let correct: OptionKey | null = null;
      let parseError: string | null = null;
      if (word === 'true' || word === 't' || word === 'a') {
        correct = 'A';
      } else if (word === 'false' || word === 'f' || word === 'b') {
        correct = 'B';
      } else if (!rawAns) {
        parseError = 'No answer found';
      } else {
        parseError = `Answer ${m ? m[1] : rawAns} is not valid for True/False`;
      }

      return {
        id: createPreviewItemId(),
        question_type: 'true_false',
        question_text,
        option_a: 'True',
        option_b: 'False',
        option_c: '',
        option_d: '',
        correct_option: correct,
        explanation: [inlineExp, rawExp].filter(Boolean).join(' ').trim(),
        parseError,
      };
    }

    const optMap: Record<OptionKey, string> = {
      A: rawA,
      B: rawB,
      C: rawC,
      D: rawD,
    };
    const resolved = resolveMcqAnswerFromRaw(rawAns, optMap);

    let parseError = resolved.error;
    if (!question_text) {
      parseError = 'Missing question text';
    } else if (!rawA || !rawB) {
      parseError = 'Multiple choice questions require at least Options A and B';
    } else if (!rawC && rawD) {
      parseError = 'Option C cannot be empty when Option D is provided';
    }

    return {
      id: createPreviewItemId(),
      question_type: 'multiple_choice',
      question_text,
      option_a: rawA,
      option_b: rawB,
      option_c: rawC,
      option_d: rawD,
      correct_option: resolved.correct,
      explanation: [resolved.inlineExplanation, rawExp].filter(Boolean).join(' ').trim(),
      parseError,
    };
  });

  return { items, totalDetected: dataRows.length };
}

// Matches "1)", "2.", "10:", "Q1)", "Question 2:" at start of line.
// Rejects decimals ("10.5") or times ("12:30") because "." or ":" cannot be followed by a digit.
const NUMBERED_Q_REGEX = /^\s*(?:Q(?:uestion)?\s*)?\d+\s*(?:\)|[.:](?=\s|$|[^\d\s]))\s*(.*)$/i;
const UNNUMBERED_Q_PREFIX_REGEX = /^\s*Q(?:uestion)?\s*[:.)]\s+/i;
const OPTION_LINE_REGEX = /^\s*(?:\(([A-Da-d])\)\s*|([A-Da-d])[):]\s*|([A-Da-d])\.\s+)(.*)$/;
const ANSWER_LINE_REGEX = /^\s*(?:correct\s+answer|correct_option|correct|answer|ans|and|key)\s*[:=-]\s*(.*)$/i;
const EXPLANATION_LINE_REGEX = /^\s*(?:explanation|explain|exp|note|reason)\s*[:=-]\s*(.*)$/i;

function splitTextIntoQuestionBlocks(normalized: string): string[][] {
  const rawLines = normalized.split('\n');
  const hasNumberedQuestions = rawLines.some((line) => NUMBERED_Q_REGEX.test(line));

  if (hasNumberedQuestions) {
    const blocks: string[][] = [];
    let currentBlock: string[] = [];

    for (const rawLine of rawLines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      const numMatch = rawLine.match(NUMBERED_Q_REGEX);
      if (numMatch) {
        if (currentBlock.length > 0) {
          blocks.push(currentBlock);
        }
        currentBlock = [];
        const remainder = numMatch[1].trim();
        if (remainder) {
          currentBlock.push(remainder);
        }
      } else {
        currentBlock.push(trimmed);
      }
    }

    if (currentBlock.length > 0) {
      blocks.push(currentBlock);
    }

    return blocks;
  }

  // Fallback for unnumbered blocks (e.g., Q: ... separated by blank lines)
  return normalized
    .split(/\n\s*\n+/)
    .map((b) =>
      b
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
    )
    .filter((lines) => lines.length > 0);
}

export function parsePastedTextQuestions(rawText: string): ParseResult {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) {
    return { items: [], totalDetected: 0 };
  }

  const firstLine = normalized.split('\n')[0] ?? '';
  if (firstLine.split('\t').length >= 6) {
    return parseDelimitedQuestions(normalized, '\t');
  }
  if (
    firstLine.toLowerCase().startsWith('question_text,') ||
    firstLine.toLowerCase().startsWith('question,')
  ) {
    return parseDelimitedQuestions(normalized, ',');
  }

  const blocks = splitTextIntoQuestionBlocks(normalized);

  const items: PreviewQuestionItem[] = blocks.map((lines) => {
    const questionLines: string[] = [];
    const options: Record<OptionKey, string> = { A: '', B: '', C: '', D: '' };
    let hasAnyOption = false;
    let rawAnswerValue: string | null = null;
    let explicitExplanation = '';
    let readingExplanation = false;

    for (const line of lines) {
      const expMatch = line.match(EXPLANATION_LINE_REGEX);
      if (expMatch) {
        readingExplanation = true;
        explicitExplanation = expMatch[1].trim();
        continue;
      }

      const ansMatch = line.match(ANSWER_LINE_REGEX);
      if (ansMatch) {
        readingExplanation = false;
        rawAnswerValue = ansMatch[1].trim();
        continue;
      }

      const optMatch = line.match(OPTION_LINE_REGEX);
      if (optMatch) {
        readingExplanation = false;
        const letter = (optMatch[1] || optMatch[2] || optMatch[3]).toUpperCase() as OptionKey;
        options[letter] = (optMatch[4] ?? '').trim();
        hasAnyOption = true;
        continue;
      }

      if (readingExplanation) {
        explicitExplanation = explicitExplanation ? `${explicitExplanation} ${line}` : line;
      } else {
        const cleaned =
          questionLines.length === 0 ? line.replace(UNNUMBERED_Q_PREFIX_REGEX, '').trim() : line;
        if (cleaned) {
          questionLines.push(cleaned);
        }
      }
    }

    const question_text = questionLines.join(' ').trim();

    // Case 1: No options provided -> True/False
    if (!hasAnyOption) {
      let correct: OptionKey | null = null;
      let inlineExplanation = '';
      let parseError: string | null = null;

      if (!question_text) {
        parseError = 'Missing question text';
      } else if (rawAnswerValue === null || rawAnswerValue === '') {
        parseError = 'No answer found';
      } else {
        const m = rawAnswerValue.match(/^([^\s,;:()[\]-]+)(.*)$/);
        const rawFirst = m ? m[1] : rawAnswerValue;
        const word = rawFirst.replace(/[).:]+$/, '').toLowerCase();
        inlineExplanation = m ? cleanInlineExplanation(m[2]) : '';

        if (word === 'true' || word === 't') {
          correct = 'A';
        } else if (word === 'false' || word === 'f') {
          correct = 'B';
        } else {
          parseError = `Answer "${rawFirst}" is not valid for True/False (expected True, False, T, or F)`;
        }
      }

      return {
        id: createPreviewItemId(),
        question_type: 'true_false',
        question_text,
        option_a: 'True',
        option_b: 'False',
        option_c: '',
        option_d: '',
        correct_option: correct,
        explanation: [inlineExplanation, explicitExplanation].filter(Boolean).join(' ').trim(),
        parseError,
      };
    }

    // Case 2: Options provided -> Multiple choice (or explicit True/False options)
    const isExplicitTF = isTrueFalseValues(options.A, options.B, options.C, options.D);
    const resolved =
      rawAnswerValue === null
        ? { correct: null, inlineExplanation: '', error: 'No answer found' }
        : resolveMcqAnswerFromRaw(rawAnswerValue, options);

    let parseError = resolved.error;
    if (!question_text) {
      parseError = 'Missing question text';
    } else if (!options.A || !options.B) {
      const providedCount = (['A', 'B', 'C', 'D'] as OptionKey[]).filter(
        (k) => Boolean(options[k])
      ).length;
      parseError =
        providedCount < 2
          ? 'At least 2 options (A and B) are required for multiple choice'
          : 'Options A and B cannot be empty';
    } else if (!options.C && options.D) {
      parseError = 'Option C cannot be empty when Option D is provided';
    }

    return {
      id: createPreviewItemId(),
      question_type: isExplicitTF ? 'true_false' : 'multiple_choice',
      question_text,
      option_a: isExplicitTF ? 'True' : options.A,
      option_b: isExplicitTF ? 'False' : options.B,
      option_c: isExplicitTF ? '' : options.C,
      option_d: isExplicitTF ? '' : options.D,
      correct_option: resolved.correct,
      explanation: [resolved.inlineExplanation, explicitExplanation].filter(Boolean).join(' ').trim(),
      parseError,
    };
  });

  return { items, totalDetected: blocks.length };
}

export function parseQuestionsInput(raw: string): ParseResult {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) {
    return { items: [], totalDetected: 0 };
  }

  const firstLine = normalized.split('\n')[0] ?? '';
  if (firstLine.split('\t').length >= 6) {
    return parseDelimitedQuestions(normalized, '\t');
  }

  if (
    firstLine.toLowerCase().startsWith('question_text,') ||
    firstLine.toLowerCase().startsWith('question,')
  ) {
    return parseDelimitedQuestions(normalized, ',');
  }

  const lines = normalized.split('\n');
  const hasBlockMarkers = lines.some(
    (line) =>
      ANSWER_LINE_REGEX.test(line) ||
      NUMBERED_Q_REGEX.test(line) ||
      OPTION_LINE_REGEX.test(line)
  );

  if (!hasBlockMarkers) {
    const csvCandidate = parseDelimitedRows(normalized, ',');
    if (csvCandidate.length > 0 && csvCandidate[0].length >= 6) {
      return parseDelimitedQuestions(normalized, ',');
    }
  }

  return parsePastedTextQuestions(normalized);
}
