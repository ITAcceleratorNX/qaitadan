import { connect, createServer } from 'node:net';

/**
 * Docker Desktop (Mac) не даёт контейнеру сеть машины. Тогда адрес стенда внутри
 * контейнера пересылается на машину (SMOKE_FORWARD=host:port): браузер открывает тот же
 * localhost, и Origin запросов совпадает с APP_ORIGIN.
 */
export default async function forward() {
  const target = process.env.SMOKE_FORWARD;
  if (!target) return undefined;

  const [host = '', port = ''] = target.split(':');
  const { port: localPort } = new URL(
    process.env.SMOKE_URL ?? 'http://localhost:8080',
  );
  const server = createServer((client) => {
    const upstream = connect(Number(port), host);
    client.pipe(upstream).pipe(client);
    client.on('error', () => upstream.destroy());
    upstream.on('error', () => client.destroy());
  });
  await new Promise<void>((resolve) => {
    server.listen(Number(localPort), '127.0.0.1', resolve);
  });
  return () =>
    new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
}
