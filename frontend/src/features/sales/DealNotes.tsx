import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import type { DealResponse } from '../../shared/api/schema';
import { requiredText } from '../../shared/lib/schema';
import { formatDateTime } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { StatusBadge } from '../../shared/ui/Feedback';
import { Modal } from '../../shared/ui/Modal';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import {
  Form,
  FormActions,
  SelectField,
  TextAreaField,
} from '../../shared/ui/form';
import { useToast } from '../../shared/ui/Toast';
import { useReferences } from '../references/ReferencesContext';
import { DEALS_KEY, dealsApi } from './api';
import { externalDataAt, type DealStage } from './stages';

const noteSchema = z.object({
  kind: z.enum(['NEED', 'COMMUNICATION', 'EXTERNAL_DATA', 'COMMENT']),
  text: requiredText(4000),
});
type NoteForm = z.infer<typeof noteSchema>;

/**
 * Потребности и коммуникации: дата, автор, этап. Записи только добавляются.
 * Внешние данные выделены — это расчёты и КП, сделанные вне CRM.
 */
export function DealNotes({
  deal,
  canWrite,
}: {
  deal: DealResponse;
  canWrite: boolean;
}) {
  const { label } = useReferences();
  const [adding, setAdding] = useState(false);
  const key = [...DEALS_KEY, deal.id, 'notes'];
  const { data, isPending, error } = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => dealsApi.notes(deal.id, signal),
  });
  return (
    <section className="card-section" aria-labelledby="deal-notes">
      <div className="card-section-head">
        <h3 id="deal-notes">Потребности и коммуникации</h3>
        {canWrite && (
          <Button
            variant="secondary"
            onClick={() => {
              setAdding(true);
            }}
          >
            Добавить запись
          </Button>
        )}
      </div>
      <ErrorBanner error={error} />
      {isPending ? (
        <Loading />
      ) : data?.length ? (
        <ol className="history-list">
          {data.map((note) => (
            <li key={note.id}>
              <div className="history-head">
                <StatusBadge
                  tone={note.kind === 'EXTERNAL_DATA' ? 'warning' : 'neutral'}
                >
                  {label('dealNoteKind', note.kind)}
                </StatusBadge>
                <span className="muted-line">
                  {formatDateTime(note.createdAt)} · {note.createdByName} ·{' '}
                  {label('dealStage', note.stage)}
                </span>
              </div>
              <p className="note-text">{note.text}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted-line">Записей пока нет</p>
      )}
      {adding && deal.stage && (
        <NoteModal
          dealId={deal.id}
          stage={deal.stage}
          onClose={() => {
            setAdding(false);
          }}
        />
      )}
    </section>
  );
}

function NoteModal({
  dealId,
  stage,
  onClose,
}: {
  dealId: string;
  stage: DealStage;
  onClose: () => void;
}) {
  const { options } = useReferences();
  const toast = useToast();
  const queryClient = useQueryClient();
  const form = useForm<NoteForm>({
    resolver: zodResolver(noteSchema),
    defaultValues: { kind: 'NEED', text: '' },
  });
  const save = useMutation({
    mutationFn: (values: NoteForm) => dealsApi.addNote(dealId, values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: [...DEALS_KEY, dealId, 'notes'],
      });
      toast.success('Запись добавлена');
      onClose();
    },
  });
  return (
    <Modal title="Новая запись" onClose={onClose}>
      <Form form={form} onSubmit={save.mutateAsync}>
        <SelectField
          control={form.control}
          name="kind"
          label="Тип записи"
          required
          options={options('dealNoteKind').filter(
            ({ value }) => value !== 'EXTERNAL_DATA' || externalDataAt(stage),
          )}
        />
        <TextAreaField
          control={form.control}
          name="text"
          label="Текст"
          required
          maxLength={4000}
        />
        <FormActions onCancel={onClose} submitLabel="Добавить" />
      </Form>
    </Modal>
  );
}
