import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SENSITIVE } from '../../../shared/api/sensitive';
import { compare } from '../../../shared/lib/decimal';
import { formatMoney, signedMoney } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { ProtectedError } from '../../../shared/ui/QueryState';
import { formatMonth } from '../../accruals/format';
import { AdjustmentModal, type AdjustmentPreset } from '../AdjustmentModal';
import { statementKey, statementsApi, type Statement } from './api';

/**
 * Защищённая ведомость и новые данные (ТЗ 2.5 §3): суммы не меняются, разница видна со
 * ссылкой на источник. Поправку в открытом месяце создаёт пользователь с правом.
 */
export function Discrepancies({
  statement,
  onSaved,
}: {
  statement: Statement;
  onSaved: () => unknown;
}) {
  const [preset, setPreset] = useState<AdjustmentPreset>();
  const query = useQuery({
    ...SENSITIVE,
    queryKey: [...statementKey(statement.month), 'discrepancies', statement.id],
    queryFn: ({ signal }) => statementsApi.discrepancies(statement.id, signal),
  });
  if (query.error) return <ProtectedError error={query.error} />;
  const d = query.data;
  if (!d || (d.rows.length === 0 && d.unresolved === 0)) return null;
  return (
    <section className="hint is-warning" aria-label="Расхождение с данными">
      <strong>После утверждения изменились исходные данные</strong>
      <p>
        Суммы ведомости, переносы и выгрузка не меняются. Разницу учитывают
        поправкой в открытом месяце; сама она не удерживается.
      </p>
      {d.unresolved > 0 && (
        <p>
          Новые данные неполны, пропусков: {d.unresolved}. Разница по этим
          строкам пока неизвестна.
        </p>
      )}
      <ul className="plain-list">
        {d.rows.map((r) => {
          const projects = [...new Set(r.lines.map((l) => l.projectId))];
          return (
            <li key={r.employeeId}>
              <div>
                <div>
                  {r.employeeName}: {signedMoney(r.delta)}
                  {compare(r.compensated, '0') !== 0 &&
                    `, учтено поправками ${signedMoney(r.compensated)}`}
                </div>
                {r.lines.map((l) => (
                  <div
                    className="muted-line"
                    key={[l.kind, l.periodId, l.roleName, l.month].join('/')}
                  >
                    {l.projectId ? (
                      <Link to={`/projects/list/${l.projectId}?tab=team`}>
                        {l.projectName}
                      </Link>
                    ) : (
                      'Оклад'
                    )}
                    {l.roleName && ` · ${l.roleName}`} · {formatMonth(l.month)}:{' '}
                    {formatMoney(l.before)} → {formatMoney(l.after)}
                  </div>
                ))}
              </div>
              {d.canAdjust && compare(r.remaining, '0') !== 0 && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setPreset({
                      employeeId: r.employeeId,
                      amount: r.remaining,
                      projectId:
                        projects.length === 1 ? (projects[0] ?? null) : null,
                      sourceStatementId: statement.id,
                      reason: `Исправление данных за ${formatMonth(statement.month)}`,
                    });
                  }}
                >
                  Создать поправку на {signedMoney(r.remaining)}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {preset && (
        <AdjustmentModal
          month={statement.month}
          preset={preset}
          employees={d.rows.map((r) => ({
            id: r.employeeId,
            name: r.employeeName,
          }))}
          onClose={() => {
            setPreset(undefined);
          }}
          onSaved={onSaved}
        />
      )}
    </section>
  );
}
