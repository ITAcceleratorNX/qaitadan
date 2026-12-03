// @ts-check
// Стандарт фронтенда — §15.4 плана (backend/docs/TZ01_ARCHITECTURE_AND_PLAN.md).
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Деньги — строками: Number() и parseFloat() теряют точность (§15.4). */
const MONEY_RULE = {
  'no-restricted-syntax': [
    'error',
    {
      selector: 'CallExpression[callee.name="parseFloat"]',
      message: 'Деньги и объёмы — строками: используйте shared/lib/decimal.',
    },
    {
      selector: 'CallExpression[callee.name="Number"]',
      message: 'Деньги и объёмы — строками: используйте shared/lib/decimal.',
    },
  ],
};

export default tseslint.config(
  {
    ignores: [
      'dist',
      'coverage',
      'playwright-report',
      'test-results',
      // Генерируется из backend/openapi.json (npm run api:generate)
      'src/shared/api/schema.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  reactHooks.configs.flat['recommended-latest'],
  jsxA11y.flatConfigs.recommended,
  {
    languageOptions: {
      globals: globals.browser,
      parserOptions: {
        projectService: { allowDefaultProject: ['eslint.config.js'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        { allowNumber: true },
      ],
      // Обработчик onClick={async () => …} — обычный способ в React
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
      'no-console': 'error',
      'max-lines': [
        'warn',
        { max: 250, skipBlankLines: true, skipComments: true },
      ],
    },
  },
  {
    files: ['src/features/**/*.{ts,tsx}', 'src/shared/lib/**/*.{ts,tsx}'],
    ignores: ['src/shared/lib/decimal.ts'],
    rules: MONEY_RULE,
  },
  {
    // Слои: shared ничего не знает о фичах и о сборке приложения
    files: ['src/shared/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/features/**', '**/app/**'],
              message: 'shared не импортирует features и app.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['e2e/**/*.ts', '*.config.ts'],
    languageOptions: { globals: globals.node },
  },
  { files: ['**/*.js'], ...tseslint.configs.disableTypeChecked },
  prettier,
);
