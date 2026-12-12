import type { AdminSubmissionRow } from '../types/database';

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportSubmissionsToCsv(
  examTitle: string,
  courseCode: string,
  passMark: number,
  submissions: AdminSubmissionRow[]
): void {
  const headers = [
    'Student Name',
    'Matric Number',
    'Email',
    'Status',
    'Score (%)',
    'Correct',
    'Total Questions',
    'Pass / Fail',
    'Results Released',
    'Tab Switches',
    'Started At',
    'Submitted At',
  ];

  const rows = submissions.map((row) => {
    const passed =
      row.status === 'submitted' && row.score !== null
        ? row.score >= passMark
          ? 'Passed'
          : 'Failed'
        : 'Pending';

    return [
      row.full_name,
      row.matric_number,
      row.email,
      row.status === 'submitted' ? 'Submitted' : 'In Progress',
      row.score !== null ? row.score.toFixed(2) : '',
      row.correct_count ?? '',
      row.total_questions ?? '',
      passed,
      row.results_released ? 'Yes' : 'No',
      row.tab_switch_count,
      row.started_at ? new Date(row.started_at).toISOString() : '',
      row.submitted_at ? new Date(row.submitted_at).toISOString() : '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const csvContent = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeCode = courseCode.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeTitle = examTitle.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);

  link.href = url;
  link.setAttribute('download', `BEST_BRAIN_TUTORIAL_${safeCode}_${safeTitle}_results.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
