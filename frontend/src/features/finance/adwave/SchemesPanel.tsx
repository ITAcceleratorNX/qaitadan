import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { SENSITIVE } from '../../../shared/api/sensitive';
import { Button } from '../../../shared/ui/Button';
import { DateInput } from '../../../shared/ui/DateInput';
import { Loading, ProtectedError } from '../../../shared/ui/QueryState';
import { Select } from '../../../shared/ui/Select';
import { useAuth } from '../../auth/AuthContext';
import { roles, schemeKey, schemes, statuses, type Filters } from './model';

import { SchemeDialog, type Dialog } from './SchemeDialog';
const options = (map: Record<string, string>) =>
  Object.entries(map).map(([value, label]) => ({ value, label }));
const grades = { JUNIOR: 'Junior', MIDDLE: 'Middle', SENIOR: 'Senior' };

export function SchemesPanel() {
  const [dialog, setDialog] = useState<Dialog>();
  const [filter, setFilter] = useState<Filters>({});
  const [page, setPage] = useState(1);
  const { can } = useAuth();
  const write = can('base_rates.write');
  const list = useQuery({
    ...SENSITIVE,
    queryKey: [...schemeKey, filter, page],
    queryFn: ({ signal }) => schemes.list(filter, page, signal),
  });
  const pick = (patch: Partial<Filters>) => {
    setFilter((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  return (
    <section className="card-section">
      <div className="card-section-head">
        <h3>Схемы оплаты AdWave</h3>
        {write && (
          <Button
            size="sm"
            onClick={() => {
              setDialog({ mode: 'create' });
            }}
          >
            Создать схему
          </Button>
        )}
      </div>
      <div className="field-row">
        <Select
          aria-label="Фильтр по роли"
          value={filter.roleCode ?? ''}
          options={options({ '': 'Все роли', ...roles })}
          onChange={(v) => {
            pick({ roleCode: (v as Filters['roleCode']) || undefined });
          }}
        />
        <Select
          aria-label="Фильтр по грейду"
          value={filter.grade ?? ''}
          options={options({ '': 'Все грейды', ...grades })}
          onChange={(v) => {
            pick({ grade: (v as Filters['grade']) || undefined });
          }}
        />
        <Select
          aria-label="Фильтр по статусу"
          value={filter.status ?? ''}
          options={options({ '': 'Все статусы', ...statuses })}
          onChange={(v) => {
            pick({ status: (v as Filters['status']) || undefined });
          }}
        />
        <DateInput
          label="Действие схемы на дату"
          value={filter.date ?? ''}
          onValueChange={(date) => {
            pick({ date: date || undefined });
          }}
        />
      </div>
      <ProtectedError error={list.error} />
      {list.isPending && <Loading />}
      {list.data?.items.length === 0 && (
        <p className="hint">Схемы по выбранным условиям отсутствуют.</p>
      )}
      {list.data?.items.map((row) => (
        <div key={row.id} className="item-row">
          <strong>{row.name}</strong>
          <p>
            {roles[row.roleCode]} {row.grade} · {row.validFrom} ·{' '}
            {statuses[row.status]}
          </p>
          <div className="button-row">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setDialog({ mode: 'view', row });
              }}
            >
              Открыть
            </Button>
            {write && (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setDialog({
                      mode: row.status === 'DRAFT' ? 'edit' : 'revision',
                      row,
                    });
                  }}
                >
                  {row.status === 'DRAFT' ? 'Изменить' : 'Создать новую версию'}
                </Button>
                {row.status === 'DRAFT' && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setDialog({ mode: 'publish', row });
                    }}
                  >
                    Опубликовать
                  </Button>
                )}
                {row.status !== 'ARCHIVED' && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setDialog({ mode: 'archive', row });
                    }}
                  >
                    Архивировать
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      ))}
      {list.data && list.data.meta.total > 10 && (
        <div className="button-row">
          <Button
            disabled={page === 1}
            onClick={() => {
              setPage(page - 1);
            }}
          >
            Назад
          </Button>
          <Button
            disabled={page * 10 >= list.data.meta.total}
            onClick={() => {
              setPage(page + 1);
            }}
          >
            Далее
          </Button>
        </div>
      )}
      {dialog && (
        <SchemeDialog
          dialog={dialog}
          close={() => {
            setDialog(undefined);
          }}
        />
      )}
    </section>
  );
}
