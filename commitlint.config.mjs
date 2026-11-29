// Conventional Commits (§15.2 плана): feat(sales): deals and stage history
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'header-max-length': [2, 'always', 100],
    // Тело коммита может содержать длинные ссылки и списки
    'body-max-line-length': [0],
    'footer-max-line-length': [0],
  },
};
