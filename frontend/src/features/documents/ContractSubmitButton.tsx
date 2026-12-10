import { useQuery } from '@tanstack/react-query';
import { Button } from '../../shared/ui/Button';
import { DOCUMENTS_KEY, documentsApi } from './api';

export function ContractSubmitButton({
  dealId,
  versionId,
  disabled,
  onSend,
}: {
  dealId?: string | null;
  versionId: string;
  disabled: boolean;
  onSend: () => void;
}) {
  const files = useQuery({
    queryKey: [...DOCUMENTS_KEY, 'files', dealId],
    queryFn: ({ signal }) => documentsApi.files(dealId ?? '', signal),
    enabled: !!dealId,
  });
  const types = new Set(
    files.data
      ?.filter((file) => file.contractVersionId === versionId)
      .map((file) => file.type),
  );
  const missing = [];
  if (!types.has('CONTRACT_DRAFT')) missing.push('редакцию договора');
  if (!types.has('APPENDIX')) missing.push('приложение с объёмами');
  let hint = '';
  if (!dealId || files.isError) hint = 'Не удалось проверить файлы редакции.';
  else if (files.isPending) hint = 'Проверяем файлы редакции…';
  else if (missing.length) hint = 'Прикрепите ' + missing.join(' и ') + '.';
  return (
    <>
      <Button disabled={disabled || !!hint} onClick={onSend}>
        Передать на согласование
      </Button>
      {hint && (
        <p className="hint" role="status">
          {hint}
        </p>
      )}
    </>
  );
}
