import { today } from './format';

/** Период действия версии: даты YYYY-MM-DD, конец включительно, null — без окончания. */
export type VersionPeriod = {
  validFrom: string;
  validTo: string | null;
};

/** Действует, начнёт действовать или уже закончилась на дату. */
export type VersionState = 'current' | 'future' | 'ended';

/**
 * Состояние версии на дату (по умолчанию — сегодня в Алматы). Строки YYYY-MM-DD
 * сравниваются как даты, без перевода в Date и часовых поясов.
 */
export function versionState(
  { validFrom, validTo }: VersionPeriod,
  on: string = today(),
): VersionState {
  if (validFrom > on) return 'future';
  if (validTo !== null && validTo < on) return 'ended';
  return 'current';
}
