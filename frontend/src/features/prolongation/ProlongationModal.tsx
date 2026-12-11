import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { formatDate, formatDateTime, today } from '../../shared/lib/format';
import { StatusBadge } from '../../shared/ui/Feedback';
import { Modal } from '../../shared/ui/Modal';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import {
  CheckboxField,
  Form,
  FormActions,
  SelectField,
  TextAreaField,
  TextField,
} from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { useAuth } from '../auth/AuthContext';
import { PROJECTS_KEY } from '../projects/api';
import {
  BLOCKER_LABELS,
  PREPARATION_LABELS,
  PROLONGATIONS_KEY,
  prolongationKey,
  prolongationsApi,
  refusalReasonsQuery,
  type ProlongationDetail,
} from './api';
import { ResultBadge } from './ResultBadge';
import {
  callBody,
  callSchema,
  decisionBody,
  decisionSchema,
  reportBody,
  reportSchema,
  toLocalInput,
  type CallForm,
  type DecisionForm,
  type ReportForm,
} from './schema';

const FIELD_LABELS: Record<string, string> = {
  reportReady: 'готовность отчёта',
  reportComment: 'комментарий к отчёту',
  reportUrl: 'ссылка на отчёт',
  callAt: 'дата созвона',
  callHeld: 'созвон проведён',
  callSummary: 'итоги',
  callFeedback: 'обратная связь',
  nextPlan: 'план',
  prolongationResult: 'итог',
  refusalReasonId: 'причина',
  refusalComment: 'комментарий',
  startsOn: 'начало',
  endsOn: 'окончание',
  prolongationDueOn: 'дата пролонгации',
};

/** Служебные поля журнала (автор, отметки времени, версия) в истории не показываются */
function historyFields(fields: readonly string[]) {
  const labels = fields
    .map((field) => FIELD_LABELS[field])
    .filter((label) => label !== undefined);
  return labels.length > 0 ? labels.join(', ') : 'изменения';
}

function useRefresh(periodId: string) {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: PROLONGATIONS_KEY }),
      client.invalidateQueries({ queryKey: prolongationKey(periodId) }),
      client.invalidateQueries({ queryKey: PROJECTS_KEY }),
    ]);
}

/**
 * Карточка пролонгации периода (§4, §6.1): отчёт, созвон, итог и история. Записывает
 * назначенный ответственный, пока итога нет; остальные видят карточку только для чтения.
 */
export function ProlongationModal({
  periodId,
  onClose,
}: {
  periodId: string;
  onClose: () => void;
}) {
  const { can } = useAuth();
  const card = useQuery({
    queryKey: prolongationKey(periodId),
    queryFn: ({ signal }) => prolongationsApi.get(periodId, signal),
  });
  const item = card.data;
  const editable =
    can('prolongation.write') && item?.result === 'PENDING' && !item.blocker;
  return (
    <Modal
      title={item ? `Пролонгация: ${item.projectName}` : 'Пролонгация'}
      onClose={onClose}
    >
      <ErrorBanner error={card.error} />
      {card.isPending && <Loading />}
      {item && (
        <>
          <Summary item={item} />
          <ReportSection item={item} editable={editable} onClose={onClose} />
          <CallSection item={item} editable={editable} onClose={onClose} />
          {editable && <Decision item={item} onClose={onClose} />}
          <History item={item} />
        </>
      )}
    </Modal>
  );
}

function Summary({ item }: { item: ProlongationDetail }) {
  return (
    <dl className="details-grid">
      <dt>Период</dt>
      <dd>
        №{item.seqNo}: {formatDate(item.startsOn)} — {formatDate(item.endsOn)}
      </dd>
      <dt>Дата пролонгации</dt>
      <dd>
        {formatDate(item.dueOn)}
        {item.overdue && (
          <>
            {' '}
            <StatusBadge tone="danger">Просрочено</StatusBadge>
          </>
        )}
      </dd>
      <dt>Ответственный</dt>
      <dd>
        {item.blocker ? (
          <StatusBadge tone="warning">
            {BLOCKER_LABELS[item.blocker] ?? item.blocker}
          </StatusBadge>
        ) : (
          (item.responsible?.fullName ?? '—')
        )}
      </dd>
      <dt>Задача</dt>
      <dd>
        {item.task
          ? `«Подготовить отчёт и созвон» до ${item.task.dueAt ? formatDateTime(item.task.dueAt) : '—'}`
          : `Будет поставлена ${formatDate(item.taskFrom)}`}
      </dd>
      <dt>Подготовка</dt>
      <dd>{PREPARATION_LABELS[item.preparation] ?? item.preparation}</dd>
      <dt>Итог</dt>
      <dd>
        <ResultBadge item={item} />
        {item.refusalReasonName && <div>Причина: {item.refusalReasonName}</div>}
        {item.refusalComment && (
          <div className="muted-line">{item.refusalComment}</div>
        )}
      </dd>
    </dl>
  );
}

function ReportSection({
  item,
  editable,
  onClose,
}: {
  item: ProlongationDetail;
  editable: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefresh(item.periodId);
  const notes = item.notes;
  const form = useForm<ReportForm>({
    resolver: zodResolver(reportSchema),
    defaultValues: {
      reportReady: notes?.reportReady ?? false,
      reportComment: notes?.reportComment ?? '',
      reportUrl: notes?.reportUrl ?? '',
    },
  });
  const save = useMutation({
    mutationFn: (values: ReportForm) =>
      prolongationsApi.report(
        item.periodId,
        reportBody(values, notes?.version ?? 0),
      ),
    onSuccess: async () => {
      await refresh();
      toast.success('Отчёт сохранён');
    },
    onError: () => refresh(),
  });
  if (!editable)
    return (
      <section className="card-section" aria-label="Отчёт">
        <h3>Предварительный отчёт</h3>
        <p>
          {notes?.reportReady ? 'Готов' : 'Не готов'}
          {notes?.reportUrl && (
            <>
              {' · '}
              <a href={notes.reportUrl} target="_blank" rel="noreferrer">
                ссылка
              </a>
            </>
          )}
        </p>
        {notes?.reportComment && <p>{notes.reportComment}</p>}
      </section>
    );
  return (
    <section className="card-section" aria-label="Отчёт">
      <h3>Предварительный отчёт</h3>
      <Form form={form} onSubmit={save.mutateAsync}>
        <CheckboxField
          control={form.control}
          name="reportReady"
          label="Отчёт готов"
        />
        <TextField
          control={form.control}
          name="reportUrl"
          label="Ссылка на отчёт"
          maxLength={500}
        />
        <TextAreaField
          control={form.control}
          name="reportComment"
          label="Комментарий"
          maxLength={2000}
        />
        <FormActions onCancel={onClose} submitLabel="Сохранить отчёт" />
      </Form>
    </section>
  );
}

function CallSection({
  item,
  editable,
  onClose,
}: {
  item: ProlongationDetail;
  editable: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefresh(item.periodId);
  const notes = item.notes;
  const form = useForm<CallForm>({
    resolver: zodResolver(callSchema),
    defaultValues: {
      callAt: toLocalInput(notes?.callAt),
      callHeld: notes?.callHeld ?? false,
      callSummary: notes?.callSummary ?? '',
      callFeedback: notes?.callFeedback ?? '',
      nextPlan: notes?.nextPlan ?? '',
    },
  });
  const save = useMutation({
    mutationFn: (values: CallForm) =>
      prolongationsApi.call(
        item.periodId,
        callBody(values, notes?.version ?? 0),
      ),
    onSuccess: async () => {
      await refresh();
      toast.success('Созвон сохранён, событие в календаре обновлено');
    },
    onError: () => refresh(),
  });
  if (!editable)
    return (
      <section className="card-section" aria-label="Созвон">
        <h3>Созвон с клиентом</h3>
        <p>
          {notes?.callAt ? formatDateTime(notes.callAt) : 'Дата не назначена'}
          {notes?.callHeld ? ' · проведён' : ''}
        </p>
        {notes?.callSummary && <p>Итоги: {notes.callSummary}</p>}
        {notes?.callFeedback && <p>Обратная связь: {notes.callFeedback}</p>}
        {notes?.nextPlan && <p>План: {notes.nextPlan}</p>}
      </section>
    );
  return (
    <section className="card-section" aria-label="Созвон">
      <h3>Созвон с клиентом</h3>
      <Form form={form} onSubmit={save.mutateAsync}>
        <TextField
          control={form.control}
          name="callAt"
          label="Дата и время (событие в календаре)"
          type="datetime-local"
        />
        <CheckboxField
          control={form.control}
          name="callHeld"
          label="Созвон проведён"
        />
        <TextAreaField
          control={form.control}
          name="callSummary"
          label="Итоги"
          maxLength={4000}
        />
        <TextAreaField
          control={form.control}
          name="callFeedback"
          label="Обратная связь"
          maxLength={4000}
        />
        <TextAreaField
          control={form.control}
          name="nextPlan"
          label="План на следующий месяц"
          maxLength={4000}
        />
        <FormActions onCancel={onClose} submitLabel="Сохранить созвон" />
      </Form>
    </section>
  );
}

/** Итог — по идущему периоду; до его начала вместо формы подсказка (сервер проверяет то же). */
function Decision({
  item,
  onClose,
}: {
  item: ProlongationDetail;
  onClose: () => void;
}) {
  if (item.startsOn > today())
    return (
      <section className="card-section" aria-label="Итог">
        <h3>Итог переговоров</h3>
        <p className="hint">
          Период начнётся {formatDate(item.startsOn)}. Итог записывается по
          идущему периоду.
        </p>
      </section>
    );
  return <DecisionSection item={item} onClose={onClose} />;
}

function DecisionSection({
  item,
  onClose,
}: {
  item: ProlongationDetail;
  onClose: () => void;
}) {
  // «Продлён» — после проведённого созвона; отказ можно записать и без него
  const callHeld = item.notes?.callHeld ?? false;
  const toast = useToast();
  const refresh = useRefresh(item.periodId);
  const reasons = useQuery(refusalReasonsQuery);
  const form = useForm<DecisionForm>({
    resolver: zodResolver(decisionSchema),
    defaultValues: {
      result: callHeld ? 'EXTENDED' : 'NOT_EXTENDED',
      refusalReasonId: '',
      comment: '',
    },
  });
  const result = form.watch('result');
  const save = useMutation({
    mutationFn: (values: DecisionForm) =>
      prolongationsApi.decide(
        item.periodId,
        decisionBody(values, item.periodVersion),
      ),
    onSuccess: async () => {
      await refresh();
      toast.success('Итог пролонгации записан');
      onClose();
    },
    onError: () => refresh(),
  });
  return (
    <section className="card-section" aria-label="Итог">
      <h3>Итог переговоров</h3>
      <p className="muted-line">
        «Продлён» — договорённость, а не подписание: следующий период создаётся
        с датами по договору, условия подтверждаются через КП и документы.
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <SelectField
          control={form.control}
          name="result"
          label="Итог"
          required
          options={[
            ...(callHeld ? [{ value: 'EXTENDED', label: 'Продлён' }] : []),
            { value: 'NOT_EXTENDED', label: 'Не продлён' },
          ]}
        />
        {!callHeld && (
          <p className="hint">
            «Продлён» станет доступен, когда созвон будет отмечен проведённым.
          </p>
        )}
        {result === 'NOT_EXTENDED' && (
          <>
            <SelectField
              control={form.control}
              name="refusalReasonId"
              label="Причина непродления"
              required
              placeholder="Выберите причину"
              options={(reasons.data ?? []).map(({ id, name }) => ({
                value: id,
                label: name,
              }))}
            />
            <TextAreaField
              control={form.control}
              name="comment"
              label="Комментарий"
              maxLength={2000}
            />
          </>
        )}
        <FormActions onCancel={onClose} submitLabel="Записать итог" />
      </Form>
    </section>
  );
}

function History({ item }: { item: ProlongationDetail }) {
  if (item.history.length === 0) return null;
  return (
    <section className="card-section" aria-label="История">
      <h3>История</h3>
      <ul>
        {item.history.map((h) => (
          <li key={h.id}>
            {formatDateTime(h.occurredAt)} · {h.actorName ?? 'Система'} ·{' '}
            {h.subject === 'PERIOD' ? 'период' : 'подготовка'}:{' '}
            {historyFields(h.fields)}
          </li>
        ))}
      </ul>
    </section>
  );
}
