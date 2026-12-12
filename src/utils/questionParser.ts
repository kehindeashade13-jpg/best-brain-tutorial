import type { OptionKey, QuestionDraft } from '../types/database';

export interface ParseResult {
  questions: QuestionDraft[];
  errors: string[];
  totalRows: number;
}

export const SAMPLE_CSV_CONTENT = [
  'question_text,option_a,option_b,option_c,option_d,correct_option,explanation',
  '"Which data structure operates on the Last-In, First-Out (LIFO) principle?",Queue,Stack,Linked List,Binary Tree,B,"A stack removes the most recently inserted element first."',
  '"What is the time complexity of binary search on a sorted array of n elements?",O(n),O(n log n),O(log n),O(1),C,"Binary search halves the remaining search space on each comparison."',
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

function normalizeOptionKey(raw: string): OptionKey | null {
  const clean = raw.trim().toUpperCase().replace(/[^A-D]/g, '');
  if (clean === 'A' || clean === 'B' || clean === 'C' || clean === 'D') {
    return clean;
  }
  return null;
}

function parseDelimitedQuestions(raw: string, delimiter: ',' | '\t'): ParseResult {
  const rows = parseDelimitedRows(raw, delimiter);
  if (rows.length === 0) {
    return { questions: [], errors: ['Input is empty.'], totalRows: 0 };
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

  if (dataRows.length === 0) {
    return {
      questions: [],
      errors: ['Header row found, but no question rows were provided below it.'],
      totalRows: 0,
    };
  }

  const questions: QuestionDraft[] = [];
  const errors: string[] = [];

  dataRows.forEach((cols, idx) => {
    const rowNum = idx + 1;
    if (cols.length < 6) {
      errors.push(
        `Row ${rowNum}: Expected at least 6 columns (question_text, option_a, option_b, option_c, option_d, correct_option).`
      );
      return;
    }

    const [
      question_text,
      option_a,
      option_b,
      option_c,
      option_d,
      correctRaw,
      explanation = '',
    ] = cols;
    const correct_option = normalizeOptionKey(correctRaw);

    if (!question_text || !option_a || !option_b || !option_c || !option_d) {
      errors.push(`Row ${rowNum}: Question text and all four options (A–D) are required.`);
      return;
    }

    if (!correct_option) {
      errors.push(`Row ${rowNum}: correct_option "${correctRaw}" must be A, B, C, or D.`);
      return;
    }

    questions.push({
      question_text,
      option_a,
      option_b,
      option_c,
      option_d,
      correct_option,
      explanation,
    });
  });

  return { questions, errors, totalRows: dataRows.length };
}

export function parseCsvQuestions(rawCsv: string): ParseResult {
  return parseDelimitedQuestions(rawCsv, ',');
}

export function parsePastedTextQuestions(rawText: string): ParseResult {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) {
    return { questions: [], errors: ['Pasted text is empty.'], totalRows: 0 };
  }

  // Auto-detect tab-separated spreadsheet paste
  const firstLine = normalized.split('\n')[0] ?? '';
  if (firstLine.split('\t').length >= 6) {
    return parseDelimitedQuestions(normalized, '\t');
  }

  // Auto-detect CSV pasted directly into text mode
  if (
    firstLine.toLowerCase().startsWith('question_text,') ||
    firstLine.toLowerCase().startsWith('question,')
  ) {
    return parseDelimitedQuestions(normalized, ',');
  }

  const blocks = normalized
    .split(/\n\s*\n+/)
    .map((b) => b.trim())
    .filter(Boolean);

  const questions: QuestionDraft[] = [];
  const errors: string[] = [];

  blocks.forEach((block, idx) => {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const questionLines: string[] = [];
    const options: Partial<Record<OptionKey, string>> = {};
    let correct: OptionKey | null = null;
    let explanation = '';
    let readingExplanation = false;

    for (const line of lines) {
      const optMatch = line.match(/^(?:\(?([A-Da-d])[).:\]]\s+)(.+)$/);
      const ansMatch = line.match(/^(?:answer|ans|correct|correct_option|key)\s*[:=-]\s*(.+)$/i);
      const expMatch = line.match(/^(?:explanation|exp|note|reason)\s*[:=-]\s*(.*)$/i);

      if (expMatch) {
        readingExplanation = true;
        explanation = expMatch[1].trim();
        continue;
      }

      if (ansMatch) {
        readingExplanation = false;
        correct = normalizeOptionKey(ansMatch[1]);
        continue;
      }

      if (optMatch) {
        readingExplanation = false;
        const key = optMatch[1].toUpperCase() as OptionKey;
        options[key] = optMatch[2].trim();
        continue;
      }

      if (readingExplanation) {
        explanation = explanation ? `${explanation} ${line}` : line;
      } else {
        const cleaned =
          questionLines.length === 0 ? line.replace(/^(?:Q?\d+[.):\s-]+)\s*/i, '') : line;
        questionLines.push(cleaned);
      }
    }

    const question_text = questionLines.join(' ').trim();
    if (!question_text) {
      errors.push(`Block ${idx + 1}: Missing question text.`);
      return;
    }

    if (!options.A || !options.B || !options.C || !options.D) {
      errors.push(`Block ${idx + 1}: Missing one or more options (A, B, C, D).`);
      return;
    }

    if (!correct) {
      errors.push(`Block ${idx + 1}: Missing or invalid Answer (expected e.g. "Answer: B").`);
      return;
    }

    questions.push({
      question_text,
      option_a: options.A,
      option_b: options.B,
      option_c: options.C,
      option_d: options.D,
      correct_option: correct,
      explanation: explanation.trim(),
    });
  });

  return { questions, errors, totalRows: blocks.length };
}
