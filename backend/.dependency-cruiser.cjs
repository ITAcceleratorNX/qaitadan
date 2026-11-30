// Правила зависимостей между слоями и модулями — §4.2 плана (backend/docs/TZ01_ARCHITECTURE_AND_PLAN.md).
// Нарушение правила с severity "error" роняет `npm run lint` и CI.
// Правила с "warn" — цели, которые текущий код ещё не выполняет; после рефакторинга
// справочников в PR-2 они становятся "error".

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Циклические зависимости делают модули неразделимыми.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'platform-is-independent',
      severity: 'error',
      comment: 'platform/ — инфраструктура без бизнес-логики и не знает о доступе и модулях.',
      from: { path: '^src/platform/' },
      to: { path: '^src/(access|modules)/' },
    },
    {
      name: 'access-does-not-depend-on-modules',
      severity: 'error',
      comment: 'access/ (аутентификация, политика) используется модулями, а не наоборот.',
      from: { path: '^src/access/' },
      to: { path: '^src/modules/' },
    },
    {
      name: 'modules-through-public-api',
      severity: 'error',
      comment:
        'Модуль обращается к другому модулю только через его index.ts (фасад), не к внутренним файлам.',
      from: { path: '^src/modules/([^/]+)/' },
      to: {
        path: '^src/modules/',
        pathNot: ['^src/modules/$1/', '^src/modules/[^/]+/index\\.ts$'],
      },
    },
    {
      name: 'domain-is-pure',
      severity: 'error',
      comment:
        'domain/ — чистый TypeScript: без Nest, Prisma, HTTP и без других слоёв модуля.',
      from: { path: '^src/modules/[^/]+/domain/' },
      to: {
        path: [
          '^src/modules/[^/]+/(api|application|infrastructure)/',
          '^src/access/',
          '^src/platform/(audit|config|context|database|errors|health|http|logging|security)/',
          'node_modules/(@nestjs|@prisma|express|class-validator|class-transformer)/',
        ],
        // DomainError и каталог кодов — чистый TypeScript, домен их использует
        pathNot: ['^src/platform/errors/(domain-error|error-catalog)\\.ts$'],
      },
    },
    {
      name: 'application-does-not-depend-on-api-or-infrastructure',
      severity: 'error',
      comment:
        'Use case зависит от портов, реализации подставляет DI (DIP); контроллеры ему не нужны.',
      from: { path: '^src/modules/([^/]+)/application/' },
      to: { path: '^src/modules/$1/(infrastructure/|api/(?!dto/))' },
    },
    {
      name: 'application-without-request-dto',
      severity: 'warn',
      comment:
        'Цель: use case принимает команду своего слоя, DTO → команда маппит контроллер. Станет error после PR-2.',
      from: { path: '^src/modules/([^/]+)/application/' },
      to: { path: '^src/modules/$1/api/dto/' },
    },
    {
      name: 'infrastructure-does-not-depend-on-api',
      severity: 'error',
      from: { path: '^src/modules/([^/]+)/infrastructure/' },
      to: { path: '^src/modules/$1/api/' },
    },
    {
      name: 'api-does-not-depend-on-infrastructure',
      severity: 'error',
      comment: 'Контроллер вызывает use case, а не репозиторий.',
      from: { path: '^src/modules/([^/]+)/api/' },
      to: { path: '^src/modules/$1/infrastructure/' },
    },
    {
      name: 'application-without-prisma',
      severity: 'warn',
      comment:
        'Цель (ADR-12): use case работает через репозитории, а не через PrismaService. Станет error после PR-2.',
      from: { path: '^src/modules/[^/]+/application/' },
      to: {
        path: ['node_modules/@prisma/client/', '^src/platform/database/'],
      },
    },
    {
      name: 'api-without-prisma',
      severity: 'warn',
      comment:
        'Цель: API не зависит от схемы БД (enum-ы и типы Prisma в DTO). Станет error после PR-2.',
      from: { path: '^src/modules/[^/]+/api/' },
      to: {
        path: ['node_modules/@prisma/client/', '^src/platform/database/'],
      },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: ['^dist/', 'node_modules/\\.prisma/'] },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['require', 'node', 'default', 'types'],
      mainFields: ['types', 'main'],
    },
  },
};
