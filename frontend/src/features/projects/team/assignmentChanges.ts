import {
  formatDate,
  formatMoney,
  formatQuantity,
} from '../../../shared/lib/format';
import type { EnumName } from '../../references/ReferencesContext';
import type { TeamRow } from '../teamApi';
import { memberPeriod } from './Member';

type Label = (name: EnumName, code: string) => string;
type Term = NonNullable<TeamRow['paymentTerm']>;

/** «За проект 80 000 ₸» — закреплённые условия одной строкой. */
export function pinnedTermText(term: Term | null, label: Label) {
  if (!term) return 'не согласованы';
  const amounts = [term.fixedAmount, term.perProjectAmount, term.unitRate]
    .filter((amount) => amount !== null)
    .map((amount) => formatMoney(amount, term.currency));
  return [label('paymentScheme', term.scheme), amounts.join(' + ')]
    .filter(Boolean)
    .join(' ');
}

const percentOf = (row: TeamRow) => row.payroll?.payPercent?.payable ?? null;

/** Что изменил в назначении другой человек, пока заполняли форму. */
export function assignmentChanges(
  before: TeamRow,
  after: TeamRow,
  label: Label,
): string[] {
  const changes: string[] = [];
  if (after.endReason !== before.endReason && after.endReason)
    changes.push(
      `Участие закрыто: ${label('assignmentEndReason', after.endReason).toLowerCase()}.`,
    );
  if (memberPeriod(after) !== memberPeriod(before))
    changes.push(`Период участия: ${memberPeriod(after)}.`);
  const last = after.paymentTermSegments?.at(-1);
  const was = before.paymentTermSegments?.at(-1);
  if (
    last &&
    (last.validFrom !== was?.validFrom ||
      last.paymentTerm?.id !== was.paymentTerm?.id)
  )
    changes.push(
      `Условия с ${formatDate(last.validFrom)}: ${pinnedTermText(last.paymentTerm, label)}.`,
    );
  const percent = percentOf(after);
  if (percent !== percentOf(before))
    changes.push(
      percent === null
        ? 'Процент для оплаты требует уточнения.'
        : `Процент для оплаты: ${formatQuantity(percent)} %.`,
    );
  return changes;
}
