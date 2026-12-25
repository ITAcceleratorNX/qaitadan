import { api, unwrap } from '../../shared/api/client';
import type { PageRequest } from '../../shared/api/page';
import type {
  ProductionStatementChangeResponse,
  ProductionStatementCorrectionDto,
  ProductionStatementCorrectionLinkDto,
  ProductionStatementDiscrepancyResponse,
  ProductionStatementEventResponse,
  ProductionStatementFormDto,
  ProductionStatementLineResponse,
  ProductionStatementMonthResponse,
  ProductionStatementMoveDto,
  ProductionStatementRecipientResponse,
  ProductionStatementRemainderResponse,
  ProductionStatementResponse,
  ProductionStatementReturnDto,
  ProductionStatementSelectionResponse,
  ProductionStatementVersionResponse,
} from '../../shared/api/schema';
import { fileNameOf } from '../../shared/lib/download';
import { productionPayrollKey } from '../production-payroll/api';

export type StatementMonth = ProductionStatementMonthResponse;
export type Statement = ProductionStatementResponse;
export type StatementVersion = ProductionStatementVersionResponse;
export type StatementTotals = Statement['totals'];
export type StatementEvent = ProductionStatementEventResponse;
export type StatementRecipient = ProductionStatementRecipientResponse;
export type StatementSelection = ProductionStatementSelectionResponse;
export type StatementLine = ProductionStatementLineResponse;
export type StatementChange = ProductionStatementChangeResponse;
export type Remainder = ProductionStatementRemainderResponse;
export type Discrepancy = ProductionStatementDiscrepancyResponse;
export type Section = StatementLine['section'];

/** Версия, которую сейчас смотрят. */
export type VersionRef = { id: string; revision: number };
/** Отбор строк: на итоги всей ведомости он не влияет. */
export type StatementFilter = {
  projectId?: string;
  employeeId?: string;
  recipientType?: StatementRecipient['recipientType'];
  section?: Section;
  issues?: true;
};

/** Внутри ключа расчёта: правка источника перечитывает и расчёт, и ведомость. */
const statementsKey = [...productionPayrollKey, 'statements'] as const;
export const statementMonthKey = (directionId: string, month: string) =>
  [...statementsKey, 'month', directionId, month] as const;
export const versionKey = ({ id, revision }: VersionRef) =>
  [...statementsKey, id, revision] as const;
/** То, что меняется вместе со статусом: история, остатки, расхождения. */
export const stateKey = ({ id, version }: Statement) =>
  [...statementsKey, id, 'state', version] as const;

const ROOT = '/api/v1/finance/production-payroll/statements';
const ONE = `${ROOT}/{id}` as const;
const read = <Q extends object>(
  id: string,
  query: Q,
  signal?: AbortSignal,
) => ({
  params: { path: { id }, query },
  signal,
});
const write = <B extends object>(id: string, body: B) => ({
  params: { path: { id } },
  body,
});

/**
 * Ведомости Production (ТЗ 3.3 §6). Итоги, статусы и доступные действия считает сервер; в
 * браузере они только показываются.
 */
export const statementsApi = {
  month: (directionId: string, month: string, signal?: AbortSignal) =>
    unwrap(
      api.GET(`${ROOT}/months/{month}`, {
        params: { path: { month }, query: { directionId } },
        signal,
      }),
    ),
  form: (body: ProductionStatementFormDto) => unwrap(api.POST(ROOT, { body })),
  submit: (id: string, body: ProductionStatementMoveDto) =>
    unwrap(api.POST(`${ONE}/submit`, write(id, body))),
  return: (id: string, body: ProductionStatementReturnDto) =>
    unwrap(api.POST(`${ONE}/return`, write(id, body))),
  approve: (id: string, body: ProductionStatementMoveDto) =>
    unwrap(api.POST(`${ONE}/approve`, write(id, body))),
  close: (id: string, body: ProductionStatementMoveDto) =>
    unwrap(api.POST(`${ONE}/close`, write(id, body))),

  versions: (id: string, page: PageRequest, signal?: AbortSignal) =>
    unwrap(api.GET(`${ONE}/versions`, read(id, page, signal))),
  events: (id: string, page: PageRequest, signal?: AbortSignal) =>
    unwrap(api.GET(`${ONE}/events`, read(id, page, signal))),
  recipients: (
    { id, revision }: VersionRef,
    query: StatementFilter & PageRequest,
    signal?: AbortSignal,
  ) =>
    unwrap(
      api.GET(`${ONE}/recipients`, read(id, { ...query, revision }, signal)),
    ),
  selection: (
    { id, revision }: VersionRef,
    query: StatementFilter,
    signal?: AbortSignal,
  ) =>
    unwrap(api.GET(`${ONE}/totals`, read(id, { ...query, revision }, signal))),
  options: ({ id, revision }: VersionRef, signal?: AbortSignal) =>
    unwrap(api.GET(`${ONE}/options`, read(id, { revision }, signal))),
  lines: (
    { id, revision }: VersionRef,
    query: StatementFilter & PageRequest,
    signal?: AbortSignal,
  ) =>
    unwrap(api.GET(`${ONE}/lines`, read(id, { ...query, revision }, signal))),
  changes: (
    { id, revision }: VersionRef,
    query: { against: 'PREVIOUS' | 'RUN' } & PageRequest,
    signal?: AbortSignal,
  ) =>
    unwrap(api.GET(`${ONE}/changes`, read(id, { ...query, revision }, signal))),
  remainders: (id: string, page: PageRequest, signal?: AbortSignal) =>
    unwrap(api.GET(`${ONE}/carryovers`, read(id, page, signal))),
  discrepancies: (id: string, page: PageRequest, signal?: AbortSignal) =>
    unwrap(api.GET(`${ONE}/discrepancies`, read(id, page, signal))),
  correct: (id: string, body: ProductionStatementCorrectionDto) =>
    unwrap(api.POST(`${ONE}/corrections`, write(id, body))),
  linkCorrection: (id: string, body: ProductionStatementCorrectionLinkDto) =>
    unwrap(api.POST(`${ONE}/corrections/existing`, write(id, body))),

  /** Вся версия без фильтров экрана; имя файла задаёт сервер. */
  exportXlsx: async ({ id, revision }: VersionRef) => {
    const { data, response } = await api.GET(`${ONE}/export`, {
      ...read(id, { revision }),
      parseAs: 'blob',
    });
    if (!data) throw new Error('Пустой ответ сервера');
    return { blob: data, name: fileNameOf(response, 'payroll.xlsx') };
  },
};
