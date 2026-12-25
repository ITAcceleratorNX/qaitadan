import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  EmployeeResponse,
  SalaryDirectionsResponse,
} from '../../shared/api/schema';
import { SENSITIVE } from '../../shared/api/sensitive';
import { formatDateTime } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { Disclosure } from '../../shared/ui/Disclosure';
import { Loading, ProtectedError } from '../../shared/ui/QueryState';
import { formatMonth } from '../accruals/format';
import { useReferences } from '../references/ReferencesContext';
import { salaryDirectionsApi } from './api';
import { SalaryDirectionDialog } from './SalaryDirectionDialog';

/**
 * В чьей ведомости учитывается общий оклад (ТЗ 3.3 §4). Блок нужен, только если у сотрудника
 * несколько направлений и хотя бы одно платит по ведомости Production.
 */
export function SalaryDirectionSection({
  employee,
  canWrite,
}: {
  employee: EmployeeResponse;
  canWrite: boolean;
}) {
  const { directions } = useReferences();
  const isNeeded =
    employee.directions.length > 1 &&
    employee.directions.some(({ id }) =>
      directions.some((d) => d.id === id && !d.adwavePay),
    );
  const query = useQuery({
    ...SENSITIVE,
    queryKey: salaryDirectionsApi.key(employee.id),
    queryFn: ({ signal }) => salaryDirectionsApi.view(employee.id, signal),
    enabled: isNeeded,
  });
  const [isOpen, setIsOpen] = useState(false);
  if (!isNeeded) return null;
  const { data } = query;
  return (
    <section className="card-section" aria-labelledby="salary-direction">
      <div className="card-section-head">
        <h3 id="salary-direction">Кто выплачивает оклад</h3>
        {canWrite && data && (
          <Button
            size="sm"
            variant={data.currentDirectionId ? 'secondary' : 'primary'}
            onClick={() => {
              setIsOpen(true);
            }}
          >
            {data.currentDirectionId ? 'Изменить' : 'Выбрать направление'}
          </Button>
        )}
      </div>
      <ProtectedError error={query.error} />
      {query.isPending && <Loading />}
      {data && <CurrentChoice data={data} />}
      {data && isOpen && (
        <SalaryDirectionDialog
          data={data}
          onClose={() => {
            setIsOpen(false);
          }}
        />
      )}
    </section>
  );
}

function CurrentChoice({
  data: { directions, currentDirectionId, month, versions },
}: {
  data: SalaryDirectionsResponse;
}) {
  const current = directions.find(({ id }) => id === currentDirectionId);
  return (
    <>
      {current ? (
        <p>
          Оклад за {formatMonth(month)} учитывает ведомость{' '}
          <strong>{current.name}</strong>. В остальных направлениях он показан
          как учтённый отдельно.
        </p>
      ) : (
        <p className="hint is-warning">
          Сотрудник работает в нескольких направлениях, а место оклада не
          выбрано. Пока это так, ведомость Production нельзя отправить и
          утвердить.
        </p>
      )}
      {versions.length > 0 && (
        <Disclosure title={`История выбора: ${String(versions.length)}`}>
          <ul className="plain-list">
            {versions.map((version) => (
              <li key={version.versionNo}>
                <span>
                  {version.directionName}, с{' '}
                  {formatMonth(version.effectiveMonth)}
                  <small className="muted-line">{version.reason}</small>
                </span>
                <span className="muted-line">
                  {version.createdByName} · {formatDateTime(version.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </>
  );
}
