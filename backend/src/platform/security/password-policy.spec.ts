import { COMPROMISED_PASSWORDS } from './compromised-passwords';
import { findPasswordProblem } from './password-policy';

const PERSONAL = ['aigul.nurlanova@agency.kz', 'Айгуль Нурланова'];
const check = (password: string) => findPasswordProblem(password, PERSONAL);

describe('Правила пароля (§12.2)', () => {
  it.each([
    'зелёный слон пьёт чай',
    'ракета мебель облако',
    'correct horse battery',
    'kT7#mQ2!vLx9',
  ])('принимает: %s', (password) => {
    expect(check(password)).toBeNull();
  });

  it.each([
    ['русское слово', 'здравствуйте'],
    ['два русских слова', 'любовьморковь'],
    ['русское слово и год', 'солнышко2026'],
    ['слово «пароль»', 'Пароль12345'],
    ['русская раскладка', 'йцукенгшщз'],
    ['клавиатурный ряд', 'qwertyuiop'],
    ['цифры', '1234567890'],
    ['повтор', 'aaaaaaaaaaaa'],
    ['компания и год', 'Qaitadan2026!'],
    ['город и год', 'Алматы2026!'],
    ['имя и фамилия', 'НурлановаАйгуль1'],
    ['фамилия латиницей', 'Nurlanova2026'],
    ['email', 'aigul.nurlanova1'],
    ['время года и год', 'Summer2026!!'],
  ])('слишком простой: %s', (_name, password) => {
    expect(check(password)).toBe('PASSWORD_TOO_WEAK');
  });

  it.each(COMPROMISED_PASSWORDS.filter((p) => p.length >= 10))(
    'опубликованный в репозитории нельзя использовать, даже с добавкой №%#',
    (password) => {
      expect(check(password)).toBe('PASSWORD_TOO_WEAK');
      expect(check(`${password}1`)).toBe('PASSWORD_TOO_WEAK');
    },
  );

  it.each([
    ['9 символов', 'kT7#mQ2!v'],
    ['73 байта', `${'щ'.repeat(36)}x`],
    ['нулевой символ', 'kT7#mQ2!vLx9\0abc'],
  ])('недопустимая длина или символ: %s', (_name, password) => {
    expect(check(password)).toBe('PASSWORD_LENGTH_INVALID');
  });

  it('длина считается после приведения Unicode к единой записи', () => {
    // 10 символов «й», записанных как «и» + знак: после приведения их 10, а не 20
    expect(check('й'.normalize('NFD').repeat(9))).toBe(
      'PASSWORD_LENGTH_INVALID',
    );
  });
});
