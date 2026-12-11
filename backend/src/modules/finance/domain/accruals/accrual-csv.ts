/** Строка выгрузки: то, что видно в реестре, и расчёт — если разрешены основания. */
export interface CsvAccrual {
  readonly accrualMonth: string;
  readonly employeeName: string;
  readonly projectName: string | null;
  readonly kind: string;
  readonly status: string;
  readonly amount: string | null;
  readonly currency: string;
  readonly amountKzt: string | null;
  readonly blockerCode: string | null;
  readonly calculation: {
    readonly quantity: string | null;
    readonly unitRate: string | null;
    readonly factor: string | null;
    readonly workingDays: number | null;
    readonly monthWorkingDays: number | null;
    readonly formulaVersion: string | null;
    readonly basisConfirmedAt: string | null;
  } | null;
}

/** Метка UTF-8: без неё Excel открывает файл в кодировке Windows. */
const BOM = '\uFEFF';

const BASE = [
  'Месяц',
  'Сотрудник',
  'Проект',
  'Вид',
  'Статус',
  'Сумма',
  'Валюта',
  'Сумма, KZT',
  'Причина уточнения',
] as const;
const BASIS = [
  'Количество',
  'Тариф',
  'Доля месяца',
  'Рабочих дней',
  'Рабочих дней в месяце',
  'Версия формулы',
  'Основание подтверждено',
] as const;

/**
 * Ячейка CSV для Excel: разделитель «;», кавычки удваиваются. Текст, который Excel принял бы
 * за формулу (=, +, -, @ в начале), экранируется апострофом — кроме чисел со знаком.
 */
function cell(value: string | number | null): string {
  if (value === null) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text))
    text = `'${text}`;
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Реестр начислений в CSV (ТЗ финансов §3, P1): UTF-8 с BOM и «;» — так файл открывается
 * в Excel с русской локалью. Суммы — точкой, без пересчёта.
 */
export function accrualsCsv(
  rows: readonly CsvAccrual[],
  {
    basis,
    label,
  }: {
    basis: boolean;
    /** Русская подпись значения справочника */
    label: (
      name: 'accrualKind' | 'accrualStatus' | 'accrualBlocker',
      code: string,
    ) => string;
  },
): string {
  const header = basis ? [...BASE, ...BASIS] : [...BASE];
  const lines = rows.map((row) => {
    const base = [
      row.accrualMonth.slice(0, 7),
      row.employeeName,
      row.projectName,
      label('accrualKind', row.kind),
      label('accrualStatus', row.status),
      row.amount,
      row.currency,
      row.amountKzt,
      row.blockerCode && label('accrualBlocker', row.blockerCode),
    ];
    const c = row.calculation;
    const extra = basis
      ? [
          c?.quantity ?? null,
          c?.unitRate ?? null,
          c?.factor ?? null,
          c?.workingDays ?? null,
          c?.monthWorkingDays ?? null,
          c?.formulaVersion ?? null,
          c?.basisConfirmedAt ?? null,
        ]
      : [];
    return [...base, ...extra].map(cell).join(';');
  });
  return `${BOM}${[header.join(';'), ...lines].join('\r\n')}\r\n`;
}
