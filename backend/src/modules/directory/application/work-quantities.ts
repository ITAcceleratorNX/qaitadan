import Decimal from 'decimal.js';
import { DomainError } from '../../../platform/errors/domain-error';
import type { DatabaseClient } from '../../../platform/records';

export interface WorkQuantity {
  readonly workUnitId?: string | null;
  readonly volume?: string | Pick<Decimal, 'toString'> | null;
}

function quantities(items: readonly WorkQuantity[]) {
  return items.flatMap(({ workUnitId, volume }) => {
    if (!workUnitId || volume == null) return [];
    return [
      {
        workUnitId: workUnitId.toLowerCase(),
        volume: new Decimal(volume.toString()),
      },
    ];
  });
}

/** Проверяет новые объёмы. Прежние могут быть сохранены с иной точностью. */
export async function assertWorkQuantities(
  db: DatabaseClient,
  items: readonly WorkQuantity[],
  before: readonly WorkQuantity[] = [],
): Promise<void> {
  const key = ({ workUnitId, volume }: ReturnType<typeof quantities>[number]) =>
    `${workUnitId}:${volume.toString()}`;
  const previous = new Map<string, number>();
  for (const item of quantities(before)) {
    const id = key(item);
    previous.set(id, (previous.get(id) ?? 0) + 1);
  }
  const changed = quantities(items).filter((item) => {
    const id = key(item);
    const count = previous.get(id) ?? 0;
    if (!count) return true;
    previous.set(id, count - 1);
    return false;
  });
  if (!changed.length) return;

  const unitIds = [...new Set(changed.map(({ workUnitId }) => workUnitId))];
  // Единицы блокируются в одном порядке до записи объёмов. Изменение точности ждёт
  // начатые записи, а очередные записи проверяются уже по новой точности.
  const units = await db.$queryRaw<{ id: string; quantityPrecision: number }[]>`
    SELECT id, quantity_precision AS "quantityPrecision"
    FROM work_units WHERE id = ANY(${unitIds}::uuid[]) ORDER BY id FOR SHARE`;
  const limits = new Map(
    units.map(({ id, quantityPrecision }) => [id, quantityPrecision]),
  );

  for (const { workUnitId, volume } of changed) {
    const quantityPrecision = limits.get(workUnitId);
    if (
      quantityPrecision !== undefined &&
      volume.decimalPlaces() > quantityPrecision
    ) {
      throw new DomainError('WORK_QUANTITY_PRECISION_INVALID', {
        workUnitId,
        quantityPrecision,
      });
    }
  }
}

/** Тариф по длительности: у единицы работ при сдаче вводят длительность каждой штуки. */
export async function assertTracksDuration(
  db: DatabaseClient,
  workUnitId: string | null,
) {
  const found =
    workUnitId &&
    (await db.workUnit.count({
      where: { id: workUnitId, tracksDuration: true },
    }));
  if (!found) throw new DomainError('TIER_DURATION_UNIT_INVALID');
}
