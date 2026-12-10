import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { useAuth } from '../auth/AuthContext';
import { DOCUMENTS_KEY, documentsApi } from './api';
const LABELS: Record<string, string> = {
  NOT_REQUESTED: 'Задание ещё не создано',
  PENDING: 'Проект создаётся…',
  SUCCEEDED: 'Проект создан',
  FAILED: 'Ошибка запуска проекта',
};
export function ProjectLaunch({ contractId }: { contractId: string }) {
  const client = useQueryClient();
  const { can } = useAuth();
  const key = [...DOCUMENTS_KEY, 'launch', contractId];
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => documentsApi.launch(contractId, signal),
    refetchInterval: (q) => (q.state.data?.state === 'PENDING' ? 2000 : false),
  });
  const retry = useMutation({
    mutationFn: () => documentsApi.retry(contractId, query.data?.attempts ?? 0),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: key });
    },
  });
  return (
    <section className="card-section">
      <h4>Запуск проекта</h4>
      <ErrorBanner error={query.error ?? retry.error} />
      {query.isPending && <Loading />}
      {query.data && (
        <>
          <p role="status">{LABELS[query.data.state] ?? query.data.state}</p>
          {query.data.state === 'FAILED' && (
            <p className="hint">
              Подписание сохранено. Повторите запуск. Если ошибка повторится,
              сообщите руководителю.
            </p>
          )}
          {query.data.projectId &&
            (can('project.read') || can('project.scope.read')) && (
              <Link to={`/projects?project=${query.data.projectId}`}>
                Открыть проект
              </Link>
            )}
          {query.data.canRetry && query.data.state === 'FAILED' && (
            <Button
              disabled={retry.isPending}
              onClick={() => {
                retry.mutate();
              }}
            >
              {retry.isPending ? 'Выполняется…' : 'Повторить запуск'}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
