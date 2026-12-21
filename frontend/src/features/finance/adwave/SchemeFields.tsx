import { useQuery } from '@tanstack/react-query';
import type { SchemeDto, TierDto } from '../../../shared/api/schema';
import { fetchAll } from '../../../shared/api/page';
import { ProtectedError } from '../../../shared/ui/QueryState';
import { servicesApi } from '../../catalog/api';
import { Button } from '../../../shared/ui/Button';
import { Select } from '../../../shared/ui/Select';
import { labels, states } from './model';

export function SchemeFields({
  value,
  change,
}: {
  value: SchemeDto;
  change: (patch: Partial<SchemeDto>) => void;
}) {
  const { components, tiers, roleCode } = value;
  const tiktok = components.some(
    (r) => r.code === 'TIKTOK' && r.state === 'SET',
  );
  const services = useQuery({
    queryKey: [...servicesApi.key, 'adwave-options'],
    queryFn: ({ signal }) =>
      fetchAll((page) => servicesApi.list({ status: 'active' }, page, signal)),
    enabled: tiktok,
  });
  const patchTier = (i: number, patch: Partial<TierDto>) => {
    change({
      tiers: tiers.map((row, index) =>
        index === i ? { ...row, ...patch } : row,
      ),
    });
  };
  if (roleCode === 'COPYWRITER')
    return (
      <p className="hint">
        Процент от суммы проекта согласуется отдельно в условиях сотрудника.
      </p>
    );
  return (
    <>
      {components.map((row, index) => {
        const patch = (p: Partial<typeof row>) => {
          change({
            components: components.map((c, i) =>
              i === index ? { ...c, ...p } : c,
            ),
          });
        };
        const percent = row.code === 'KPI_PERCENT';
        const unit = percent ? 'percent' : 'amount';
        return (
          <div className="field-row" key={row.code}>
            <label className="field">
              {labels[row.code]}
              <Select
                value={row.state}
                aria-label={labels[row.code]}
                options={Object.entries(states).map(([v, label]) => ({
                  value: v,
                  label,
                }))}
                onChange={(v) => {
                  patch({
                    state: v as typeof row.state,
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
                  aria-label={`${labels[row.code] ?? row.code}${percent ? ', %' : ', ₸'}`}
                  required
                  inputMode="decimal"
                  pattern={
                    percent
                      ? '(?:[0-9]{1,2}([.][0-9]{1,4})?|100([.]0{1,4})?)'
                      : '[0-9]{1,12}([.][0-9]{1,2})?'
                  }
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
      <h3>
        {roleCode === 'TARGETOLOGIST'
          ? 'Шкала качества'
          : 'Шкала месячного оклада'}
      </h3>
      {roleCode === 'TARGETOLOGIST' && (
        <p className="hint">
          Инициативность, своевременность запусков, креативы, коммуникация и
          метрики оцениваются по 0–3 балла. Всего до 15.
        </p>
      )}
      {tiers.map((row, i) => (
        <div key={i} className="field-row">
          <label className="field">
            От
            <input
              type="number"
              min="0"
              step="1"
              required
              value={row.lower}
              onChange={(e) => {
                patchTier(i, { lower: e.target.valueAsNumber });
              }}
            />
          </label>
          <label className="field">
            По
            <input
              type="number"
              min="0"
              step="1"
              value={row.upper ?? ''}
              placeholder="Без границы"
              onChange={(e) => {
                patchTier(i, {
                  upper: e.target.value ? e.target.valueAsNumber : null,
                });
              }}
            />
          </label>
          <label className="field">
            {roleCode === 'TARGETOLOGIST' ? 'Доля бонуса, %' : 'Оклад, ₸'}
            <input
              inputMode="decimal"
              value={
                (roleCode === 'TARGETOLOGIST' ? row.percent : row.amount) ?? ''
              }
              pattern={
                roleCode === 'TARGETOLOGIST'
                  ? '(?:[0-9]{1,2}([.][0-9]{1,4})?|100([.]0{1,4})?)'
                  : '[0-9]{1,12}([.][0-9]{1,2})?'
              }
              onChange={(e) => {
                patchTier(i, {
                  [roleCode === 'TARGETOLOGIST' ? 'percent' : 'amount']:
                    e.target.value.replace(',', '.') || null,
                });
              }}
            />
          </label>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              change({ tiers: tiers.filter((_, n) => n !== i) });
            }}
          >
            Убрать
          </Button>
        </div>
      ))}
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          change({
            tiers: [
              ...tiers,
              {
                lower: tiers.length
                  ? (tiers.at(-1)?.upper ?? 0) + 1
                  : roleCode === 'TARGETOLOGIST'
                    ? 0
                    : 1,
                upper: null,
              },
            ],
          });
        }}
      >
        Добавить диапазон
      </Button>
    </>
  );
}
