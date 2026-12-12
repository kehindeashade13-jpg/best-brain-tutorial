import type { OptionKey, QuestionDraft } from '../types/database';

export interface ParseResult {
  questions: QuestionDraft[];
  errors: string[];
}

function parseCsvRow(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    const next = line[i + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

function normalizeOptionKey(raw: string): OptionKey | null {
  const clean = raw.trim().toUpperCase().replace(/[^A-D]/g, '');
  if (clean === 'A' || clean === 'B' || clean === 'C' || clean === 'D') {
    return clean;
  }
  return null;
}

export function parseCsvQuestions(rawCsv: string): ParseResult {
  const lines = rawCsv
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { questions: [], errors: ['CSV input is empty.'] };
  }

  const questions: QuestionDraft[] = [];
  const errors: string[] = [];

  lines.forEach((line, index) => {
    const cols = parseCsvRow(line);
    // Skip header row if detected
    if (
      index === 0 &&
      cols.length >= 6 &&
      cols[0].toLowerCase().includes('question') &&
      cols[5].toLowerCase().includes('correct')
    ) {
      return;
    }

    if (cols.length < 6) {
      errors.push(`Row ${index + 1}: Expected at least 6 columns (question, A, B, C, D, correct_option).`);
      return;
    }

    const [question_text, option_a, option_b, option_c, option_d, correctRaw, explanation = ''] = cols;
    const correct_option = normalizeOptionKey(correctRaw);

    if (!question_text || !option_a || !option_b || !option_c || !option_d) {
      errors.push(`Row ${index + 1}: Question text and all four options are required.`);
      return;
    }

    if (!correct_option) {
      errors.push(`Row ${index + 1}: Correct option "${correctRaw}" must be A, B, C, or D.`);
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

  return { questions, errors };
}

export function parsePastedTextQuestions(rawText: string): ParseResult {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) {
    return { questions: [], errors: ['Pasted text is empty.'] };
  }

  // Split blocks separated by one or more blank lines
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

    let questionLines: string[] = [];
    const options: Partial<Record<OptionKey, string>> = {};
    let correct: OptionKey | null = null;
    let explanation = '';
    let readingExplanation = false;

    for (const line of lines) {
      const optMatch = line.match(/^(?:\(?([A-Da-d])[).:\]]\s+)(.+)$/);
      const ansMatch = line.match(/^(?:answer|ans|correct|key)\s*[:=-]\s*(.+)$/i);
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
        // Strip leading question numbering e.g. "1. " or "Q1: "
        const cleaned = questionLines.length === 0 ? line.replace(/^(?:Q?\d+[.):\s-]+)\s*/i, '') : line;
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

  return { questions, errors };
}
