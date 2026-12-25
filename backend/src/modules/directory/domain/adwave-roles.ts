/**
 * Роли в проекте, которым платит AdWave (ТЗ 2.1–2.2). Другие в направлениях с такой оплатой
 * не участвуют: их работу не посчитал бы ни AdWave, ни обычные условия оплаты.
 */
export const ADWAVE_ROLES = [
  'TARGETOLOGIST',
  'TEAM_LEAD',
  'COPYWRITER',
] as const;
export const isAdwaveRole = (code: string): boolean =>
  (ADWAVE_ROLES as readonly string[]).includes(code);
