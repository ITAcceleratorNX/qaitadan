import { useQuery } from '@tanstack/react-query';
import { useWatch, type Control } from 'react-hook-form';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import {
  FieldRow,
  SelectField,
  TextAreaField,
  TextField,
} from '../../shared/ui/form';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { CLIENTS_KEY, clientsApi } from './api';
import type { ClientForm } from './schema';

const REASONS: Record<string, string> = {
  NAME: 'название',
  BIN_IIN: 'БИН/ИИН',
  PHONE: 'телефон',
  EMAIL: 'e-mail',
};

/**
 * Возможные дубли: название без формы собственности, БИН/ИИН, телефон и e-mail.
 * Совпадение — только предупреждение, записи не объединяются. О клиенте вне
 * доступа сообщается нейтрально: backend не раскрывает, кто это.
 */
export function SimilarClients({
  name,
  binIin,
  exceptId,
}: {
  name: string;
  binIin?: string;
  exceptId?: string;
}) {
  const { can } = useAuth();
  // Строки, а не объект: новый объект на каждый рендер перезапускал бы задержку
  const probe = {
    name: useDebouncedValue(name.trim()),
    binIin: useDebouncedValue(binIin?.trim() ?? ''),
  };
  const enabled =
    can('client.write') &&
    (probe.name.length >= 3 || /^\d{12}$/.test(probe.binIin));
  const { data } = useQuery({
    queryKey: [...CLIENTS_KEY, 'duplicates', probe, exceptId],
    queryFn: ({ signal }) =>
      clientsApi.duplicates(
        {
          name: probe.name || null,
          binIin: /^\d{12}$/.test(probe.binIin) ? probe.binIin : null,
          exceptId: exceptId ?? null,
        },
        signal,
      ),
    enabled,
  });
  if (!enabled || !data) return null;
  return (
    <>
      {data.visible.length > 0 && (
        <p className="hint" role="status">
          Возможные дубли:{' '}
          {data.visible
            .map(
              (client) =>
                `${client.name} (${client.reasons
                  .map((reason) => REASONS[reason] ?? reason)
                  .join(', ')})`,
            )
            .join('; ')}
          . Проверьте, не тот ли это клиент.
        </p>
      )}
      {data.hidden && (
        <p className="error-banner" role="status">
          Похожий клиент уже есть в системе, но недоступен вам. Создать его
          повторно нельзя — обратитесь к руководителю.
        </p>
      )}
    </>
  );
}

/** Поля клиента: общие данные и реквизиты. Реквизиты для новой заявки не нужны. */
export function ClientFields({
  control,
  exceptId,
}: {
  control: Control<ClientForm>;
  exceptId?: string;
}) {
  const { options } = useReferences();
  const [name, binIin] = useWatch({ control, name: ['name', 'binIin'] });
  return (
    <>
      <TextField
        control={control}
        name="name"
        label="Название или ФИО"
        required
      />
      <SimilarClients name={name} binIin={binIin} exceptId={exceptId} />
      <SelectField
        control={control}
        name="type"
        label="Тип клиента"
        required
        options={options('clientType')}
      />
      <FieldRow>
        <TextField
          control={control}
          name="legalName"
          label="Юридическое наименование"
        />
        <TextField
          control={control}
          name="binIin"
          label="БИН/ИИН"
          inputMode="numeric"
          maxLength={12}
        />
      </FieldRow>
      <TextField control={control} name="address" label="Адрес" />
      <FieldRow>
        <TextField control={control} name="bankName" label="Банк" />
        <TextField control={control} name="bic" label="БИК" />
      </FieldRow>
      <TextField control={control} name="iban" label="IBAN" />
      <TextAreaField
        control={control}
        name="notes"
        label="Заметки"
        maxLength={2000}
      />
    </>
  );
}
