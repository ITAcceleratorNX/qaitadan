// Проверки изменённых файлов перед коммитом (§15.1 плана).
// ESLint 9 ищет конфиг в рабочей папке, поэтому для backend путь указан явно.
export default {
  'backend/**/*.ts': [
    'eslint --config backend/eslint.config.mjs --fix',
    'prettier --write',
  ],
  'frontend/**/*.{ts,tsx,css}': ['prettier --write'],
  '*.{json,yml,yaml}': ['prettier --write'],
};
