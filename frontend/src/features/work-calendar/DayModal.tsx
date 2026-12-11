import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { formatDate } from '../../shared/lib/format';
import { Modal } from '../../shared/ui/Modal';
import { useToast } from '../../shared/ui/Toast';
import {
  CheckboxField,
  DateField,
  Form,
  FormActions,
  TextField,
} from '../../shared/ui/form';
import { calendarApi } from './api';
import { daySchema, type DayForm } from './schema';

export type Editing =
  { date: string; isWorking: boolean; name: string } | 'new';

export function DayModal({
  editing,
  year,
  onClose,
}: {
  editing: Editing;
  year: number;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const form = useForm<DayForm>({
    resolver: zodResolver(daySchema),
    defaultValues:
      editing === 'new' ? { date: '', isWorking: false, name: '' } : editing,
  });
  return (
    <Modal
      title={
        editing === 'new' ? 'Исключение календаря' : formatDate(editing.date)
      }
      onClose={onClose}
    >
      <p className="hint">
        По умолчанию рабочие дни — с понедельника по пятницу. Исключение
        отмечает праздник, перенос или рабочую субботу. Если отметка совпадает с
        обычным графиком, исключение снимается. Подтверждённый месяц менять
        нельзя.
      </p>
      <Form
        form={form}
        onSubmit={async ({ date, isWorking, name }) => {
          await calendarApi.setDay(date, isWorking, name.trim() || null);
          await queryClient.invalidateQueries({ queryKey: calendarApi.key });
          toast.success('Календарь обновлён');
          onClose();
        }}
      >
        <DateField
          control={form.control}
          name="date"
          label="Дата"
          required
          min={`${String(year)}-01-01`}
          max={`${String(year)}-12-31`}
          disabled={editing !== 'new'}
        />
        <CheckboxField
          control={form.control}
          name="isWorking"
          label="Рабочий день"
        />
        <TextField
          control={form.control}
          name="name"
          label="Название"
          maxLength={200}
          placeholder="Наурыз, перенос выходного"
        />
        <FormActions onCancel={onClose} />
      </Form>
    </Modal>
  );
}
