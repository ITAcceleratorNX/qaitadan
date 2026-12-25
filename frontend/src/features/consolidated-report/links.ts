import { statementLink } from '../adwave-report/links';
import type { Direction } from './api';

/** Ведомость направления за месяц: у AdWave и Production экраны разные. */
export const sourceStatementLink = (
  { id, kind }: Pick<Direction, 'id' | 'kind'>,
  month: string,
) =>
  kind === 'ADWAVE'
    ? statementLink(month)
    : `/finance/production-statements?month=${month}&direction=${id}`;
