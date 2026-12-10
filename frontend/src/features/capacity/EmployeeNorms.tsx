import { isAccessDenied } from '../../shared/api/errors';
import { useState } from 'react';
import type {
  CapacityNormResponse,
  EmployeeResponse,
} from '../../shared/api/schema';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { Button } from '../../shared/ui/Button';
import { DataTable, RowActions } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ErrorBanner, ProtectedError } from '../../shared/ui/QueryState';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { normsApi } from './api';
import { ApplicableNorms } from './ApplicableNorms';
import { personalValues } from './applicable';
import { normColumns } from './NormColumns';
import { NormHistoryModal } from './NormHistoryModal';
import { NormVersionModal } from './NormVersionModal';
import { PersonalNormModal } from './PersonalNormModal';
import type { NormForm } from './schema';
import { useNormActive } from './useNormActive';

type Dialog =
  | { kind: 'create'; values: NormForm }
  | { kind: 'version' | 'history'; norm: CapacityNormResponse };

/**
 * Вкладка «Нормативы» карточки сотрудника (ТЗ №3 §5.1–5.2): действующие
 * значения с источником на дату и личные нормативы с версиями. Личный норматив
 * задаёт тот, кому можно менять нормативы (references.write).
 */
export function EmployeeNorms({ employee }: { employee: EmployeeResponse }) {
  const { can } = useAuth();
  const { label } = useReferences();
  const canWrite =
    can('references.write') && employee.isActive && !employee.anonymizedAt;
  const [dialog, setDialog] = useState<Dialog>();
  const close = () => {
    setDialog(undefined);
  };
  const { actionsFor, error: moveError } = useNormActive(
    canWrite,
    (kind, norm) => {
      setDialog({ kind, norm });
    },
  );
  const personal = usePagedQuery(
    [...normsApi.key, 'personal', employee.id],
    (page, signal) => normsApi.personal(employee.id, page, signal),
  );
  const create = (values: NormForm) => {
    setDialog({ kind: 'create', values });
  };

  return (
    <>
      <ApplicableNorms
        employee={employee}
        onHistory={(norm) => {
          setDialog({ kind: 'history', norm });
        }}
        onOverride={
          canWrite
            ? (row, current) => {
                create(personalValues(employee, row, current));
              }
            : undefined
        }
      />

      <section className="card-section" aria-labelledby="norms-personal">
        <div className="card-section-head">
          <h3 id="norms-personal">Личные нормативы</h3>
          {canWrite && (
            <Button
              variant="secondary"
              size="sm"
              icon="plus"
              onClick={() => {
                create(personalValues(employee));
              }}
            >
              Личный норматив
            </Button>
          )}
        </div>
        <p className="hint">
          Новая версия не переписывает прежнюю: та заканчивается накануне и
          остаётся в истории.
        </p>
        {isAccessDenied(personal.error) ? (
          <ProtectedError error={personal.error} />
        ) : (
          <>
            <ErrorBanner error={personal.error ?? moveError} />
            <DataTable
              label="Версии личных нормативов"
              columns={normColumns(label, undefined)}
              rows={personal.items}
              rowKey={({ id }) => id}
              rowClassName={({ isActive }) =>
                isActive ? undefined : 'is-archived'
              }
              actions={(norm) => <RowActions actions={actionsFor(norm)} />}
              loading={personal.isPending}
              empty={
                <EmptyState
                  title="Личных нормативов нет"
                  description="Применяются базовые нормативы специализаций."
                />
              }
            />
          </>
        )}
        <LoadMore
          shown={personal.items.length}
          total={personal.total}
          onClick={personal.loadMore}
        />
      </section>

      {dialog?.kind === 'create' && (
        <PersonalNormModal
          employee={employee}
          values={dialog.values}
          onClose={close}
        />
      )}
      {dialog?.kind === 'version' && (
        <NormVersionModal norm={dialog.norm} onClose={close} />
      )}
      {dialog?.kind === 'history' && (
        <NormHistoryModal norm={dialog.norm} onClose={close} />
      )}
    </>
  );
}
