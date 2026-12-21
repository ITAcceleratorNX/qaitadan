import { render, screen } from '@testing-library/react';
import { Issues } from './Issues';
import type { PayrollIssue } from './api';

const issue = (employeeName: string, code = 'QUALITY_DECISION_MISSING') =>
  ({
    code,
    status: 'NEEDS_CLARIFICATION',
    action: 'EDIT_QUALITY',
    projectId: 'p-1',
    projectName: 'Проект А',
    employeeId: employeeName,
    employeeName,
  }) as PayrollIssue;

describe('пропуски расчёта', () => {
  it('одна строка на причину и проект, с проектом и людьми', () => {
    render(
      <Issues
        title="Проверка данных"
        issues={[issue('Андрей'), issue('Оксана'), issue('Андрей')]}
      />,
    );
    expect(
      screen.getByText('Проверка данных: требуют уточнения — 1'),
    ).toBeInTheDocument();
    expect(screen.getByText(/— Проект А/)).toBeInTheDocument();
    expect(screen.getByText('Андрей, Оксана')).toBeInTheDocument();
  });
});
