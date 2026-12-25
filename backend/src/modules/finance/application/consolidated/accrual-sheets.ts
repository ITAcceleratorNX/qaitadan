import type { XlsxSheet, XlsxValue } from '../../../../platform/files/xlsx';
import type { PayRow, PayTotals } from '../../domain/consolidated-report';
import { date, filters, money, named, ru, text } from '../adwave-report-export';
import {
  ACCRUAL_STATE_LABELS,
  CARRY_LABELS,
  STATE_LABELS,
  STATEMENT_LABELS,
} from '../adwave-report-labels';
import type {
  ConsolidatedAccruals,
  ConsolidatedAccrualsOrder,
  ConsolidatedAccrualsQuery,
} from './consolidated-accruals';
import {
  conflictLabel,
  kindLabel,
  payIssueLabel,
  RECIPIENT_LABELS,
  SECTION_LABELS,
} from './consolidated-labels';

type Data = Awaited<ReturnType<ConsolidatedAccruals['exportData']>>;

const SORT_LABELS = {
  employee: 'получатель',
  salary: 'оклад',
  variable: 'переменная часть',
  adjustments: 'поправки',
  incoming: 'входящий остаток',
  future: 'будущий остаток',
  payable: 'к выплате',
} as const;
const AMOUNTS = [
  money('Оклад, ₸'),
  money('Переменная часть, ₸'),
  money('Поправки, ₸'),
  money('Входящий остаток, ₸'),
  money('К выплате, ₸'),
  money('Будущий остаток (справочно), ₸'),
  money('Начисления по проекту, ₸'),
];

/** Листы начислений: «Свод», «Начисления», «Партнёры», «Расшифровка», «Требует уточнения». */
export function accrualSheets(
  data: Data,
  query: ConsolidatedAccrualsQuery & ConsolidatedAccrualsOrder,
  created: string,
): XlsxSheet[] {
  const of = (type: PayRow['recipientType']) =>
    data.rows.filter((r) => r.recipientType === type);
  const partners = of('PARTNER');
  return [
    summarySheet(data, query, created),
    rowsSheet('Начисления', data, of('EMPLOYEE')),
    ...(partners.length ? [rowsSheet('Партнёры', data, partners)] : []),
    ...detailsSheet(data),
    ...problemsSheet(data),
  ];
}

const nameOf = ({ head }: Data, id: string | null) =>
  head.directions.find((d) => d.id === id)?.name ?? null;

function summarySheet(
  data: Data,
  query: ConsolidatedAccrualsQuery & ConsolidatedAccrualsOrder,
  created: string,
): XlsxSheet {
  const { head } = data;
  const values = (
    group: string,
    direction: string,
    t: PayTotals,
  ): XlsxValue[] => [
    group,
    direction,
    t.recipients,
    t.incomplete,
    t.salary.value,
    t.variable.value,
    t.adjustments.value,
    t.incoming.value,
    t.payable.value,
    t.future.value,
    t.projectAmount.value,
    `${String(t.payable.included)} из ${String(t.payable.total)}`,
  ];
  return {
    name: 'Свод',
    title: [
      `${head.directions.map((d) => d.name).join(' и ')}: начисления за ${head.month.slice(5, 7)}.${head.month.slice(0, 4)}`,
      'Правило отбора: расчётный месяц. Сотрудник — одна строка, общий оклад — один раз',
      `Фильтры: ${filters([
        [
          'направление',
          query.directionId ? (head.directions[0]?.name ?? null) : null,
        ],
        ['получатель', named(head.recipients, query.employeeId)],
        ['проект', named(head.projects, query.projectId)],
        [
          'тип',
          query.recipientType ? RECIPIENT_LABELS[query.recipientType] : null,
        ],
        ['статус', query.status ? ACCRUAL_STATE_LABELS[query.status] : null],
      ])}`,
      `Сортировка: ${SORT_LABELS[query.sort]}, ${query.order === 'asc' ? 'по возрастанию' : 'по убыванию'}`,
      `Версия ${head.version} · сформировано ${created} (Алматы) · ${STATE_LABELS[head.state]}`,
      ...head.directions.map(
        (d) =>
          `${d.name}: ${
            d.statement
              ? `ведомость — ${STATEMENT_LABELS[d.statement.status] ?? d.statement.status}, версия ${String(d.statement.revision)}`
              : 'ведомости нет'
          }`,
      ),
      ...(head.preliminary
        ? ['Предварительно: не все ведомости утверждены']
        : []),
      ...(head.statementMissing
        ? ['Общей суммы к выплате нет: сформированы не все ведомости']
        : []),
      ...(head.conflicts
        ? [
            `Итог к выплате неполный: конфликт оклада у ${String(head.conflicts)}, причины — на листе «Требует уточнения»`,
          ]
        : []),
      ...(head.byProject
        ? [
            'Выбран проект: общий оклад, поправки без проекта и выплата сотрудника не показаны',
          ]
        : []),
    ],
    columns: [
      text('Получатели', 16),
      text('Направление', 20),
      { header: 'Количество', type: 'number', width: 12 },
      { header: 'Требуют уточнения', type: 'number', width: 18 },
      ...AMOUNTS,
      text('Охват выплаты', 16),
    ],
    rows: (
      [
        ['Сотрудники', head.employees],
        ['Партнёры', head.partners],
      ] as const
    ).flatMap(([label, group]) => [
      ...(group.total ? [values(label, 'Оба направления', group.total)] : []),
      ...group.directions.map((d) =>
        values(label, nameOf(data, d.directionId) ?? '', d),
      ),
    ]),
  };
}

function rowsSheet(
  name: string,
  data: Data,
  rows: readonly PayRow[],
): XlsxSheet {
  return {
    name,
    columns: [
      text('Получатель', 30),
      text('ID получателя', 38),
      text('Статус', 20),
      ...AMOUNTS,
      ...data.head.directions.flatMap((d) => [
        money(`${d.name}: к выплате, ₸`),
        text(`${d.name}: оклад`, 22),
      ]),
      text('Проекты', 40),
    ],
    rows: rows.map((r): XlsxValue[] => [
      r.employeeName,
      r.employeeId,
      ACCRUAL_STATE_LABELS[r.state],
      r.salary,
      r.variable,
      r.adjustments,
      r.incoming,
      r.payable,
      r.future,
      r.projectAmount,
      ...data.head.directions.flatMap(({ id }) => {
        const own = r.directions.find((d) => d.directionId === id);
        const place = {
          HERE: 'Учтён здесь',
          ELSEWHERE: 'Учтён отдельно',
          UNDECIDED: 'Не определён',
          NONE: null,
        } as const;
        return [own?.payable ?? null, own ? place[own.salaryPlace] : null];
      }),
      r.projects.map((p) => p.name).join(', '),
    ]),
  };
}

function detailsSheet(data: Data): XlsxSheet[] {
  if (data.details.length === 0) return [];
  return [
    {
      name: 'Расшифровка',
      columns: [
        text('Направление', 18),
        text('Тип', 12),
        text('Получатель', 30),
        text('ID получателя', 38),
        text('Раздел', 28),
        text('Вид', 24),
        text('Проект', 30),
        text('ID периода', 38),
        text('Роль', 22),
        date('Месяц работы'),
        money('Сумма, ₸'),
        text('Точная сумма до округления', 28),
        text('Перенос: из месяца', 20),
        text('Перенос: состояние', 40),
        text('ID начисления', 38),
        text('Ключ источника', 60),
      ],
      rows: data.details.map(({ row, line }) => [
        nameOf(data, line.directionId),
        RECIPIENT_LABELS[line.recipientType],
        row.employeeName,
        line.employeeId,
        SECTION_LABELS[line.section],
        kindLabel(line.kind),
        line.projectName,
        line.projectPeriodId,
        line.roleName,
        line.workMonth,
        line.amount,
        line.amount,
        line.carry ? ru(line.carry.sourceMonth).slice(3) : null,
        line.carry ? CARRY_LABELS[line.carry.state] : null,
        line.accrualId,
        line.key,
      ]),
    },
  ];
}

function problemsSheet(data: Data): XlsxSheet[] {
  const { head } = data;
  const rows = data.rows.flatMap((r): XlsxValue[][] => [
    ...r.conflicts.map((code) => {
      const label = conflictLabel(code);
      return [
        null,
        r.employeeName,
        r.employeeId,
        label.text,
        label.fix,
        `/team/employees/${r.employeeId}`,
      ];
    }),
    ...r.issues.map(({ directionId, code }) => {
      const kind = head.directions.find((d) => d.id === directionId)?.kind;
      const label = payIssueLabel(kind, code);
      return [
        nameOf(data, directionId),
        r.employeeName,
        r.employeeId,
        label.text,
        label.fix,
        `/team/employees/${r.employeeId}`,
      ];
    }),
  ]);
  if (rows.length === 0) return [];
  return [
    {
      name: 'Требует уточнения',
      columns: [
        text('Направление', 18),
        text('Получатель', 30),
        text('ID получателя', 38),
        text('Причина', 60),
        text('Где исправить', 50),
        text('Страница в CRM', 48),
      ],
      rows,
    },
  ];
}
