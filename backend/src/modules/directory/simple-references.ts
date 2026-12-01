import { P } from '../../access/policy';
import type { ReferenceConfig } from '../../platform/reference-data';
import { SYSTEM_PROJECT_ROLES } from './domain/direction-policy';

const ACCESS = {
  readPermission: P.REFERENCES_READ,
  writePermission: P.REFERENCES_WRITE,
} as const;

/** Новый простой справочник — таблица в миграции и одна запись здесь (§4.4 плана). */
export const SIMPLE_REFERENCES: readonly ReferenceConfig[] = [
  {
    resource: 'work-units',
    entity: 'WorkUnit',
    table: (db) => db.workUnit,
    ...ACCESS,
  },
  {
    resource: 'project-roles',
    entity: 'ProjectRole',
    table: (db) => db.projectRole,
    systemCodes: SYSTEM_PROJECT_ROLES,
    ...ACCESS,
  },
  {
    resource: 'deal-loss-reasons',
    entity: 'DealLossReason',
    table: (db) => db.dealLossReason,
    ...ACCESS,
  },
  {
    resource: 'prolongation-refusal-reasons',
    entity: 'ProlongationRefusalReason',
    table: (db) => db.prolongationRefusalReason,
    ...ACCESS,
  },
];
