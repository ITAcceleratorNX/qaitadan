import { Injectable } from '@nestjs/common';
import type { AccessContext } from '../../../access/policy';
import {
  buildXlsx,
  type XlsxColumn,
  type XlsxSheet,
  type XlsxValue,
} from '../../../platform/files/xlsx';
import { MoneyDecimal } from '../../../platform/money/money';
import { Clock } from '../../../platform/time/clock';
import { toTenge } from '../domain/adwave-payroll';
import {
  PLAN_METRICS,
  PROJECT_METRICS,
  reasonsFor,
  type PlanMetric,
} from '../domain/adwave-report';
import {
  AdwaveAccrualReport,
  type AccrualReportOrder,
  type AccrualReportQuery,
} from './adwave-accrual-report';
import {
  AdwaveProjectReport,
  type ProjectReportOrder,
  type ProjectReportQuery,
} from './adwave-project-report';
import {
  ACCRUAL_STATE_LABELS,
  CARRY_LABELS,
  METRIC_LABELS,
  STATEMENT_LABELS,
  STATE_LABELS,
  reasonLabel,
} from './adwave-report-labels';

type Projects = Awaited<ReturnType<AdwaveProjectReport['exportData']>>;
type Accruals = Awaited<ReturnType<AdwaveAccrualReport['exportData']>>;

export const text = (header: string, width = 16): XlsxColumn => ({
  header,
  type: 'text',
  width,
});
export const money = (header: string): XlsxColumn => ({
  header,
  type: 'money',
});
export const date = (header: string): XlsxColumn => ({
  header,
  type: 'date',
  width: 12,
});
export const ru = (value: string) => value.split('-').reverse().join('.');

/**
 * Книга отчёта AdWave (ТЗ 2.7 §6): вся выборка активной вкладки в сортировке экрана. Права,
 * версия и свежесть проверяются заново при каждом скачивании — до сборки файла.
 */
@Injectable()
export class AdwaveReportExport {
  constructor(
    private readonly projects: AdwaveProjectReport,
    private readonly accruals: AdwaveAccrualReport,
    private readonly clock: Clock,
  ) {}

  async projectsXlsx(
    access: AccessContext,
    query: ProjectReportQuery & ProjectReportOrder & { version: string },
  ) {
    const data = await this.projects.exportData(access, query);
    return {
      content: buildXlsx(projectSheets(data, query, madeAt(this.clock))),
      fileName: `AdWave_economics_${data.head.from}_${data.head.to}.xlsx`,
    };
  }

  async accrualsXlsx(
    access: AccessContext,
    query: AccrualReportQuery & AccrualReportOrder & { version: string },
  ) {
    const data = await this.accruals.exportData(access, query);
    return {
      content: buildXlsx(accrualSheets(data, query, madeAt(this.clock))),
      fileName: `AdWave_accruals_${data.head.month.slice(0, 7)}.xlsx`,
    };
  }
}

export const madeAt = (clock: Clock) =>
  clock.now().toLocaleString('ru-RU', {
    timeZone: 'Asia/Almaty',
    dateStyle: 'short',
    timeStyle: 'short',
  });
export const named = (
  options: readonly { id: string; name: string }[],
  id: string | undefined,
) => (id ? (options.find((o) => o.id === id)?.name ?? id) : null);
export const filters = (parts: readonly (readonly [string, string | null])[]) =>
  parts
    .flatMap(([label, value]) => (value ? [`${label}: ${value}`] : []))
    .join('; ') || 'не заданы';

export function projectSheets(
  { head, rows, details, names }: Projects,
  query: ProjectReportQuery,
  madeAt: string,
): XlsxSheet[] {
  const title = [
    `AdWave: экономика проектов, ${ru(head.from)} — ${ru(head.to)}`,
    'Правило отбора: дата начала договорного периода, обе границы включительно. Период входит целиком и один раз',
    `Фильтры: ${filters([
      ['проект', named(head.projects, query.projectId)],
      ['ответственный', named(head.responsibles, query.responsibleUserId)],
      [
        'данные',
        query.completeness === 'COMPLETE'
          ? 'полные'
          : query.completeness === 'INCOMPLETE'
            ? 'неполные'
            : null,
      ],
      ['маржа', query.negativeMargin ? 'отрицательная' : null],
      ['отклонение', query.belowPlan ? 'ниже плана' : null],
    ])}`,
    `Версия ${head.version} · сформировано ${madeAt} (Алматы) · ${STATE_LABELS[head.state]}`,
    head.incomplete > 0
      ? `Частичные данные: ${String(head.incomplete)} из ${String(head.periods)} периодов рассчитаны не полностью, причины — на листе «Требует уточнения»`
      : `Все периоды рассчитаны: ${String(head.periods)}`,
  ];
  const summary: XlsxValue[][] = PROJECT_METRICS.map((m) => {
    const { value, included, total } = head.totals[m];
    const pct = m === 'marginPct';
    const pair = (PLAN_METRICS as readonly string[]).includes(m)
      ? head.comparison[m as PlanMetric]
      : null;
    return [
      METRIC_LABELS[m],
      pct ? null : value,
      pct ? value : null,
      `${String(included)} из ${String(total)}`,
      pct ? null : (pair?.plan ?? null),
      pct ? null : (pair?.fact ?? null),
      pct ? null : (pair?.deviation ?? null),
      pct ? (pair?.plan ?? null) : null,
      pct ? (pair?.fact ?? null) : null,
      pct ? (pair?.deviation ?? null) : null,
      !pair
        ? null
        : pair.included
          ? `${String(pair.included)} из ${String(total)}`
          : 'Нет сопоставимых данных',
    ];
  });
  const gaps = rows.flatMap((r) =>
    PROJECT_METRICS.flatMap((m) =>
      reasonsFor(r, m).map((reason): XlsxValue[] => {
        const { text: why, fix } = reasonLabel(reason);
        return [
          r.projectName,
          r.projectPeriodId,
          r.startsOn,
          r.endsOn,
          METRIC_LABELS[m],
          why,
          fix,
        ];
      }),
    ),
  );
  return [
    {
      name: 'Свод',
      title,
      columns: [
        text('Показатель', 36),
        money('Итого, ₸'),
        { header: 'Итого, %', type: 'percent', width: 12 },
        text('Охват периодов', 16),
        money('План сопоставимых, ₸'),
        money('Факт сопоставимых, ₸'),
        money('Отклонение, ₸'),
        { header: 'План, %', type: 'percent', width: 12 },
        { header: 'Факт, %', type: 'percent', width: 12 },
        money('Отклонение, п. п.'),
        text('Сопоставимо с планом', 26),
      ],
      rows: summary,
    },
    {
      name: 'Проекты',
      columns: [
        text('Проект', 30),
        text('ID проекта', 38),
        text('ID периода', 38),
        date('Начало'),
        date('Окончание'),
        text('Ответственный', 26),
        text('Данные', 20),
        money('Чек, ₸'),
        money('ФОТ, ₸'),
        money('ФОТ подтверждённый, ₸'),
        money('ФОТ предварительный, ₸'),
        money('Налог, ₸'),
        money('Адм. расходы, ₸'),
        money('Себестоимость, ₸'),
        money('Маржа, ₸'),
        { header: 'Маржинальность', type: 'percent' },
        ...PLAN_METRICS.map((m): XlsxColumn =>
          m === 'marginPct'
            ? { header: 'План: маржинальность', type: 'percent' }
            : money(`План: ${METRIC_LABELS[m]}, ₸`),
        ),
        ...PLAN_METRICS.map((m) =>
          money(
            m === 'marginPct'
              ? 'Отклонение: маржинальность, п. п.'
              : `Отклонение: ${METRIC_LABELS[m]}, ₸`,
          ),
        ),
        money('Возврат клиенту (отдельно), ₸'),
      ],
      rows: rows.map((r) => [
        r.projectName,
        r.projectId,
        r.projectPeriodId,
        r.startsOn,
        r.endsOn,
        r.responsible?.name ?? null,
        r.complete ? 'Полные' : 'Требует уточнения',
        ...PROJECT_METRICS.map((m) => r.fact[m]),
        ...PLAN_METRICS.map((m) => r.plan?.[m] ?? null),
        ...PLAN_METRICS.map((m) => r.deviation?.[m] ?? null),
        r.refund,
      ]),
    },
    ...(details
      ? [
          {
            name: 'Расшифровка',
            columns: [
              text('Проект', 30),
              text('ID периода', 38),
              text('Сотрудник', 28),
              text('ID сотрудника', 38),
              text('Основание', 20),
              text('ID основания', 38),
              text('ID расчёта', 38),
              date('Месяц'),
              money('Сумма, ₸'),
              text('Статус', 18),
            ],
            rows: details.map(({ row, line }): XlsxValue[] => [
              row.projectName,
              row.projectPeriodId,
              names.get(line.employeeId) ?? '',
              line.employeeId,
              {
                PART: 'Начисление',
                SALARY: 'Доля оклада',
                ADJUSTMENT: 'Поправка',
              }[line.kind],
              line.assignmentId ?? line.adjustmentId ?? null,
              line.runId,
              line.month,
              new MoneyDecimal(line.amount).toFixed(2),
              line.confirmed ? 'Подтверждено' : 'Предварительно',
            ]),
          },
        ]
      : []),
    ...(gaps.length
      ? [
          {
            name: 'Требует уточнения',
            columns: [
              text('Проект', 30),
              text('ID периода', 38),
              date('Начало'),
              date('Окончание'),
              text('Показатель', 34),
              text('Причина', 50),
              text('Где исправить', 50),
            ],
            rows: gaps,
          },
        ]
      : []),
  ];
}

export function accrualSheets(
  { head, rows, details }: Accruals,
  query: AccrualReportQuery,
  madeAt: string,
): XlsxSheet[] {
  const month = head.month;
  const byProject = head.projectAmount !== null;
  const title = [
    `AdWave: начисления за ${month.slice(5, 7)}.${month.slice(0, 4)}`,
    'Правило отбора: расчётный месяц ведомости, одна строка — один сотрудник',
    `Фильтры: ${filters([
      ['сотрудник', named(head.employeeOptions, query.employeeId)],
      ['проект', named(head.projects, query.projectId)],
      ['статус', query.status ? ACCRUAL_STATE_LABELS[query.status] : null],
    ])}`,
    head.statement
      ? `Ведомость: версия ${String(head.statement.revision)}, ${STATEMENT_LABELS[head.statement.status] ?? head.statement.status}`
      : 'Ведомости за месяц ещё нет: итог к выплате не формируется',
    `Версия ${head.version} · сформировано ${madeAt} (Алматы) · ${STATE_LABELS[head.state]}`,
    head.incomplete > 0
      ? `Частичные данные: у ${String(head.incomplete)} из ${String(head.employees)} сотрудников есть пропуски, причины — на листе «Требует уточнения»`
      : `Все строки рассчитаны: ${String(head.employees)}`,
  ];
  const totals: [string, string | null][] = [
    ['Подтверждённые части', head.confirmed],
    ['Предварительные части', head.preliminary],
    ...(byProject
      ? []
      : ([
          ['Оклады', head.salary],
          ['Остаток прежнего реестра', head.openingBalance],
        ] satisfies [string, string | null][])),
    ['Штрафы', head.penalties],
    ['Корректировки', head.adjustments],
    ['в том числе входящий остаток', head.incoming],
    byProject
      ? ['Начисления по проекту', head.projectAmount]
      : ['К выплате по ведомости', head.payable],
    ['Будущий остаток', head.future],
  ];
  const detail: XlsxValue[][] = [];
  const gaps: XlsxValue[][] = [];
  for (const { employee: e, incomingLines, futureLines } of details) {
    const who = [e.employeeName, e.employeeId];
    for (const i of e.items)
      for (const p of i.parts.filter((x) => x.month === month))
        detail.push([
          ...who,
          p.carried || i.periodStartsOn < month
            ? 'Входящий остаток'
            : 'Часть месяца',
          i.projectName,
          `${i.periodId}/${i.assignmentId}`,
          i.roleName,
          i.periodStartsOn,
          i.periodEndsOn,
          p.from,
          p.to,
          toTenge(p.amount),
          null,
        ]);
    if (!byProject && !new MoneyDecimal(e.salary).isZero())
      detail.push([
        ...who,
        'Оклад',
        ...Array<null>(7).fill(null),
        toTenge(e.salary),
        null,
      ]);
    for (const a of e.adjustmentRows.filter((x) => x.targetMonth === month))
      detail.push([
        ...who,
        a.kind === 'PENALTY' ? 'Штраф' : 'Поправка',
        head.projects.find((p) => p.id === a.projectId)?.name ?? null,
        a.id,
        ...Array<null>(5).fill(null),
        a.kind === 'PENALTY'
          ? new MoneyDecimal(a.amount).neg().toFixed(0)
          : toTenge(a.amount),
        a.reason,
      ]);
    if (!byProject && e.openingBalance)
      detail.push([
        ...who,
        'Остаток прежнего реестра',
        ...Array<null>(7).fill(null),
        toTenge(e.openingBalance),
        null,
      ]);
    for (const c of futureLines)
      detail.push([
        ...who,
        `Будущий остаток на ${c.targetMonth.slice(0, 7)}`,
        c.projectName,
        `${c.periodId}/${c.assignmentId}`,
        c.roleName,
        ...Array<null>(4).fill(null),
        c.amount,
        CARRY_LABELS[c.state],
      ]);
    for (const i of e.items)
      for (const code of i.issueCodes) {
        const { text: why, fix } = reasonLabel({ code });
        gaps.push([...who, i.projectName, 'Начисление', why, fix]);
      }
    if (!byProject)
      for (const code of e.issueCodes.filter(
        (c) => !e.items.some((i) => i.issueCodes.includes(c)),
      )) {
        const { text: why, fix } = reasonLabel({ code });
        gaps.push([...who, null, 'Сотрудник', why, fix]);
      }
    for (const c of incomingLines.filter(
      (x) => x.state !== 'CONFIRMED' && x.state !== 'SOURCE_NOT_CLOSED',
    ))
      gaps.push([
        ...who,
        c.projectName,
        'Входящий остаток',
        CARRY_LABELS[c.state],
        `Ведомость за ${c.sourceMonth.slice(0, 7)}`,
      ]);
  }
  return [
    {
      name: 'Свод',
      title,
      columns: [
        text('Показатель', 34),
        money('Сумма, ₸'),
        text('Сотрудников в отборе', 22),
      ],
      rows: totals.map(([label, value]) => [
        label,
        value,
        `${String(head.employees)} из ${String(head.available)}`,
      ]),
    },
    {
      name: 'Начисления',
      columns: [
        date('Месяц'),
        text('Сотрудник', 28),
        text('ID сотрудника', 38),
        text('Статус', 20),
        text('Проекты', 40),
        money('Подтверждённые части, ₸'),
        money('Предварительные части, ₸'),
        money('Оклад, ₸'),
        money('Штрафы, ₸'),
        money('Корректировки, ₸'),
        money('Входящий остаток, ₸'),
        money(byProject ? 'Начисления по проекту, ₸' : 'К выплате, ₸'),
        money('Будущий остаток, ₸'),
      ],
      rows: rows.map((r) => [
        month,
        r.employeeName,
        r.employeeId,
        ACCRUAL_STATE_LABELS[r.state],
        r.projects.map((p) => p.name).join('; '),
        r.confirmed,
        r.preliminary,
        r.salary,
        r.penalties,
        r.adjustments,
        r.incoming,
        byProject ? r.projectAmount : r.payable,
        r.future,
      ]),
    },
    {
      name: 'Расшифровка',
      columns: [
        text('Сотрудник', 28),
        text('ID сотрудника', 38),
        text('Вид', 28),
        text('Проект', 30),
        text('ID основания (период/назначение)', 76),
        text('Роль', 18),
        date('Период с'),
        date('Период по'),
        date('Участие с'),
        date('Участие по'),
        money('Сумма, ₸'),
        text('Пояснение', 46),
      ],
      rows: detail,
    },
    ...(gaps.length
      ? [
          {
            name: 'Требует уточнения',
            columns: [
              text('Сотрудник', 28),
              text('ID сотрудника', 38),
              text('Проект', 30),
              text('Показатель', 20),
              text('Причина', 50),
              text('Где исправить', 50),
            ],
            rows: gaps,
          },
        ]
      : []),
  ];
}
