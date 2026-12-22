import { Injectable } from '@nestjs/common';
import type { AccessContext } from '../../../access/policy';
import { MoneyDecimal } from '../../../platform/money/money';
import {
  buildXlsx,
  type XlsxSheet,
  type XlsxValue,
} from '../../../platform/files/xlsx';
import {
  firstDayOfMonth,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import { toTenge } from '../domain/adwave-payroll';
import {
  exportFileName,
  plannedCarryovers,
  snapshotTotals,
  type StatementSnapshot,
} from '../domain/adwave-statement';
import { AdwaveStatementQuery } from './adwave-statement-query';

const money = (value: string) => toTenge(value);
const day = utcToBusinessDate;

const STATUS: Record<string, string> = {
  DRAFT: 'Черновик',
  ON_REVIEW: 'На проверке',
  APPROVED: 'Утверждена',
  CLOSED: 'Закрыта',
};

/**
 * Выгрузка ведомости AdWave в XLSX (ТЗ 2.3–2.4 §6): полный экспорт выбранной версии без
 * фильтров, по сохранённому снимку. Статус не меняется. Суммы — числами (до тенге), даты —
 * датами; итог считается из точных сумм 2.2, а не из округлённых строк.
 */
@Injectable()
export class AdwaveStatementExport {
  constructor(private readonly query: AdwaveStatementQuery) {}

  async xlsx(access: AccessContext, id: string, revision?: number) {
    const data = await this.query.exportData(access, id, revision);
    const header = await this.query.get(access, id);
    const sheets = statementSheets(data.snapshot, {
      revision: data.revision,
      statusLabel: data.final
        ? 'Итоговая ведомость'
        : `Предварительная ведомость (${STATUS[header.status] ?? header.status})`,
      preparedAt: header.preparedAt,
      carryovers: data.carryovers?.map((c) => ({
        sourceMonth: day(c.sourceMonth),
        targetMonth: day(c.targetMonth),
        employeeId: c.employeeId,
        roleCode: c.roleCode,
        projectId: c.projectId,
        periodId: c.periodId,
        assignmentId: c.assignmentId,
        amount: c.amount.toString(),
      })),
    });
    return {
      content: buildXlsx(sheets),
      fileName: exportFileName(
        data.snapshot.month,
        data.revision,
        data.final ? 'CLOSED' : 'DRAFT',
      ),
    };
  }
}

interface ExportMeta {
  readonly revision: number;
  readonly statusLabel: string;
  readonly preparedAt: string | null;
  /** Закрытая ведомость — записанные переносы; иначе — плановые по снимку */
  readonly carryovers?: readonly {
    sourceMonth: string;
    targetMonth: string;
    employeeId: string;
    roleCode: string;
    projectId: string;
    periodId: string;
    assignmentId: string;
    amount: string;
  }[];
}

/** Листы книги: «Свод», «Детализация», «Переносы». Связь листов — по стабильным ID. */
export function statementSheets(
  snapshot: StatementSnapshot,
  meta: ExportMeta,
): XlsxSheet[] {
  const month = firstDayOfMonth(snapshot.month);
  const totals = snapshotTotals(snapshot);
  const title = [
    `${meta.statusLabel}: ${snapshot.directionName}, ${month.slice(0, 7)}`,
    `Версия ${String(meta.revision)} · расчёт от ${snapshot.run.calculatedOn} · сформирована ${meta.preparedAt?.slice(0, 10) ?? '—'}`,
  ];
  const names = new Map(
    snapshot.employees.map((e) => [e.employeeId, e.employeeName]),
  );
  const projects = new Map(
    snapshot.employees.flatMap((e) =>
      e.items.map((i) => [i.projectId, i.projectName] as const),
    ),
  );
  const summaryRows: XlsxValue[][] = snapshot.employees.map((e) => [
    month,
    snapshot.directionName,
    meta.statusLabel,
    meta.revision,
    e.employeeName,
    e.employeeId,
    money(e.newParts),
    money(e.salary),
    money(e.penalties),
    money(e.adjustments),
    money(e.incoming),
    money(e.preliminary),
    money(
      e.future
        .reduce((s, f) => s.plus(f.amount), new MoneyDecimal(0))
        .toString(),
    ),
    e.complete ? 'Полные' : 'Предварительно, есть неполные данные',
  ]);
  summaryRows.push([
    month,
    snapshot.directionName,
    meta.statusLabel,
    meta.revision,
    `Итого по ведомости (${String(totals.employees)} сотр.)`,
    null,
    totals.newParts,
    totals.salaries,
    totals.penalties,
    totals.adjustments,
    totals.incoming,
    totals.preliminary,
    totals.future,
    null,
  ]);
  const detailRows: XlsxValue[][] = [];
  for (const e of snapshot.employees) {
    for (const i of e.items)
      for (const p of i.parts.filter((x) => x.month === month))
        detailRows.push([
          e.employeeId,
          e.employeeName,
          i.roleName,
          i.projectName,
          i.projectId,
          i.periodStartsOn,
          i.periodEndsOn,
          p.from,
          p.to,
          p.days,
          p.periodDays,
          p.sharePercent,
          i.rateGrade ?? '',
          i.components
            .map(
              (c) =>
                `${c.code} ${c.amount === null ? '—' : toTenge(c.amount)}${c.zeroReason ? ` (${c.zeroReason})` : ''}`,
            )
            .join('; '),
          money(i.fullAmount),
          firstDayOfMonth(i.periodStartsOn) === month
            ? 'Часть нового периода'
            : p.carried
              ? 'Перенос закрытого месяца'
              : 'Входящий остаток',
          money(p.amount),
        ]);
    if (e.salaryProjectCount !== null && new MoneyDecimal(e.salary).gt(0))
      detailRows.push([
        e.employeeId,
        e.employeeName,
        'Тимлид',
        `Оклад: проектов ${String(e.salaryProjectCount)}`,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        'Оклад по шкале',
        null,
        'Оклад',
        money(e.salary),
      ]);
    for (const a of e.adjustmentRows.filter((x) => x.targetMonth === month))
      detailRows.push([
        e.employeeId,
        e.employeeName,
        null,
        a.projectId ? (projects.get(a.projectId) ?? '') : '',
        a.projectId,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        a.reason,
        null,
        a.kind === 'PENALTY' ? 'Штраф' : 'Корректировка',
        a.kind === 'PENALTY' ? `-${toTenge(a.amount)}` : toTenge(a.amount),
      ]);
  }
  const carryRows: XlsxValue[][] = meta.carryovers
    ? meta.carryovers.map((c) => [
        c.sourceMonth,
        c.targetMonth,
        names.get(c.employeeId) ?? '',
        c.employeeId,
        c.roleCode,
        projects.get(c.projectId) ?? '',
        `${c.periodId}/${c.assignmentId}`,
        money(c.amount),
      ])
    : plannedCarryovers(snapshot).map((c) => [
        month,
        c.targetMonth,
        c.employeeName,
        c.employeeId,
        c.roleName,
        c.projectName,
        `${c.periodId}/${c.assignmentId}`,
        money(c.part.amount),
      ]);
  return [
    {
      name: 'Свод',
      title,
      columns: [
        { header: 'Период', type: 'date', width: 12 },
        { header: 'Направление', type: 'text', width: 12 },
        { header: 'Статус', type: 'text', width: 22 },
        { header: 'Версия', type: 'number', width: 8 },
        { header: 'Сотрудник', type: 'text', width: 28 },
        { header: 'ID сотрудника', type: 'text', width: 38 },
        { header: 'Части месяца, ₸', type: 'money' },
        { header: 'Оклад, ₸', type: 'money' },
        { header: 'Штрафы, ₸', type: 'money' },
        { header: 'Корректировки, ₸', type: 'money' },
        { header: 'Входящий остаток, ₸', type: 'money' },
        { header: 'К выплате, ₸', type: 'money' },
        { header: 'Будущий остаток, ₸', type: 'money' },
        { header: 'Данные', type: 'text', width: 30 },
      ],
      rows: summaryRows,
    },
    {
      name: 'Детализация',
      title,
      columns: [
        { header: 'ID сотрудника', type: 'text', width: 38 },
        { header: 'Сотрудник', type: 'text', width: 28 },
        { header: 'Роль', type: 'text', width: 16 },
        { header: 'Проект', type: 'text', width: 28 },
        { header: 'ID проекта', type: 'text', width: 38 },
        { header: 'Период с', type: 'date', width: 12 },
        { header: 'Период по', type: 'date', width: 12 },
        { header: 'Участие с', type: 'date', width: 12 },
        { header: 'Участие по', type: 'date', width: 12 },
        { header: 'Дни', type: 'number', width: 6 },
        { header: 'Дней в периоде', type: 'number', width: 8 },
        { header: 'Доля, %', type: 'number', width: 8 },
        { header: 'Грейд ставки', type: 'text', width: 10 },
        { header: 'Компоненты / причина', type: 'text', width: 60 },
        { header: 'За полный период, ₸', type: 'money' },
        { header: 'Вид', type: 'text', width: 24 },
        { header: 'Сумма месяца, ₸', type: 'money' },
      ],
      rows: detailRows,
    },
    {
      name: 'Переносы',
      title,
      columns: [
        { header: 'Исходный месяц', type: 'date', width: 12 },
        { header: 'Целевой месяц', type: 'date', width: 12 },
        { header: 'Сотрудник', type: 'text', width: 28 },
        { header: 'ID сотрудника', type: 'text', width: 38 },
        { header: 'Роль', type: 'text', width: 16 },
        { header: 'Проект', type: 'text', width: 28 },
        { header: 'ID основания (период/назначение)', type: 'text', width: 76 },
        { header: 'Сумма, ₸', type: 'money' },
      ],
      rows: carryRows,
    },
  ];
}
