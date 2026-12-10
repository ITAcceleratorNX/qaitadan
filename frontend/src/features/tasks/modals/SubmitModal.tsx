import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { toDecimal } from '../../../shared/lib/schema';
import { Modal } from '../../../shared/ui/Modal';
import {
  DecimalField,
  Form,
  FormActions,
  TextAreaField,
  TextField,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { useReferences } from '../../references/ReferencesContext';
import { fileBase64 } from '../../documents/api';
import { tasksApi, type Task } from '../api';
import {
  MAX_FILE_BYTES,
  parseLinks,
  submitSchema,
  type SubmitForm,
} from '../schema';
import { isCounted } from '../statuses';
import { useRefreshTasks } from '../useRefreshTasks';

/** Больше строк длительности сервер не примет. */
const MAX_ITEMS = 200;
const MAX_FILES = 20;

/** Сколько строк длительности показать для введённого количества. */
function durationRows(quantity: string) {
  const value = toDecimal(quantity);
  if (!/^\d{1,3}$/.test(value)) return 0;
  return Math.min(parseInt(value, 10), MAX_ITEMS);
}

/**
 * Сдача версии результата (ADR-28 D3): описание, ссылки, файлы и количество. Если единица
 * требует длительность, на каждую штуку — строка с секундами. Сданная версия не меняется:
 * после возврата сдаётся новая.
 */
export function SubmitModal({
  task,
  onBehalf = false,
  onClose,
}: {
  task: Task;
  /** Постановщик сдаёт за исполнителя без учётной записи: без файлов, с основанием */
  onBehalf?: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useRefreshTasks();
  const { workUnits } = useReferences();
  const fileInput = useId();
  const unit = workUnits.find((u) => u.id === task.workUnitId);
  const tracksDuration = unit?.tracksDuration ?? false;
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string>();
  const form = useForm<SubmitForm>({
    resolver: zodResolver(submitSchema),
    defaultValues: {
      result: '',
      links: '',
      quantity: task.plannedVolume ?? '',
      durations: [],
      needsQuantity: Boolean(task.workUnitId),
      tracksDuration,
      planned: isCounted(task) ? (task.plannedVolume ?? '') : '',
      hasFiles: false,
      onBehalf,
      onBehalfReason: '',
    },
  });
  const durations = useFieldArray({ control: form.control, name: 'durations' });
  const quantity = useWatch({ control: form.control, name: 'quantity' });
  const rows = tracksDuration ? durationRows(quantity) : 0;
  const { fields, append, remove } = durations;
  useEffect(() => {
    if (fields.length < rows)
      append(
        Array.from({ length: rows - fields.length }, () => ({ seconds: '' })),
      );
    else if (fields.length > rows)
      remove(Array.from({ length: fields.length - rows }, (_, i) => rows + i));
  }, [rows, fields.length, append, remove]);

  const save = useMutation({
    mutationFn: async (values: SubmitForm) => {
      const content = {
        version: task.version,
        result: values.result.trim() || null,
        links: parseLinks(values.links),
        ...(task.workUnitId && { quantity: toDecimal(values.quantity) }),
        ...(tracksDuration && {
          items: values.durations.map(({ seconds }) => ({
            durationSeconds: parseInt(seconds, 10),
          })),
        }),
      };
      if (onBehalf)
        return tasksApi.submitOnBehalf(task.id, {
          ...content,
          onBehalfReason: values.onBehalfReason.trim(),
        });
      const fileIds: string[] = [];
      for (const file of files) {
        const uploaded = await tasksApi.upload(task.id, {
          fileName: file.name,
          base64: await fileBase64(file),
        });
        fileIds.push(uploaded.id);
      }
      return tasksApi.submit(task.id, { ...content, fileIds });
    },
    onSuccess: async () => {
      await refresh();
      toast.success('Работа сдана на проверку');
      onClose();
    },
    onError: () => refresh(),
  });

  return (
    <Modal
      title={onBehalf ? 'Сдать за исполнителя' : 'Сдать работу'}
      onClose={onClose}
    >
      <Form form={form} onSubmit={save.mutateAsync}>
        {onBehalf && (
          <TextAreaField
            control={form.control}
            name="onBehalfReason"
            label="Почему сдаёте за исполнителя"
            maxLength={2000}
            required
          />
        )}
        <TextAreaField
          control={form.control}
          name="result"
          label="Результат"
          maxLength={4000}
        />
        <TextAreaField
          control={form.control}
          name="links"
          label="Ссылки, по одной в строке (https://…)"
        />
        {/* Файлы загружает только сам исполнитель */}
        {!onBehalf && (
          <div className="field">
            <label htmlFor={fileInput}>
              Файлы: PDF, DOCX, PNG, JPEG, WebP до 5 МБ
            </label>
            <input
              id={fileInput}
              type="file"
              multiple
              accept=".pdf,.docx,image/png,image/jpeg,image/webp"
              onChange={(event) => {
                const chosen = Array.from(event.target.files ?? []);
                const tooBig = chosen.find((f) => f.size > MAX_FILE_BYTES);
                const error = tooBig
                  ? `«${tooBig.name}» больше 5 МБ`
                  : chosen.length > MAX_FILES
                    ? `Не больше ${String(MAX_FILES)} файлов`
                    : undefined;
                setFileError(error);
                const accepted = error ? [] : chosen;
                setFiles(accepted);
                form.setValue('hasFiles', accepted.length > 0);
              }}
            />
            {fileError && (
              <div className="field-error" role="alert">
                {fileError}
              </div>
            )}
          </div>
        )}
        {task.workUnitId && (
          <DecimalField
            control={form.control}
            name="quantity"
            label={`Сдано, ${unit?.name ?? 'количество'}`}
            required
          />
        )}
        {durations.fields.map((field, index) => (
          <TextField
            key={field.id}
            control={form.control}
            name={`durations.${index}.seconds`}
            label={`Длительность ${String(index + 1)}-й штуки, сек.`}
            inputMode="numeric"
            required
          />
        ))}
        <FormActions
          onCancel={onClose}
          submitLabel="Сдать"
          disabled={Boolean(fileError)}
        />
      </Form>
    </Modal>
  );
}
