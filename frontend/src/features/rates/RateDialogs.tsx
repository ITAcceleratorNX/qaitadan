import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import type { RoleRateCardResponse } from '../../shared/api/schema';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { requiredText } from '../../shared/lib/schema';
import { Button } from '../../shared/ui/Button';
import { StatusBadge } from '../../shared/ui/Feedback';
import { Form, FormActions, TextAreaField } from '../../shared/ui/form';
import { LoadMore } from '../../shared/ui/LoadMore';
import { Modal } from '../../shared/ui/Modal';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { useToast } from '../../shared/ui/Toast';
import { VersionHistory } from '../../shared/ui/Versions';
import { useReferences } from '../references/ReferencesContext';
import { ratesApi } from './api';
import { RateAmounts } from './format';

const scopeOf = (card: RoleRateCardResponse) =>
  `${card.specialization?.name ?? card.projectRole?.name ?? 'Не задано'} · ${card.direction?.name ?? 'Все направления'}`;

/** Все версии ставки этой области, только чтение: автор, дата, основание. */
export function RateHistoryModal({
  card,
  onClose,
}: {
  card: RoleRateCardResponse;
  onClose: () => void;
}) {
  const { label } = useReferences();
  const { items, total, isPending, error, loadMore } = usePagedQuery(
    [...ratesApi.key, 'history', card.id],
    (page, signal) => ratesApi.history(card.id, page, signal),
    { sensitive: true },
  );
  return (
    <Modal title="История ставки" onClose={onClose}>
      <p className="hint">{scopeOf(card)}</p>
      <ProtectedError error={error} />
      {error ? null : isPending ? (
        <Loading />
      ) : (
        <VersionHistory
          versions={items}
          renderBody={(version) => (
            <>
              <div>
                {label('paymentScheme', version.scheme)}
                {!version.isActive && (
                  <>
                    {' '}
                    <StatusBadge>Архив</StatusBadge>
                  </>
                )}
              </div>
              <RateAmounts card={version} />
            </>
          )}
        />
      )}
      <LoadMore shown={items.length} total={total} onClick={loadMore} />
      <div className="modal-actions">
        <Button variant="secondary" onClick={onClose}>
          Закрыть
        </Button>
      </div>
    </Modal>
  );
}

const reasonSchema = z.object({ reason: requiredText(1000) });
type ReasonForm = z.infer<typeof reasonSchema>;

/** Архив и восстановление ставки — с основанием, оно попадает в журнал. */
export function RateActiveModal({
  card,
  onClose,
}: {
  card: RoleRateCardResponse;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const archive = card.isActive;
  const form = useForm<ReasonForm>({
    resolver: zodResolver(reasonSchema),
    defaultValues: { reason: '' },
  });
  const save = useMutation({
    mutationFn: ({ reason }: ReasonForm) =>
      ratesApi.setActive(card.id, !archive, reason.trim()),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ratesApi.key });
      toast.success(
        archive ? 'Ставка перенесена в архив' : 'Ставка восстановлена',
      );
      onClose();
    },
  });
  return (
    <Modal
      title={archive ? 'Перенести ставку в архив?' : 'Восстановить ставку?'}
      onClose={onClose}
    >
      <p className="hint">
        {scopeOf(card)}.{' '}
        {archive
          ? 'Ставку нельзя будет взять шаблоном для новых условий; сохранённые условия сотрудников не изменятся.'
          : 'Ставку снова можно будет взять шаблоном.'}
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <TextAreaField
          control={form.control}
          name="reason"
          label="Основание"
          maxLength={1000}
          required
        />
        <FormActions
          onCancel={onClose}
          submitLabel={archive ? 'В архив' : 'Восстановить'}
          danger={archive}
        />
      </Form>
    </Modal>
  );
}
