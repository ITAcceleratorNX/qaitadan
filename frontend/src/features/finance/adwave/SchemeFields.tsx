import type { SchemeDto, TierDto } from '../../../shared/api/schema';
import { Button } from '../../../shared/ui/Button';
import { ComponentRows } from './ComponentRows';
import { MONEY, PERCENT } from './model';

export function SchemeFields({
  value,
  change,
}: {
  value: SchemeDto;
  change: (patch: Partial<SchemeDto>) => void;
}) {
  const { components, tiers, roleCode } = value;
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
      <ComponentRows
        rows={components}
        change={(rows) => {
          change({ components: rows });
        }}
      />
      {roleCode === 'TARGETOLOGIST' && (
        <label className="field">
          Бонус за каждый N-й период клиента
          <input
            type="number"
            min="1"
            max="24"
            step="1"
            aria-label="Шаг бонуса, периодов"
            value={value.bonusStep ?? 3}
            onChange={(e) => {
              change({ bonusStep: e.target.valueAsNumber || undefined });
            }}
          />
        </label>
      )}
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
              pattern={roleCode === 'TARGETOLOGIST' ? PERCENT : MONEY}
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
