import { ZxcvbnFactory } from '@zxcvbn-ts/core';
import * as common from '@zxcvbn-ts/language-common';
import * as russian from '@zxcvbn-ts/language-ru';
import { COMPROMISED_PASSWORDS } from './compromised-passwords';
import { normalizePassword } from './password';
import { transliterate } from './transliterate';

const MIN_LENGTH = 10;
/** bcrypt учитывает только первые 72 байта: более длинный пароль был бы молча обрезан. */
const MAX_BYTES = 72;
/** Высшая оценка zxcvbn: для подбора нужно больше 10 млрд попыток. */
const REQUIRED_SCORE = 4;

/** Слова, с которых начнут подбор пароля именно к этой системе. */
const COMPANY_WORDS = [
  'qaitadan',
  'adwave',
  'crm',
  'пароль',
  'алматы',
  'астана',
];

export type PasswordProblem = 'PASSWORD_LENGTH_INVALID' | 'PASSWORD_TOO_WEAK';

let estimator: ZxcvbnFactory | undefined;

/** Словари занимают около 40 МБ, поэтому загружаются при первой проверке. */
function getEstimator(): ZxcvbnFactory {
  estimator ??= new ZxcvbnFactory({
    graphs: common.adjacencyGraphs,
    dictionary: { ...common.dictionary, ...russian.dictionary },
  });
  return estimator;
}

/** Каждое слово кириллицей и латиницей; части email и ФИО — отдельными словами. */
function forbiddenWords(personal: readonly string[]): string[] {
  const parts = personal.flatMap((text) => [text, ...text.split(/[\s@._+-]+/)]);
  const words = [...COMPROMISED_PASSWORDS, ...COMPANY_WORDS, ...parts].filter(
    (word) => word.length > 2,
  );
  return [...new Set([...words, ...words.map(transliterate)])];
}

/**
 * Проверка нового пароля (§12.2): длина и устойчивость к подбору. Вместо правил «цифра и
 * спецсимвол» оценивается, как быстро его подберут: по словарям, именам, клавиатурным рядам.
 *
 * Русский словарь библиотеки записан латиницей, поэтому проверяется и сам пароль, и его
 * запись латиницей; берётся худшая оценка. personal — email и ФИО пользователя.
 */
export function findPasswordProblem(
  password: string,
  personal: readonly string[],
): PasswordProblem | null {
  const normalized = normalizePassword(password);
  const tooShort = Array.from(normalized).length < MIN_LENGTH;
  const tooLong = Buffer.byteLength(normalized) > MAX_BYTES;
  if (tooShort || tooLong || normalized.includes('\0')) {
    return 'PASSWORD_LENGTH_INVALID';
  }

  const words = forbiddenWords(personal);
  const scores = [normalized, transliterate(normalized)].map(
    (variant) => getEstimator().check(variant, words).score,
  );
  return Math.min(...scores) < REQUIRED_SCORE ? 'PASSWORD_TOO_WEAK' : null;
}
