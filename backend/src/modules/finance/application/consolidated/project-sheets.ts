import type {
  XlsxColumn,
  XlsxSheet,
  XlsxValue,
} from '../../../../platform/files/xlsx';
import {
  CONSOLIDATED_METRICS,
  hasMetric,
  type ConsolidatedMetric,
  type ConsolidatedTotals,
} from '../../domain/consolidated-report';
import { date, filters, money, named, ru, text } from '../adwave-report-export';
import { STATE_LABELS } from '../adwave-report-labels';
import {
  COMPONENT_LABELS,
  EXCLUSION_LABELS,
  PRODUCTION_LABELS,
} from '../production-report-labels';
import { kindLabel, periodReasonLabel } from './consolidated-labels';
import type {
  ConsolidatedProjects,
  ConsolidatedProjectsOrder,
  ConsolidatedProjectsQuery,
} from './consolidated-projects';

type Data = Awaited<ReturnType<ConsolidatedProjects['exportData']>>;

const percent = (header: string): XlsxColumn => ({
  header,
  type: 'percent',
  width: 16,
});
const isPct = (metric: ConsolidatedMetric) => metric === 'marginPct';

/** Листы сводной экономики: «Свод», «Проекты», «Расшифровка», «Требует уточнения». */
export function projectSheets(
  data: Data,
  query: ConsolidatedProjectsQuery & ConsolidatedProjectsOrder,
  created: string,
): XlsxSheet[] {
  return [
    summarySheet(data, query, created),
    projectsSheet(data),
    ...detailsSheet(data),
    ...problemsSheet(data),
  ];
}

function sortLabel({ sort, order }: ConsolidatedProjectsOrder) {
  const metric = CONSOLIDATED_METRICS.find(
    (m) => m === sort.replace(/Deviation$/, ''),
  );
  const name = metric
    ? `${PRODUCTION_LABELS[metric]}${metric === sort ? '' : ' — отклонение от плана'}`
    : sort === 'project'
      ? 'проект'
      : 'начало периода';
  return `${name}, ${order === 'asc' ? 'по возрастанию' : 'по убыванию'}`;
}

function summarySheet(
  { head }: Data,
  query: ConsolidatedProjectsQuery & ConsolidatedProjectsOrder,
  created: string,
): XlsxSheet {
  const parts: readonly (readonly [string, ConsolidatedTotals])[] = [
    ...(head.total ? [['Оба направления', head.total] as const] : []),
    ...head.directions.flatMap((d) => (d.totals ? [[d.name, d] as const] : [])),
  ];
  const unlinked = head.directions.flatMap((d) =>
    d.unlinked?.count
      ? [
          `${d.name}: начисления без проекта, в отчёт не входят: ${String(d.unlinked.count)} на ${d.unlinked.amount} ₸`,
        ]
      : [],
  );
  return {
    name: 'Свод',
    title: [
      `${head.directions.map((d) => d.name).join(' и ')}: экономика проектов, ${ru(head.from)} — ${ru(head.to)}`,
      'Правило отбора: дата начала договорного периода, обе границы включительно. Период входит целиком и один раз',
      `Фильтры: ${filters([
        [
          'направление',
          query.directionId ? (head.directions[0]?.name ?? null) : null,
        ],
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
      ...head.directions.map(
        (d) => `${d.name}: версия данных ${d.version ?? '—'}`,
      ),
      'Маржинальность — сумма маржи, делённая на чеки тех же периодов, а не среднее процентов',
      ...unlinked,
    ],
    columns: [
      text('Направление', 20),
      text('Показатель', 30),
      money('Итого, ₸'),
      percent('Итого, %'),
      text('Охват периодов', 16),
      money('Чеки в марже, ₸'),
      money('План сопоставимых, ₸'),
      money('Факт сопоставимых, ₸'),
      money('Отклонение, ₸'),
      percent('План, %'),
      percent('Факт, %'),
      money('Отклонение, п. п.'),
      text('Сопоставимо с планом', 26),
    ],
    rows: parts.flatMap(([name, part]) =>
      CONSOLIDATED_METRICS.filter(
        // У AdWave подряд отдельной статьёй не ведётся
        (m) => m !== 'contractors' || part.totals[m].total > 0,
      ).map((m): XlsxValue[] => {
        const { value, included, total } = part.totals[m];
        const pair = part.comparison[m];
        const compared = [pair.plan, pair.fact, pair.deviation];
        const none = [null, null, null];
        return [
          name,
          PRODUCTION_LABELS[m],
          isPct(m) ? null : value,
          isPct(m) ? value : null,
          `${String(included)} из ${String(total)}`,
          m === 'margin' || isPct(m) ? part.marginCheck : null,
          ...(isPct(m) ? none : compared),
          ...(isPct(m) ? compared : none),
          pair.included
            ? `${String(pair.included)} из ${String(total)}`
            : 'Нет сопоставимых данных',
        ];
      }),
    ),
  };
}

function projectsSheet({ rows }: Data): XlsxSheet {
  const columns = (prefix: string, points: boolean) =>
    CONSOLIDATED_METRICS.map((m) =>
      !isPct(m)
        ? money(`${prefix}${PRODUCTION_LABELS[m]}, ₸`)
        : points
          ? money(`${prefix}${PRODUCTION_LABELS[m]}, п. п.`)
          : percent(`${prefix}${PRODUCTION_LABELS[m]}`),
    );
  return {
    name: 'Проекты',
    columns: [
      text('Направление', 18),
      text('Проект', 30),
      text('ID проекта', 38),
      text('ID периода', 38),
      date('Начало'),
      date('Окончание'),
      text('Ответственный', 26),
      text('Данные', 20),
      ...columns('', false),
      text('План', 12),
      ...columns('План: ', false),
      ...columns('Отклонение: ', true),
      money('Возврат клиенту (отдельно), ₸'),
      money('Премии и комиссии (отдельно), ₸'),
    ],
    rows: rows.map(({ row: r }) => [
      r.direction.name,
      r.projectName,
      r.projectId,
      r.projectPeriodId,
      r.startsOn,
      r.endsOn,
      r.responsible?.name ?? null,
      r.complete ? 'Полные' : 'Требует уточнения',
      ...CONSOLIDATED_METRICS.map((m) => r.fact[m]),
      r.plan ? 'Есть' : 'Нет плана',
      ...CONSOLIDATED_METRICS.map((m) => r.plan?.[m] ?? null),
      ...CONSOLIDATED_METRICS.map((m) => r.deviation?.[m] ?? null),
      r.refund,
      r.bonuses,
    ]),
  };
}

function detailsSheet({ details, names }: Data): XlsxSheet[] {
  if (details.length === 0) return [];
  const components: Readonly<Record<string, string>> = COMPONENT_LABELS;
  return [
    {
      name: 'Расшифровка',
      columns: [
        text('Направление', 18),
        text('Проект', 30),
        text('ID периода', 38),
        text('Статья', 12),
        text('Вид', 22),
        text('Получатель', 28),
        text('ID получателя', 38),
        date('Месяц работы'),
        money('Вошло в расходы, ₸'),
        money('Показано отдельно, ₸'),
        // Текстом: Excel не должен отбросить знаки точной суммы
        text('Точная сумма до округления', 28),
        text('В расходах', 44),
        text('Статус', 18),
        text('Ключ источника', 60),
      ],
      rows: details.map(({ row, line }) => [
        row.direction.name,
        row.projectName,
        row.projectPeriodId,
        line.article === 'FOT' ? 'ФОТ' : 'Подряд',
        components[line.component] ?? kindLabel(line.component),
        names.get(line.employeeId) ?? '',
        line.employeeId,
        line.month,
        line.exclusion ? null : line.amount,
        line.exclusion ? line.amount : null,
        line.amount,
        line.exclusion ? EXCLUSION_LABELS[line.exclusion] : 'Да',
        line.confirmed ? 'Подтверждено' : 'Предварительно',
        line.key,
      ]),
    },
  ];
}

function problemsSheet({ rows }: Data): XlsxSheet[] {
  const gaps = rows.flatMap(({ row, gaps: own }) =>
    CONSOLIDATED_METRICS.filter((m) => hasMetric(row, m)).flatMap((m) =>
      (own?.[m] ?? []).map((reason): XlsxValue[] => {
        const label = periodReasonLabel(row.direction.kind, reason);
        return [
          row.direction.name,
          row.projectName,
          row.projectPeriodId,
          row.startsOn,
          row.endsOn,
          PRODUCTION_LABELS[m],
          label.text,
          label.fix,
          `/projects/list/${row.projectId}?tab=finance&period=${row.projectPeriodId}`,
        ];
      }),
    ),
  );
  if (gaps.length === 0) return [];
  return [
    {
      name: 'Требует уточнения',
      columns: [
        text('Направление', 18),
        text('Проект', 30),
        text('ID периода', 38),
        date('Начало'),
        date('Окончание'),
        text('Показатель', 30),
        text('Причина', 60),
        text('Где исправить', 50),
        text('Страница в CRM', 48),
      ],
      rows: gaps,
    },
  ];
}
