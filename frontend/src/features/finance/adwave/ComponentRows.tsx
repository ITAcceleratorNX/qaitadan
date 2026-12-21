import { useQuery } from '@tanstack/react-query';
import type { ComponentDto } from '../../../shared/api/schema';
import { fetchAll } from '../../../shared/api/page';
import { ProtectedError } from '../../../shared/ui/QueryState';
import { Select } from '../../../shared/ui/Select';
import { servicesApi } from '../../catalog/api';
import { MONEY, PERCENT, labels, states, unitOf } from './model';

/**
 * Значения компонентов: состояние «Задан / Не применяется / Требует уточнения» и сумма
 * или процент. Пустое значение у «Задан» не превращается в ноль: его вводят явно.
 */
export function ComponentRows({
  rows,
  change,
  overridden,
}: {
  rows: ComponentDto[];
  change: (rows: ComponentDto[]) => void;
  /** Код изменён вручную относительно шаблона */
  overridden?: (code: string) => boolean;
}) {
  const tiktok = rows.some((r) => r.code === 'TIKTOK' && r.state === 'SET');
  const services = useQuery({
    queryKey: [...servicesApi.key, 'adwave-options'],
    queryFn: ({ signal }) =>
      fetchAll((page) => servicesApi.list({ status: 'active' }, page, signal)),
    enabled: tiktok,
  });
  return (
    <>
      {rows.map((row, index) => {
        const patch = (p: Partial<ComponentDto>) => {
          change(rows.map((c, i) => (i === index ? { ...c, ...p } : c)));
        };
        const unit = unitOf(row.code);
        const percent = unit === 'percent';
        const label = labels[row.code] ?? row.code;
        return (
          <div className="field-row" key={row.code}>
            <label className="field">
              {label}
              {overridden?.(row.code) && (
                <span className="muted-line"> · изменено вручную</span>
              )}
              <Select
                value={row.state}
                aria-label={label}
                options={Object.entries(states).map(([value, text]) => ({
                  value,
                  label: text,
                }))}
                onChange={(v) => {
                  patch({
                    state: v as ComponentDto['state'],
                    amount: null,
                    percent: null,
                    serviceId: null,
                  });
                }}
              />
            </label>
            {row.state === 'SET' && (
              <label className="field">
                {percent ? 'Процент, %' : 'Сумма, ₸'}
                <input
                  aria-label={label + (percent ? ', %' : ', ₸')}
                  required
                  inputMode="decimal"
                  pattern={percent ? PERCENT : MONEY}
                  value={row[unit] ?? ''}
                  onChange={(e) => {
                    patch({ [unit]: e.target.value.replace(',', '.') });
                  }}
                />
              </label>
            )}
            {row.code === 'TIKTOK' && row.state === 'SET' && (
              <div className="field">
                <span className="field-label">Услуга «Таргет + ТикТок»</span>
                <Select
                  value={row.serviceId ?? ''}
                  aria-label="Услуга для доплаты TikTok"
                  options={(services.data ?? [])
                    .filter(
                      (s) => !s.direction || s.direction.code === 'ADWAVE',
                    )
                    .map((s) => ({ value: s.id, label: s.name }))}
                  onChange={(serviceId) => {
                    patch({ serviceId });
                  }}
                />
              </div>
            )}
          </div>
        );
      })}
      <ProtectedError error={services.error} />
    </>
  );
}
