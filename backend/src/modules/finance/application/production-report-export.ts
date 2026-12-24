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
import {
  PRODUCTION_METRICS,
  PRODUCTION_PLAN_METRICS,
  productionReasonsFor,
  type ProductionPlanMetric,
} from '../domain/production-economics';
import {
  date,
  filters,
  madeAt,
  money,
  named,
  ru,
  text,
} from './adwave-report-export';
import { STATE_LABELS } from './adwave-report-labels';
import {
  COMPONENT_LABELS,
  EXCLUSION_LABELS,
  PRODUCTION_LABELS,
  productionReasonLabel,
} from './production-report-labels';
import {
  ProductionReport,
  type ProductionReportOrder,
  type ProductionReportQuery,
} from './production-report';

type Data = Awaited<ReturnType<ProductionReport['exportData']>>;

/**
 * Книга отчёта Production (ТЗ 3.5): вся выборка в сортировке экрана. Права, версия и
 * свежесть проверяются заново при каждом скачивании — до сборки файла.
 */
@Injectable()
export class ProductionReportExport {
  constructor(
    private readonly report: ProductionReport,
    private readonly clock: Clock,
  ) {}

  async xlsx(
    access: AccessContext,
    query: ProductionReportQuery & ProductionReportOrder & { version: string },
  ) {
    const data = await this.report.exportData(access, query);
    return {
      content: buildXlsx(productionSheets(data, query, madeAt(this.clock))),
      fileName: `Production_economics_${data.head.from}_${data.head.to}.xlsx`,
    };
  }
}

const percent = (header: string): XlsxColumn => ({
  header,
  type: 'percent',
  width: 16,
});
const isPlanMetric = (metric: string): metric is ProductionPlanMetric =>
  (PRODUCTION_PLAN_METRICS as readonly string[]).includes(metric);

export function productionSheets(
  data: Data,
  query: ProductionReportQuery & Partial<ProductionReportOrder>,
  created: string,
): XlsxSheet[] {
  const { rows, details } = data;
  return [
    summarySheet(data, query, created),
    projectsSheet(rows),
    ...(details ? [detailsSheet(data, details)] : []),
    ...problemsSheet(rows),
  ];
}

function summarySheet(
  { head, rows }: Data,
  query: ProductionReportQuery & Partial<ProductionReportOrder>,
  created: string,
): XlsxSheet {
  const bonuses = rows.some((r) => r.bonuses !== null);
  return {
    name: 'Свод',
    title: [
      `${head.directionName}: экономика проектов, ${ru(head.from)} — ${ru(head.to)}`,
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
      `Сортировка: ${sortLabel(query)}`,
      `Версия ${head.version} · сформировано ${created} (Алматы) · ${STATE_LABELS[head.state]}`,
      head.incomplete > 0
        ? `Суммы неполные: по ${String(head.incomplete)} из ${String(head.periods)} периодов не внесены данные. Что исключено и почему — на листе «Требует уточнения»`
        : `Все периоды рассчитаны: ${String(head.periods)}`,
      'Маржа — расчёт по модели, а не бухгалтерская прибыль',
      ...(bonuses
        ? [
            'Премии и комиссии показаны отдельно и в себестоимость не входят: правило учёта не утверждено',
          ]
        : []),
      ...(head.unlinked?.count
        ? [
            `Начисления без проекта, в отчёт не входят: ${String(head.unlinked.count)} на ${head.unlinked.amount} ₸`,
          ]
        : []),
    ],
    columns: [
      text('Показатель', 30),
      money('Итого, ₸'),
      percent('Итого, %'),
      text('Охват периодов', 16),
      money('План сопоставимых, ₸'),
      money('Факт сопоставимых, ₸'),
      money('Отклонение, ₸'),
      percent('План, %'),
      percent('Факт, %'),
      money('Отклонение, п. п.'),
      text('Сопоставимо с планом', 26),
    ],
    rows: PRODUCTION_METRICS.map((m): XlsxValue[] => {
      const { value, included, total } = head.totals[m];
      const pair = isPlanMetric(m) ? head.comparison[m] : null;
      const pct = m === 'marginPct';
      const compared = [pair?.plan, pair?.fact, pair?.deviation].map(
        (v) => v ?? null,
      );
      const none = [null, null, null];
      return [
        PRODUCTION_LABELS[m],
        pct ? null : value,
        pct ? value : null,
        `${String(included)} из ${String(total)}`,
        ...(pct ? none : compared),
        ...(pct ? compared : none),
        !pair
          ? null
          : pair.included
            ? `${String(pair.included)} из ${String(total)}`
            : 'Нет сопоставимых данных',
      ];
    }),
  };
}

function sortLabel({
  sort = 'startsOn',
  order = 'desc',
}: Partial<ProductionReportOrder>) {
  const metric = sort.replace(/Deviation$/, '');
  const name =
    sort === 'project'
      ? 'проект'
      : sort === 'startsOn'
        ? 'начало периода'
        : isPlanMetric(metric)
          ? `${PRODUCTION_LABELS[metric]}${metric === sort ? '' : ' — отклонение от плана'}`
          : sort;
  return `${name}, ${order === 'asc' ? 'по возрастанию' : 'по убыванию'}`;
}

function projectsSheet(rows: Data['rows']): XlsxSheet {
  return {
    name: 'Проекты',
    columns: [
      text('Проект', 30),
      text('ID проекта', 38),
      text('ID периода', 38),
      date('Начало'),
      date('Окончание'),
      text('Ответственный', 26),
      text('Данные', 20),
      ...PRODUCTION_METRICS.map((m) =>
        m === 'marginPct'
          ? percent(PRODUCTION_LABELS[m])
          : money(`${PRODUCTION_LABELS[m]}, ₸`),
      ),
      text('План', 26),
      ...PRODUCTION_PLAN_METRICS.map((m) =>
        m === 'marginPct'
          ? percent('План: маржинальность')
          : money(`План: ${PRODUCTION_LABELS[m]}, ₸`),
      ),
      ...PRODUCTION_PLAN_METRICS.map((m) =>
        money(
          m === 'marginPct'
            ? 'Отклонение: маржинальность, п. п.'
            : `Отклонение: ${PRODUCTION_LABELS[m]}, ₸`,
        ),
      ),
      money('Премии и комиссии (отдельно), ₸'),
      text('Версия расчёта', 36),
    ],
    rows: rows.map((r) => [
      r.projectName,
      r.projectId,
      r.projectPeriodId,
      r.startsOn,
      r.endsOn,
      r.responsible?.name ?? null,
      r.complete ? 'Полные' : 'Требует уточнения',
      ...PRODUCTION_METRICS.map((m) => r.fact[m]),
      !r.plan
        ? 'Нет плана'
        : r.plan.fot === null
          ? 'Нет разбивки плана'
          : 'Есть',
      ...PRODUCTION_PLAN_METRICS.map((m) => r.plan?.[m] ?? null),
      ...PRODUCTION_PLAN_METRICS.map((m) => r.deviation?.[m] ?? null),
      r.bonuses,
      r.version,
    ]),
  };
}

function detailsSheet(
  { names, roles }: Data,
  details: NonNullable<Data['details']>,
): XlsxSheet {
  return {
    name: 'Расшифровка',
    columns: [
      text('Проект', 30),
      text('ID периода', 38),
      text('Статья', 12),
      text('Вид', 22),
      text('Получатель', 28),
      text('ID получателя', 38),
      text('Роль', 24),
      date('Месяц работы'),
      date('Месяц начисления'),
      money('Вошло в расходы, ₸'),
      money('Показано отдельно, ₸'),
      text('В расходах', 44),
      text('Статус', 18),
      text('ID начисления', 38),
      text('ID исходной части', 38),
      { header: 'Версия', type: 'number', width: 10 },
    ],
    rows: details.map(({ row, line }): XlsxValue[] => {
      const amount = new MoneyDecimal(line.amount).toFixed(2);
      return [
        row.projectName,
        row.projectPeriodId,
        line.article === 'FOT' ? 'ФОТ' : 'Подряд',
        COMPONENT_LABELS[line.component],
        names.get(line.employeeId) ?? '',
        line.employeeId,
        roles.get(line.roleId ?? '') ?? null,
        line.month,
        line.registeredMonth,
        line.exclusion ? null : amount,
        line.exclusion ? amount : null,
        line.exclusion ? EXCLUSION_LABELS[line.exclusion] : 'Да',
        line.confirmed ? 'Подтверждено' : 'Предварительно',
        line.accrualId,
        line.adjustsAccrualId,
        line.version,
      ];
    }),
  };
}

function problemsSheet(rows: Data['rows']): XlsxSheet[] {
  const gaps = rows.flatMap((r) =>
    PRODUCTION_METRICS.flatMap((m) =>
      productionReasonsFor(r, m).map((reason): XlsxValue[] => {
        const { text: why, fix } = productionReasonLabel(reason);
        return [
          r.projectName,
          r.projectPeriodId,
          r.startsOn,
          r.endsOn,
          PRODUCTION_LABELS[m],
          why,
          fix,
        ];
      }),
    ),
  );
  if (gaps.length === 0) return [];
  return [
    {
      name: 'Требует уточнения',
      columns: [
        text('Проект', 30),
        text('ID периода', 38),
        date('Начало'),
        date('Окончание'),
        text('Показатель', 30),
        text('Причина', 60),
        text('Где исправить', 50),
      ],
      rows: gaps,
    },
  ];
}
