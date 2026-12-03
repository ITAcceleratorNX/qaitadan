import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, projectsInScope } from '../../../access/policy';
import type {
  ScopeItemRecord,
  PeriodRecord,
  ProjectRecord,
} from '../application/project.types';
/** Одна пакетная агрегация на страницу. Строки приёмок не загружаются в приложение. */
@Injectable()
export class ScopeFacts {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}
  async items(
    access: AccessContext | undefined,
    items: readonly ScopeItemRecord[],
  ) {
    const sums = await this.sums(access, items);
    return items.map((item) => ({
      ...item,
      completedVolume: sums.get(item.id) ?? '0',
    }));
  }
  async periods(
    access: AccessContext | undefined,
    periods: readonly PeriodRecord[],
  ): Promise<PeriodRecord[]> {
    const sums = await this.sums(
      access,
      periods.flatMap((p) => p.items),
    );
    return periods.map((p) => ({
      ...p,
      items: p.items.map((item) => ({
        ...item,
        completedVolume: sums.get(item.id) ?? '0',
      })),
    }));
  }
  async projects(
    access: AccessContext,
    projects: readonly ProjectRecord[],
  ): Promise<ProjectRecord[]> {
    const sums = await this.sums(
      access,
      projects.flatMap((p) => p.latestPeriod?.items ?? []),
    );
    return projects.map((p) => ({
      ...p,
      latestPeriod: p.latestPeriod && {
        ...p.latestPeriod,
        items: p.latestPeriod.items.map((item) => ({
          ...item,
          completedVolume: sums.get(item.id) ?? '0',
        })),
      },
    }));
  }
  async project(access: AccessContext, project: ProjectRecord) {
    return (await this.projects(access, [project]))[0] ?? project;
  }
  async period(access: AccessContext | undefined, period: PeriodRecord) {
    return (await this.periods(access, [period]))[0] ?? period;
  }
  private async sums(
    access: AccessContext | undefined,
    items: readonly ScopeItemRecord[],
  ) {
    if (!items.length) return new Map<string, string>();
    const scope = access
      ? {
          OR: [
            {
              scopeItem: {
                project: projectsInScope(access, P.PROJECT_SCOPE_ALL_READ),
              },
            },
            {
              employeeId:
                access.employeeId ?? '00000000-0000-0000-0000-000000000000',
            },
          ],
        }
      : {};
    const rows = await this.txHost.tx.taskAcceptance.groupBy({
      by: ['scopeItemId'],
      where: { AND: [{ scopeItemId: { in: items.map((i) => i.id) } }, scope] },
      _sum: { acceptedVolume: true },
    });
    return new Map(
      rows.flatMap((row) =>
        row.scopeItemId
          ? [
              [
                row.scopeItemId,
                row._sum.acceptedVolume?.toString() ?? '0',
              ] as const,
            ]
          : [],
      ),
    );
  }
}
