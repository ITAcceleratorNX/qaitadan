import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  EmployeeResponse,
  TermResponse,
} from '../../../shared/api/schema';
import { SENSITIVE } from '../../../shared/api/sensitive';
import { formatDate, today } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import {
  DataTable,
  RowActions,
  type Column,
} from '../../../shared/ui/DataTable';
import { EmptyState, StatusBadge } from '../../../shared/ui/Feedback';
import { ProtectedError } from '../../../shared/ui/QueryState';
import { useReferences } from '../../references/ReferencesContext';
import { grades, labels } from './model';
import { adwaveTerms, termsKey } from './rates';
import { TermDialog, valueText, type TermStart } from './TermDialog';

const period = (t: TermResponse) =>
  `с ${formatDate(t.validFrom)}${t.validTo ? ` до ${formatDate(t.validTo)}` : ''}`;

/**
 * Условия оплаты AdWave сотрудника (ТЗ 2.1 §4, §6): версии по датам, ручные правки и
 * доступная новая версия шаблона. Блок виден сотрудникам направлений с оплатой AdWave.
 */
export function AdwaveTermsSection({
  employee,
  canWrite,
}: {
  employee: EmployeeResponse;
  canWrite: boolean;
}) {
  const { directions } = useReferences();
  const adwave = employee.directions.some(
    (d) => directions.find((x) => x.id === d.id)?.adwavePay,
  );
  const [dialog, setDialog] = useState<{ start?: TermStart }>();
  const terms = useQuery({
    queryKey: [...termsKey(employee.id), 'list'],
    queryFn: ({ signal }) => adwaveTerms.list(employee.id, signal),
    enabled: adwave,
    ...SENSITIVE,
  });
  if (!adwave) return null;
  const columns: Column<TermResponse>[] = [
    {
      key: 'role',
      header: 'Роль',
      render: (t) => (
        <>
          {t.roleName}
          {t.grade && ` · ${grades[t.grade]}`}
          <div className="muted-line">{period(t)}</div>
        </>
      ),
    },
    {
      key: 'values',
      header: 'Значения',
      render: (t) => (
        <ul className="plain-list">
          {t.values.map((v) => (
            <li key={v.code}>
              {labels[v.code] ?? v.code}: {valueText(v)}
              {v.overridden && (
                <StatusBadge tone="info">изменено вручную</StatusBadge>
              )}
            </li>
          ))}
          {t.roleCode === 'TEAM_LEAD' && (
            <li>Норматив проектов: {t.plannedProjects ?? 'не указан'}</li>
          )}
        </ul>
      ),
    },
    {
      key: 'scheme',
      header: 'Шаблон и основание',
      render: (t) => (
        <>
          {t.schemeName ?? 'Без шаблона'}
          {t.newerSchemeId && (
            <div>
              <StatusBadge tone="warning">
                Есть новая версия шаблона
              </StatusBadge>
            </div>
          )}
          <div className="muted-line">
            {t.reason} · {t.createdByName}
          </div>
        </>
      ),
    },
  ];
  return (
    <section className="card-section" aria-labelledby="adwave-terms">
      <div className="card-section-head">
        <h3 id="adwave-terms">Условия оплаты AdWave</h3>
        {canWrite && (
          <Button
            size="sm"
            icon="plus"
            onClick={() => {
              setDialog({});
            }}
          >
            Согласовать условия
          </Button>
        )}
      </div>
      <p className="hint">
        Новая версия шаблона не меняет согласованные условия: её применяют
        отдельно, с выбранной даты.
      </p>
      <ProtectedError error={terms.error} />
      <DataTable
        label="Условия оплаты AdWave"
        columns={columns}
        rows={terms.data ?? []}
        rowKey={({ id }) => id}
        loading={terms.isPending}
        actions={(t) =>
          canWrite && t.newerSchemeId && !t.validTo ? (
            <RowActions
              actions={[
                {
                  label: 'Применить новую версию шаблона',
                  onClick: () => {
                    setDialog({
                      start: {
                        roleCode: t.roleCode,
                        grade: t.grade,
                        date: today(),
                        plannedProjects: t.plannedProjects,
                      },
                    });
                  },
                },
              ]}
            />
          ) : null
        }
        empty={<EmptyState title="Условия ещё не согласованы" />}
      />
      {dialog && (
        <TermDialog
          employeeId={employee.id}
          start={dialog.start}
          onClose={() => {
            setDialog(undefined);
          }}
        />
      )}
    </section>
  );
}
