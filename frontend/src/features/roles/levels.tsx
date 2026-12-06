import type { AccountLevel } from '../../shared/api/schema';
import { StatusBadge, type Tone } from '../../shared/ui/Feedback';

/** Уровень роли так, как его называют в агентстве. */
export const LEVEL_NAMES: Record<AccountLevel, string> = {
  STANDARD: 'Обычный',
  MANAGEMENT: 'Руководство',
  SERVER: 'Сервер',
};

/** Кто управляет учётными записями с ролью этого уровня. */
export const LEVEL_WHO: Record<AccountLevel, string> = {
  STANDARD: 'управляет администратор',
  MANAGEMENT: 'управляют CEO и операционный директор',
  SERVER: 'только командой на сервере',
};

const LEVEL_TONES: Record<AccountLevel, Tone> = {
  STANDARD: 'neutral',
  MANAGEMENT: 'warning',
  SERVER: 'info',
};

const LEVEL_ORDER: readonly AccountLevel[] = [
  'STANDARD',
  'MANAGEMENT',
  'SERVER',
];

export const compareLevels = (a: AccountLevel, b: AccountLevel) =>
  LEVEL_ORDER.indexOf(a) - LEVEL_ORDER.indexOf(b);

export function LevelBadge({ level }: { level: AccountLevel }) {
  return (
    <StatusBadge tone={LEVEL_TONES[level]}>{LEVEL_NAMES[level]}</StatusBadge>
  );
}

/** «1 пользователь», «3 пользователя», «5 пользователей». */
export function people(count: number) {
  const tens = count % 100;
  const ones = count % 10;
  if (ones === 1 && tens !== 11) return `${count} пользователь`;
  if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14))
    return `${count} пользователя`;
  return `${count} пользователей`;
}
