import { DocumentPicker } from './DocumentPicker';
import { uploadProblem } from './documentRules';
import { useRefreshDocuments } from './useRefreshDocuments';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { UploadFileDto } from '../../shared/api/schema';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { Select } from '../../shared/ui/Select';
import { DOCUMENTS_KEY, documentsApi, fileBase64, saveDownload } from './api';
export const FILE_LABELS = {
  PROPOSAL: 'Файл КП',
  CONFIRMATION: 'Подтверждение клиента',
  CONTRACT_DRAFT: 'Редакция договора',
  APPENDIX: 'Приложение с объёмами',
  SIGNED: 'Подписанный комплект (PDF)',
  COMMENT: 'Материалы и заключения',
  TEMPLATE: 'Шаблон',
} as const;
type Purpose = UploadFileDto['type'];
export function FileManager({
  dealId,
  proposalId,
  contractVersionId,
  uploadTypes = [],
}: {
  dealId: string;
  proposalId?: string;
  contractVersionId?: string;
  uploadTypes?: Purpose[];
}) {
  const refresh = useRefreshDocuments();
  const [file, setFile] = useState<File>();
  const [type, setType] = useState<Purpose | ''>('');
  const chosen = uploadTypes.find((value) => value === type) ?? uploadTypes[0];
  const problem = uploadProblem(file, chosen === 'SIGNED');
  const query = useQuery({
    queryKey: [...DOCUMENTS_KEY, 'files', dealId],
    queryFn: ({ signal }) => documentsApi.files(dealId, signal),
  });
  const files =
    query.data?.filter(
      (f) =>
        (!proposalId || f.proposalId === proposalId) &&
        (!contractVersionId || f.contractVersionId === contractVersionId),
    ) ?? [];
  const upload = useMutation({
    mutationFn: async () => {
      if (!file || !chosen) throw new Error('Выберите файл и его назначение');
      return documentsApi.upload({
        fileName: file.name,
        base64: await fileBase64(file),
        type: chosen,
        dealId,
        proposalId,
        contractVersionId,
      });
    },
    onError: refresh,
    onSuccess: async () => {
      setFile(undefined);
      await refresh();
    },
  });
  const download = useMutation({
    mutationFn: async (id: string) => {
      saveDownload(await documentsApi.download(id));
    },
  });
  return (
    <section className="card-section" aria-label="Файлы редакции">
      <h4>Файлы</h4>
      <ErrorBanner error={query.error ?? upload.error ?? download.error} />
      {query.isPending && <Loading />}
      {!query.isPending && !files.length && (
        <p className="hint">Файлов пока нет.</p>
      )}
      <ul className="plain-list">
        {files.map((f) => (
          <li key={f.id}>
            <span>
              {f.fileName}
              <small className="muted-line">
                {Object.entries(FILE_LABELS).find(
                  ([key]) => key === f.type,
                )?.[1] ?? f.type}
              </small>
            </span>
            <Button
              variant="secondary"
              disabled={download.isPending}
              onClick={() => {
                download.mutate(f.id);
              }}
            >
              Скачать
            </Button>
          </li>
        ))}
      </ul>
      {uploadTypes.length > 0 && (
        <div className="file-upload">
          <DocumentPicker
            file={file}
            onChange={setFile}
            signed={chosen === 'SIGNED'}
          />
          <Select
            aria-label="Назначение файла"
            value={chosen ?? ''}
            options={uploadTypes.map((value) => ({
              value,
              label: FILE_LABELS[value],
            }))}
            onChange={(value) => {
              const found = uploadTypes.find((item) => item === value);
              if (found) setType(found);
            }}
          />
          <Button
            disabled={!!problem || upload.isPending}
            onClick={() => {
              upload.mutate();
            }}
          >
            {upload.isPending ? 'Загрузка…' : 'Загрузить файл'}
          </Button>
          {file && problem && <p className="hint">{problem}</p>}
          <p className="hint">
            Новая загрузка добавляет файл к редакции. Подписанный комплект
            должен содержать договор и приложение.
          </p>
        </div>
      )}
    </section>
  );
}
