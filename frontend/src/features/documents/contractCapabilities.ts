import type {
  ContractResponse,
  ContractVersionResponse,
  UploadFileDto,
} from '../../shared/api/schema';
import type { Permission } from '../auth/AuthContext';

/** Исторические редакции доступны только для просмотра. Подписание — по последней согласованной. */
export function contractCapabilities(
  head: ContractResponse,
  version: ContractVersionResponse,
  latestId: string | undefined,
  can: (permission: Permission) => boolean,
) {
  const unsigned = ['DRAFT', 'ON_APPROVAL'].includes(head.status);
  const current = unsigned && version.id === latestId;
  const write = current && can('contract.write');
  const sign =
    current &&
    head.status === 'ON_APPROVAL' &&
    version.status === 'APPROVED' &&
    head.currentVersionId === version.id &&
    can('contract.sign');
  const uploadTypes: UploadFileDto['type'][] = [];
  if (write && version.status === 'DRAFT')
    uploadTypes.push('CONTRACT_DRAFT', 'APPENDIX');
  if (write) uploadTypes.push('COMMENT');
  if (sign) uploadTypes.push('SIGNED');
  return {
    unsigned,
    historical: version.id !== latestId,
    terms:
      write &&
      version.status === 'DRAFT' &&
      !!version.currency &&
      version.items.every(
        (i) => i.source !== undefined && i.unitPrice !== undefined,
      ),
    submit: write && version.status === 'DRAFT',
    datesReady: !!version.startsOn && !!version.endsOn,
    review: write,
    revise: write && ['REJECTED', 'APPROVED'].includes(version.status),
    decide:
      current && version.status === 'ON_APPROVAL' && can('contract.approve'),
    number: unsigned && can('contract.number.write'),
    sign,
    uploadTypes,
  };
}
export type ContractCapabilities = ReturnType<typeof contractCapabilities>;
