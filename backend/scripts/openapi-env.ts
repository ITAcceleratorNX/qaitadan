// Импортируется первым в scripts/openapi.ts. Настройки проверяются при загрузке AppModule,
// но документу они не нужны: в режиме preview подключений нет, поэтому подходят заглушки.
process.env.DATABASE_URL ??= 'postgresql://openapi@127.0.0.1:1/openapi';
process.env.JWT_SECRET ??= 'openapi-export-only-'.padEnd(32, '0');
