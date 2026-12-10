import { api, unwrap } from '../../shared/api/client';
import { fetchAll, type PageRequest } from '../../shared/api/page';
import type {
  CreateContractDto,
  ReplaceContractVersionDto,
  CreateTemplateDto,
  ReviewDto,
  UploadFileDto,
  paths,
} from '../../shared/api/schema';
export type ContractFilter = NonNullable<
  paths['/api/v1/contracts']['get']['parameters']['query']
>;
export const DOCUMENTS_KEY = ['documents'] as const;
const path = (id: string) => ({ params: { path: { id } } });
export const documentsApi = {
  list: (
    filter: Omit<ContractFilter, 'page' | 'limit'>,
    page: PageRequest,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET('/api/v1/contracts', {
        params: { query: { ...filter, ...page } },
        signal,
      }),
    ),
  get: (id: string, signal?: AbortSignal) =>
    unwrap(api.GET('/api/v1/contracts/{id}', { ...path(id), signal })),
  forDeal: (dealId: string, signal?: AbortSignal) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/deals/{id}/contracts', {
          params: { path: { id: dealId }, query: page },
          signal,
        }),
      ),
    ),
  create: (body: CreateContractDto) =>
    unwrap(api.POST('/api/v1/contracts', { body })),
  versions: (id: string, signal?: AbortSignal) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/contracts/{id}/versions', {
          params: { path: { id }, query: page },
          signal,
        }),
      ),
    ),
  revision: (id: string, version: number) =>
    unwrap(
      api.POST('/api/v1/contracts/{id}/versions', {
        ...path(id),
        body: { version },
      }),
    ),
  replace: (
    id: string,
    version: number,
    body: Omit<ReplaceContractVersionDto, 'version'>,
  ) =>
    unwrap(
      api.PUT('/api/v1/contract-versions/{id}', {
        ...path(id),
        body: { ...body, version },
      }),
    ),
  submit: (id: string, version: number) =>
    unwrap(
      api.POST('/api/v1/contract-versions/{id}/submit', {
        ...path(id),
        body: { version },
      }),
    ),
  decide: (
    id: string,
    version: number,
    decision: 'APPROVED' | 'REJECTED',
    comment: string,
  ) =>
    unwrap(
      api.POST('/api/v1/contract-versions/{id}/approvals', {
        ...path(id),
        body: {
          version,
          decision,
          comment,
          bothPartiesAgreed: decision === 'APPROVED',
        },
      }),
    ),
  sign: (
    id: string,
    version: number,
    signedOn: string,
    signedDocumentId: string,
  ) =>
    unwrap(
      api.POST('/api/v1/contracts/{id}/sign', {
        ...path(id),
        body: { version, signedOn, signedDocumentId },
      }),
    ),
  number: (id: string, version: number, number: string) =>
    unwrap(
      api.PUT('/api/v1/contracts/{id}/number', {
        ...path(id),
        body: { version, number },
      }),
    ),
  reviews: (id: string, signal?: AbortSignal) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/contract-versions/{id}/reviews', {
          params: { path: { id }, query: page },
          signal,
        }),
      ),
    ),
  review: (id: string, body: ReviewDto) =>
    unwrap(
      api.POST('/api/v1/contract-versions/{id}/reviews', { ...path(id), body }),
    ),
  approvals: (id: string, signal?: AbortSignal) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/contract-versions/{id}/approvals', {
          params: { path: { id }, query: page },
          signal,
        }),
      ),
    ),
  templates: (signal?: AbortSignal) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/document-templates', {
          params: { query: page },
          signal,
        }),
      ),
    ),
  template: (body: CreateTemplateDto) =>
    unwrap(api.POST('/api/v1/document-templates', { body })),
  archiveTemplate: (id: string, version: number) =>
    unwrap(
      api.POST('/api/v1/document-templates/{id}/archive', {
        ...path(id),
        body: { version },
      }),
    ),
  files: (dealId: string, signal?: AbortSignal) =>
    fetchAll((page) =>
      unwrap(
        api.GET('/api/v1/private-files', {
          params: { query: { dealId, ...page } },
          signal,
        }),
      ),
    ),
  upload: (body: UploadFileDto) =>
    unwrap(api.POST('/api/v1/private-files', { body })),
  download: (id: string) =>
    unwrap(api.GET('/api/v1/private-files/{id}/download', path(id))),
  launch: (id: string, signal?: AbortSignal) =>
    unwrap(api.GET('/api/v1/contracts/{id}/launch', { ...path(id), signal })),
  retry: (id: string, attempts: number) =>
    unwrap(
      api.POST('/api/v1/contracts/{id}/launch/retry', {
        ...path(id),
        body: { attempts },
      }),
    ),
};
export function fileBase64(file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024)
    return Promise.reject(new Error('Размер файла не должен превышать 5 МБ'));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = reader.result;
      if (typeof value !== 'string')
        reject(new Error('Не удалось прочитать файл'));
      else resolve(value.slice(value.indexOf(',') + 1));
    };
    reader.onerror = () => {
      reject(new Error('Не удалось прочитать файл'));
    };
    reader.readAsDataURL(file);
  });
}
export function saveDownload(file: {
  fileName: string;
  mimeType: string;
  base64: string;
}) {
  const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: file.mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = file.fileName;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
