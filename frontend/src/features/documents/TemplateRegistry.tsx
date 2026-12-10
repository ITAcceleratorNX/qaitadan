import { DocumentPicker } from './DocumentPicker';
import { uploadProblem } from './documentRules';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, useRef } from 'react';
import { useForm } from 'react-hook-form';
import type { TemplateResponse } from '../../shared/api/schema';
import { formatDate, today } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { useConfirm } from '../../shared/ui/ConfirmDialog';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { Modal } from '../../shared/ui/Modal';
import { Form, FormActions, TextField, DateField } from '../../shared/ui/form';
import { useAuth } from '../auth/AuthContext';
import { DOCUMENTS_KEY, documentsApi, fileBase64, saveDownload } from './api';
import { templateSchema, type TemplateValues } from './schema';
import { useRefreshDocuments } from './useRefreshDocuments';
export function TemplateRegistry() {
  const { can } = useAuth();
  const confirm = useConfirm();
  const refresh = useRefreshDocuments();
  const [editing, setEditing] = useState<{ base?: TemplateResponse }>();
  const query = useQuery({
    queryKey: [...DOCUMENTS_KEY, 'templates'],
    queryFn: ({ signal }) => documentsApi.templates(signal),
  });
  const archive = useMutation({
    mutationFn: async (t: TemplateResponse) => {
      if (
        await confirm({
          title: 'Архивировать шаблон',
          message: 'Версия останется доступна в истории договоров.',
          confirmLabel: 'Архивировать',
        })
      )
        return documentsApi.archiveTemplate(t.id, t.version);
      return null;
    },
    onSuccess: refresh,
  });
  const download = useMutation({
    mutationFn: async (id: string) => {
      saveDownload(await documentsApi.download(id));
    },
  });
  return (
    <section>
      <div className="card-section-head">
        <h2>Шаблоны документов</h2>
        {can('document_templates.write') && (
          <Button
            onClick={() => {
              setEditing({});
            }}
          >
            Добавить шаблон
          </Button>
        )}
      </div>
      <p className="hint">
        Загрузите утверждённый заказчиком шаблон. Юридический текст система не
        составляет.
      </p>
      <ErrorBanner error={query.error ?? archive.error ?? download.error} />
      {query.isPending && <Loading />}
      <ul className="history-list">
        {query.data?.map((t) => (
          <li key={t.id}>
            <strong>
              {t.name} · версия {t.versionNo}
            </strong>
            <p>
              {t.isActive ? 'Действует' : 'Архив'} · с {formatDate(t.validFrom)}
              {t.validTo ? ` по ${formatDate(t.validTo)}` : ''}
            </p>
            <div className="modal-actions">
              <Button
                variant="secondary"
                disabled={download.isPending}
                onClick={() => {
                  download.mutate(t.documentId);
                }}
              >
                Скачать шаблон
              </Button>
              {can('document_templates.write') && (
                <>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setEditing({ base: t });
                    }}
                  >
                    Новая версия
                  </Button>
                  {t.isActive && (
                    <Button
                      variant="secondary"
                      disabled={archive.isPending}
                      onClick={() => {
                        archive.mutate(t);
                      }}
                    >
                      В архив
                    </Button>
                  )}
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      {query.data?.length === 0 && (
        <p className="hint">Шаблоны ещё не предоставлены.</p>
      )}
      {editing && (
        <TemplateModal
          base={editing.base}
          onClose={() => {
            setEditing(undefined);
          }}
        />
      )}
    </section>
  );
}
function TemplateModal({
  base,
  onClose,
}: {
  base?: TemplateResponse;
  onClose: () => void;
}) {
  const refresh = useRefreshDocuments();
  const requestKey = useRef(crypto.randomUUID());
  const [file, setFile] = useState<File>();
  const form = useForm<TemplateValues>({
    resolver: zodResolver(templateSchema),
    defaultValues: { name: base?.name ?? '', validFrom: today(), validTo: '' },
  });
  const save = useMutation({
    mutationFn: async (values: TemplateValues) => {
      if (!file) throw new Error('Выберите файл шаблона');
      const uploaded = await documentsApi.upload({
        type: 'TEMPLATE',
        fileName: file.name,
        base64: await fileBase64(file),
      });
      return documentsApi.template({
        ...values,
        documentId: uploaded.id,
        validTo: values.validTo || null,
        templateKey: base?.templateKey,
        requestKey: requestKey.current,
      });
    },
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  return (
    <Modal
      title={base ? 'Новая версия шаблона' : 'Добавить шаблон'}
      onClose={onClose}
    >
      <Form form={form} onSubmit={save.mutateAsync}>
        <TextField
          control={form.control}
          name="name"
          label="Название"
          required
          maxLength={200}
        />
        <DateField
          control={form.control}
          name="validFrom"
          label="Действует с"
          required
        />
        <DateField control={form.control} name="validTo" label="Действует по" />
        <DocumentPicker file={file} onChange={setFile} />
        {uploadProblem(file) && <p className="hint">{uploadProblem(file)}</p>}
        <FormActions
          disabled={!!uploadProblem(file)}
          onCancel={onClose}
          submitLabel="Сохранить версию"
        />
      </Form>
    </Modal>
  );
}
