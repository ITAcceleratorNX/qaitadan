import { Injectable } from '@nestjs/common';
import type { AccessContext } from '../../../../access/policy';
import { buildXlsx } from '../../../../platform/files/xlsx';
import { Clock } from '../../../../platform/time/clock';
import { madeAt } from '../adwave-report-export';
import {
  ConsolidatedAccruals,
  type ConsolidatedAccrualsOrder,
  type ConsolidatedAccrualsQuery,
} from './consolidated-accruals';
import {
  ConsolidatedProjects,
  type ConsolidatedProjectsOrder,
  type ConsolidatedProjectsQuery,
} from './consolidated-projects';
import { accrualSheets } from './accrual-sheets';
import { projectSheets } from './project-sheets';

/**
 * Книга сводного отчёта (ТЗ 4.1 §6): вся выборка вкладки в сортировке экрана. Права, версия,
 * свежесть и доступность источников проверяются заново при каждом скачивании.
 */
@Injectable()
export class ConsolidatedExport {
  constructor(
    private readonly projects: ConsolidatedProjects,
    private readonly accruals: ConsolidatedAccruals,
    private readonly clock: Clock,
  ) {}

  async projectsXlsx(
    access: AccessContext,
    query: ConsolidatedProjectsQuery &
      ConsolidatedProjectsOrder & { readonly version: string },
  ) {
    const data = await this.projects.exportData(access, query);
    return {
      content: buildXlsx(projectSheets(data, query, madeAt(this.clock))),
      fileName: `Consolidated_economics_${data.head.from}_${data.head.to}.xlsx`,
    };
  }

  async accrualsXlsx(
    access: AccessContext,
    query: ConsolidatedAccrualsQuery &
      ConsolidatedAccrualsOrder & { readonly version: string },
  ) {
    const data = await this.accruals.exportData(access, query);
    return {
      content: buildXlsx(accrualSheets(data, query, madeAt(this.clock))),
      fileName: `Consolidated_accruals_${data.head.month.slice(0, 7)}.xlsx`,
    };
  }
}
