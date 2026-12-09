import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Modal } from '../../shared/ui/Modal';
import {
  DateField,
  DecimalField,
  FieldRow,
  Form,
  FormActions,
  MoneyField,
  TextAreaField,
  TextField,
} from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { profileApi, type Profile } from './api';
import {
  profileBody,
  profileSchema,
  profileValues,
  type ProfileForm,
} from './schema';

/**
 * Черновик новой версии профиля: создание (от действующей версии) или правка
 * черновика. Действующая версия не меняется, пока черновик не активируют.
 */
export function ProfileModal({
  draft,
  current,
  onClose,
}: {
  /** Правка этого черновика; без него — новый черновик */
  draft?: Profile;
  /** Действующая версия: её значения — начало нового черновика */
  current?: Profile | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const form = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    defaultValues: profileValues(draft ?? current),
  });
  const { control } = form;
  const save = useMutation({
    mutationFn: (values: ProfileForm) =>
      draft
        ? profileApi.update(draft.id, draft.version, profileBody(values))
        : profileApi.create(profileBody(values)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: profileApi.key });
      toast.success(draft ? 'Черновик сохранён' : 'Черновик создан');
      onClose();
    },
  });

  return (
    <Modal
      title={draft ? 'Черновик профиля' : 'Новая версия профиля'}
      onClose={onClose}
    >
      <p className="hint">
        Черновик не действует, пока его не активируют. Дата начала — позже
        начала действующей версии; прежние версии не переписываются.
      </p>
      <Form form={form} onSubmit={save.mutateAsync}>
        <FieldRow>
          <TextField control={control} name="name" label="Название" required />
          <DateField
            control={control}
            name="effectiveFrom"
            label="Действует с"
            required
          />
        </FieldRow>
        <FieldRow>
          <TextField
            control={control}
            name="plannedProjectsCount"
            label="Плановое число проектов"
            inputMode="numeric"
            required
          />
          <MoneyField
            control={control}
            name="avgAgencyCheck"
            label="Средний чек агентства"
            required
          />
        </FieldRow>
        <FieldRow>
          <DecimalField
            control={control}
            name="taxRate"
            label="Налоговая ставка, %"
            required
          />
          <MoneyField
            control={control}
            name="monthlyAdminExpenses"
            label="Адм. расходы за месяц"
            required
          />
        </FieldRow>
        <p className="muted-line">
          Плановую выручку (число проектов × средний чек) посчитает система
          после сохранения. Административные расходы — общая сумма, без
          детализации по людям.
        </p>
        <TextAreaField
          control={control}
          name="reason"
          label="Основание изменения"
          required
          maxLength={1000}
        />
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
