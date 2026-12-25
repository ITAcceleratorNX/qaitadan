import { MoneyDecimal } from '../../../../platform/money/money';
import { isPayable } from './totals';
import type { StatementLine } from './types';

export type ComparedLine = Pick<
  StatementLine,
  | 'key'
  | 'kind'
  | 'section'
  | 'state'
  | 'employeeId'
  | 'projectId'
  | 'workMonth'
  | 'amount'
  | 'gaps'
>;
/** Что изменилось в одной строке; null — в этой версии её нет. */
export interface LineChange {
  readonly key: string;
  readonly before: ComparedLine | null;
  readonly after: ComparedLine | null;
  /** На сколько изменилась выплата: будущий остаток и учтённое отдельно в неё не входят. */
  readonly difference: string;
}

const payout = (line: ComparedLine | undefined) =>
  new MoneyDecimal(line && isPayable(line) ? (line.amount ?? 0) : 0);

const sameLine = (a: ComparedLine, b: ComparedLine) =>
  a.section === b.section &&
  a.state === b.state &&
  a.amount === b.amount &&
  a.employeeId === b.employeeId &&
  a.gaps.join() === b.gaps.join();

/** Разница двух версий по ключам строк. Пояснения без изменения суммы сюда не входят. */
export function statementChanges(
  before: readonly ComparedLine[],
  after: readonly ComparedLine[],
): LineChange[] {
  const left = new Map(before.map((line) => [line.key, line]));
  const right = new Map(after.map((line) => [line.key, line]));
  return [...new Set([...left.keys(), ...right.keys()])]
    .sort()
    .flatMap((key) => {
      const [was, now] = [left.get(key), right.get(key)];
      if (was && now && sameLine(was, now)) return [];
      return [
        {
          key,
          before: was ?? null,
          after: now ?? null,
          difference: payout(now).minus(payout(was)).toFixed(2),
        },
      ];
    });
}

/** Начисление реестра, на котором держится строка. */
export interface RegistryEntry {
  readonly amount: string | null;
  readonly isCancelled: boolean;
}
export interface RegistryMismatch {
  readonly key: string;
  /** MISSING — начисления нет, DUPLICATE — оно уже в другой строке, AMOUNT — другая сумма. */
  readonly reason: 'MISSING' | 'DUPLICATE' | 'AMOUNT';
}

/**
 * Сверка выплаты с реестром перед утверждением (ТЗ 3.3 §2): общий итог мог бы сойтись и при
 * взаимно погашенных ошибках, поэтому сравнивается каждая строка.
 */
export function registryMismatches(
  lines: readonly StatementLine[],
  registry: ReadonlyMap<string, RegistryEntry>,
): RegistryMismatch[] {
  const used = new Set<string>();
  return lines
    .filter((line) => isPayable(line) && line.amount !== null)
    .flatMap(({ key, accrualId, amount }) => {
      const reason = mismatch(accrualId, amount, registry, used);
      return reason ? [{ key, reason }] : [];
    });
}

function mismatch(
  accrualId: string | null,
  amount: string | null,
  registry: ReadonlyMap<string, RegistryEntry>,
  used: Set<string>,
): RegistryMismatch['reason'] | null {
  const entry = accrualId === null ? undefined : registry.get(accrualId);
  if (accrualId === null || !entry || entry.isCancelled) return 'MISSING';
  if (used.has(accrualId)) return 'DUPLICATE';
  used.add(accrualId);
  return entry.amount === amount ? null : 'AMOUNT';
}
