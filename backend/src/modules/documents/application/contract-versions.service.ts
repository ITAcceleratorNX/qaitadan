import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { Clock } from '../../../platform/time/clock';
import {
  assertDraft,
  assertUnsigned,
  assertCanCreateVersion,
} from '../domain/contract-policy';
import type { VersionFields } from '../domain/contract-snapshot';
import { ContractArtifacts } from './contract-artifacts';
import { ContractAudit } from './contract-audit';
import { ContractLocks } from './contract-locks';
import { ContractRepository } from './contract.repository';
import { ContractSnapshots } from './contract-snapshots';
import { copySnapshot } from './snapshot-copy';

@Injectable()
export class ContractVersionsService {
  constructor(
    private readonly locks: ContractLocks,
    private readonly contracts: ContractRepository,
    private readonly snapshots: ContractSnapshots,
    private readonly audit: ContractAudit,
    private readonly clock: Clock,
    private readonly artifacts: ContractArtifacts,
  ) {}
  create(access: AccessContext, id: string, version: number) {
    return this.locks.withContract(
      access,
      id,
      P.CONTRACT_WRITE,
      version,
      async (head) => {
        assertUnsigned(head);
        const before = await this.contracts.lastVersion(access, id);
        assertCanCreateVersion(before.status);
        const after = await this.contracts.createVersion(
          head,
          access.userId,
          copySnapshot(before),
        );
        const changed = await this.contracts.save(id, access.userId, {
          status: 'DRAFT',
        });
        await this.audit.head(head, changed);
        await this.audit.version(null, after);
        return after;
      },
    );
  }
  replace(
    access: AccessContext,
    id: string,
    version: number,
    fields: VersionFields,
  ) {
    return this.locks.withVersion(
      access,
      id,
      P.CONTRACT_WRITE,
      version,
      async (before, head) => {
        assertUnsigned(head);
        assertDraft(before.status);
        const snapshot = await this.snapshots.prepare(
          access,
          head,
          before,
          fields,
        );
        const after = await this.contracts.replaceVersion(
          id,
          access.userId,
          snapshot,
        );
        await this.audit.version(before, after);
        return after;
      },
    );
  }
  submit(access: AccessContext, id: string, version: number) {
    return this.locks.withVersion(
      access,
      id,
      P.CONTRACT_WRITE,
      version,
      async (before, head) => {
        assertUnsigned(head);
        assertDraft(before.status);
        await this.artifacts.requireFiles(id);
        await this.contracts.setVersionStatus(
          id,
          access.userId,
          'ON_APPROVAL',
          this.clock.now(),
        );
        const after = await this.contracts.getVersion(
          access,
          id,
          P.CONTRACT_WRITE,
        );
        const changed = await this.contracts.save(head.id, access.userId, {
          status: 'ON_APPROVAL',
        });
        await this.audit.head(head, changed);
        await this.audit.version(before, after);
        return after;
      },
    );
  }
}
