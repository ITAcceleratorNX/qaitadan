/**
 * Генератор бизнес-модуля по шаблону §4.2 плана.
 *
 *   npm run gen:module -w backend -- <name>      (например: npm run gen:module -w backend -- work)
 *
 * Создаёт src/modules/<name>/ с Nest-модулем, публичным index.ts и пустыми слоями
 * api / application / domain / infrastructure. Правила между слоями проверяет dependency-cruiser.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const LAYERS = ['api', 'application', 'domain', 'infrastructure'] as const;

const LAYER_HINTS: Record<(typeof LAYERS)[number], string> = {
  api: 'Контроллеры, request/response DTO, presenters. Вызывают use case, не репозиторий.',
  application:
    'Use cases и порты (абстрактные классы). Граница транзакции — здесь.',
  domain:
    'Чистый TypeScript: сущности, политики, машины состояний. Без Nest и Prisma.',
  infrastructure: 'Реализации портов: Prisma-репозитории, мапперы, адаптеры.',
};

function toPascalCase(name: string): string {
  return name
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function writeModuleFiles(root: string, name: string, className: string) {
  mkdirSync(root, { recursive: true });

  writeFileSync(
    join(root, `${name}.module.ts`),
    [
      "import { Module } from '@nestjs/common';",
      '',
      `/** ${toPascalCase(name)} — опишите границу модуля (§4.1 плана). */`,
      '@Module({',
      '  controllers: [],',
      '  providers: [],',
      '})',
      `export class ${className} {}`,
      '',
    ].join('\n'),
  );

  writeFileSync(
    join(root, 'index.ts'),
    [
      '// Публичный API модуля (§4.2 плана): другие модули импортируют только отсюда.',
      `export { ${className} } from './${name}.module';`,
      '',
    ].join('\n'),
  );

  for (const layer of LAYERS) {
    mkdirSync(join(root, layer));
    writeFileSync(join(root, layer, '.gitkeep'), `# ${LAYER_HINTS[layer]}\n`);
  }
}

function main(): void {
  const name = process.argv[2];
  if (!name || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) {
    console.error(
      'Укажите имя модуля в kebab-case: npm run gen:module -w backend -- <name>',
    );
    process.exit(1);
  }

  const root = join(__dirname, '..', 'src', 'modules', name);
  if (existsSync(root)) {
    console.error(`Модуль уже существует: src/modules/${name}`);
    process.exit(1);
  }

  const className = `${toPascalCase(name)}Module`;
  writeModuleFiles(root, name, className);

  console.log(`Создан src/modules/${name}/`);
  console.log('Дальше:');
  console.log(
    `  1. Подключите модуль в src/app.module.ts: import { ${className} } from './modules/${name}';`,
  );
  console.log(
    '  2. Добавьте модуль и его зависимости в таблицу и схему §4.1 плана.',
  );
  console.log(
    '  3. Межмодульные вызовы — только через фасад в index.ts (§4.4).',
  );
}

main();
