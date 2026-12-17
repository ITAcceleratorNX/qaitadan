import { Injectable } from '@nestjs/common';
import { AdwaveRates } from '../../finance';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import { addDays, toBusinessDate } from '../../../platform/time/business-date';
import { ProlongationSource } from './prolongation-source';
import {
  assertOpenProject,
  assertPeriodDates,
  assertProlongation,
  periodDates,
  periodStatus,
  type PeriodDates,
} from '../domain/project-policy';
import { ProjectLocks } from './project-locks';
import { ProjectRepository } from './project.repository';
import { ProjectAudit } from './project-audit';
import { ProlongationHook } from './prolongation-hook';
import { ProlongationsService } from './prolongations.service';
import type { ProlongationFields, PeriodRecord } from './project.types';
@Injectable()
export class ProjectPeriodsService {
  constructor(
    private readonly locks: ProjectLocks,
    private readonly projects: ProjectRepository,
    private readonly sources: ProlongationSource,
    private readonly audit: ProjectAudit,
    private readonly clock: Clock,
    private readonly hook: ProlongationHook,
    private readonly prolongations: ProlongationsService,
    private readonly rates: AdwaveRates,
  ) {}
  update(
    access: AccessContext,
    id: string,
    version: number,
    dates: PeriodDates,
  ) {
    return this.locks.withPeriod(
      access,
      id,
      P.PROJECT_PERIOD_WRITE,
      version,
      async (before, project) => {
        assertOpenProject(project.status);
        assertPeriodDates(dates);
        assertPending(before);
        const after = await this.projects.updatePeriod(
          access.userId,
          id,
          dates,
          project.rules.prolongationLeadDays,
        );
        await this.audit.period(before, after);
        await this.audit.head(
          project,
          await this.projects.get(access, project.id, P.PROJECT_PERIOD_WRITE),
        );
        // Дата пролонгации сдвинулась: незавершённая автозадача получает новый срок
        await this.hook.changed(id);
        return { period: after, project };
      },
    );
  }
  prolong(
    access: AccessContext,
    id: string,
    version: number,
    fields: ProlongationFields,
  ) {
    return this.locks.withPeriod(
      access,
      id,
      P.PROLONGATION_WRITE,
      version,
      async (before, project) => {
        assertOpenProject(project.status);
        assertPending(before);
        // Итог — результат переговоров по идущему периоду; будущий период не продлевают
        if (
          periodStatus(before, toBusinessDate(this.clock.now())) === 'PLANNED'
        )
          throw new DomainError('PROJECT_PERIOD_NOT_STARTED');
        if (
          !(await this.projects.isOwner(
            access,
            project.id,
            project.rules.prolongationOwnerRoleId,
          ))
        )
          throw new DomainError('PROLONGATION_OWNER_REQUIRED');
        assertProlongation(fields.result, fields.refusalReasonId);
        // «Продлён» — после созвона; отказ можно записать и без него (письмо клиента)
        if (
          fields.result === 'EXTENDED' &&
          !(await this.prolongations.callHeld(id))
        )
          throw new DomainError('PROLONGATION_CALL_REQUIRED');
        await this.sources.validate(fields);
        const next =
          fields.result === 'EXTENDED'
            ? await this.extend(access, before, project, fields)
            : null;
        const after = await this.projects.decidePeriod(
          access.userId,
          id,
          fields,
          this.clock.now(),
        );
        await this.audit.period(before, after);
        if (next) {
          await this.audit.period(null, next);
          // AdWave: повторный подбор условий для нового периода (ТЗ 2.1 §4)
          await this.rates.bindPeriod(next.id, access.userId);
        }
        // Итог зафиксирован: автозадача закрывается, новая для периода не ставится
        await this.hook.changed(id);
        await this.audit.head(
          project,
          await this.projects.get(access, project.id, P.PROLONGATION_WRITE),
        );
        return { period: after, nextPeriod: next, project };
      },
    );
  }
  private async extend(
    access: AccessContext,
    before: PeriodRecord,
    project: Parameters<ProjectRepository['createPeriod']>[1],
    fields: ProlongationFields,
  ) {
    const source = fields.contractVersionId
      ? await this.sources.version(
          access,
          fields.contractVersionId,
          project.dealId,
        )
      : before;
    const start = fields.startsOn ?? addDays(before.endsOn, 1);
    const dates = fields.endsOn
      ? { startsOn: start, endsOn: fields.endsOn }
      : periodDates(start, source);
    assertPeriodDates(dates);
    if (dates.startsOn <= before.endsOn)
      throw new DomainError('PROJECT_PERIOD_OVERLAP');
    return this.projects.createPeriod(
      access.userId,
      project,
      dates,
      project.rules.prolongationLeadDays,
      source,
      before.id,
    );
  }
}
function assertPending(period: PeriodRecord) {
  if (period.prolongationResult !== 'PENDING')
    throw new DomainError('PROJECT_PERIOD_DECIDED');
}
