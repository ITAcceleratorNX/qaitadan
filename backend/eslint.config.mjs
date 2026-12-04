// @ts-check
// Правила — §11.1 плана (backend/docs/TZ01_ARCHITECTURE_AND_PLAN.md).
// Безопасность типов — ошибки, а не предупреждения. Размеры файлов и функций — предупреждения:
// они сигнализируют о нарушении SRP, но не блокируют сборку.
import eslint from '@eslint/js';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const ROLE_MESSAGE =
  'Роли настраивает компания (ADR-26): проверяйте право через access.can(), access.allows() или scopeWhere(), людей с правом выбирайте через rolesGrantingWhere(), а не по коду роли.';

/** Признаки проверки кода роли CRM в бизнес-модуле. Роли в проекте — справочник, их коды разрешены. */
const ROLE_CODE_RULES = [
  {
    selector:
      'MemberExpression[object.name="access"][property.name=/^(roles|assignments)$/]',
    message: ROLE_MESSAGE,
  },
  {
    selector:
      'CallExpression[callee.object.property.name="roles"][callee.property.name=/^(includes|some|every|find|filter)$/]',
    message: ROLE_MESSAGE,
  },
  {
    selector:
      'BinaryExpression[left.property.name="role"], BinaryExpression[right.property.name="role"]',
    message: ROLE_MESSAGE,
  },
  {
    selector: 'Property[key.name="role"] > Literal[value=/^[A-Z_]+$/].value',
    message: ROLE_MESSAGE,
  },
  {
    // Запрос по коду роли CRM: { role: { code: … } }
    selector:
      'Property[key.name="role"] > ObjectExpression > Property[key.name="code"]',
    message: ROLE_MESSAGE,
  },
];

/** Коды и права системных ролей нужны только политике доступа. */
const ROLE_IMPORT_RULE = {
  group: ['**/access/policy/system-roles'],
  message: ROLE_MESSAGE,
};

// Пути начинаются с `**/`, чтобы конфиг одинаково работал из backend/ (npm run lint)
// и из корня репозитория (lint-staged с --config backend/eslint.config.mjs).
export default tseslint.config(
  {
    ignores: [
      '**/eslint.config.mjs',
      '**/.dependency-cruiser.cjs',
      '**/dist/**',
      '**/coverage/**',
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  eslintPluginPrettierRecommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.jest,
      },
      sourceType: 'commonjs',
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/no-unsafe-argument': 'error',
      // Модули Nest — классы только с декоратором (@Module), это нормальная практика фреймворка
      '@typescript-eslint/no-extraneous-class': [
        'error',
        { allowWithDecorator: true },
      ],
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        { allowNumber: true },
      ],
      // Nest и его библиотеки описывают options классами (ClsModuleOptions, NestApplicationOptions),
      // а передаются они объектными литералами — это штатный API, а не ошибка
      '@typescript-eslint/no-unsafe-class-instance-assignment': 'off',
      'no-console': 'error',
      'max-lines': [
        'warn',
        { max: 300, skipBlankLines: true, skipComments: true },
      ],
      'max-lines-per-function': [
        'warn',
        { max: 50, skipBlankLines: true, skipComments: true },
      ],
      'prettier/prettier': ['error', { endOfLine: 'lf' }],
    },
  },
  {
    // Роли настраивает компания (ADR-26): бизнес-правило проверяет право, а не код роли.
    // Тесты собирают роли по умолчанию по коду — им можно.
    files: ['**/src/modules/**/*.ts'],
    ignores: ['**/*.spec.ts'],
    rules: {
      'no-restricted-syntax': ['error', ...ROLE_CODE_RULES],
      'no-restricted-imports': ['error', { patterns: [ROLE_IMPORT_RULE] }],
    },
  },
  {
    files: [
      '**/src/modules/sales/**/*.ts',
      '**/src/modules/finance/**/*.ts',
      '**/src/modules/documents/**/*.ts',
      '**/src/modules/projects/**/*.ts',
      '**/src/modules/work/**/*.ts',
    ],
    ignores: ['**/*.spec.ts'],
    // В одном файле действует последнее правило, поэтому запреты ролей повторяются здесь
    rules: {
      'no-restricted-syntax': [
        'error',
        ...ROLE_CODE_RULES,
        {
          selector: 'CallExpression[callee.name="Number"]',
          message:
            'Для денежных значений используйте Money/Decimal, не Number().',
        },
        {
          selector: 'CallExpression[callee.name="parseFloat"]',
          message:
            'Для денежных значений используйте Money/Decimal, не parseFloat().',
        },
      ],
    },
  },
  {
    files: [
      '**/src/modules/sales/**/*.spec.ts',
      '**/src/modules/finance/**/*.spec.ts',
      '**/src/modules/documents/**/*.spec.ts',
      '**/src/modules/projects/**/*.spec.ts',
      '**/src/modules/work/**/*.spec.ts',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'CallExpression[callee.name="Number"]',
          message:
            'Для денежных значений используйте Money/Decimal, не Number().',
        },
        {
          selector: 'CallExpression[callee.name="parseFloat"]',
          message:
            'Для денежных значений используйте Money/Decimal, не parseFloat().',
        },
      ],
    },
  },
  {
    // Одноразовые скрипты и CLI-команды пишут в консоль осознанно
    files: ['**/prisma/**/*.ts', '**/scripts/**/*.ts', '**/src/cli/**/*.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['**/*.spec.ts', '**/test/**/*.ts'],
    rules: {
      '@typescript-eslint/unbound-method': 'off',
      'max-lines-per-function': 'off',
    },
  },
);
