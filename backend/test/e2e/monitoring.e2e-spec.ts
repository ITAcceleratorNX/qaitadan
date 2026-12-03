import { once } from 'node:events';
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gunzipSync } from 'node:zlib';
import { Controller, Get, Post } from '@nestjs/common';
import { Role } from '@prisma/client';
import * as Sentry from '@sentry/node';
import request from 'supertest';
import { DomainError } from '../../src/platform/errors/domain-error';
import { Authenticated, Public } from '../../src/platform/http/access-rule';
import { MetricsServer } from '../../src/platform/monitoring/metrics-server';
import { type TestApp, createTestApp } from '../support/app';
import { API, loginAs } from '../support/http';
import { metricDelta, metricValue, scrapeMetrics } from '../support/metrics';

/** Сообщение, после первой строки которого — данные, как у ошибок Prisma. */
const FAILURE = 'Сбой расчёта\nаргументы: оклад 777000, Нурланова';

@Controller('probe')
class ProbeController {
  @Get('fail/:id')
  @Public()
  fail(): never {
    throw new Error(FAILURE);
  }

  @Post('fail')
  @Public()
  failWithBody(): never {
    throw new Error(FAILURE);
  }

  @Get('mine')
  @Authenticated()
  failForUser(): never {
    throw new Error(FAILURE);
  }

  @Get('missing/:id')
  @Public()
  missing(): never {
    throw new DomainError('NOT_FOUND');
  }
}

describe('Метрики Prometheus (§13.2)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({ controllers: [ProbeController] });
  });

  afterAll(async () => {
    await t.close();
  });

  it('считает запросы по шаблону маршрута: без id, параметров адреса и проверок здоровья', async () => {
    const before = await scrapeMetrics(t);

    await request(t.server)
      .get(`${API}/probe/missing/42?q=Нурланова`)
      .expect(404);
    await request(t.server).get(`${API}/no-such-route?q=Нурланова`).expect(404);
    await request(t.server).get(`${API}/health/ready`).expect(200);
    await request(t.server).get(`${API}/auth/me`).expect(401);

    const after = await scrapeMetrics(t);
    const count = (route: string, method: string, status: string) =>
      metricDelta(
        before,
        after,
        `http_request_duration_seconds_count{route="${route}",method="${method}",status="${status}"}`,
      );
    expect(count(`${API}/probe/missing/:id`, 'GET', '404')).toBe(1);
    expect(count('unmatched', 'GET', '404')).toBe(1);
    expect(count(`${API}/auth/me`, 'GET', '401')).toBe(1);
    expect(after).not.toMatch(/health|Нурланова|\?q=|\/42"/);
  });

  it('показывает соединения с базой и предел сервера', async () => {
    const text = await scrapeMetrics(t);

    expect(metricValue(text, 'db_connections_open')).toBeGreaterThan(0);
    expect(metricValue(text, 'db_connections_max')).toBeGreaterThan(
      metricValue(text, 'db_connections_open'),
    );
    expect(text).toContain('nodejs_eventloop_lag_seconds');
  });

  it('доступны только на внутреннем порту и только по GET /metrics', async () => {
    await request(t.server).get('/metrics').expect(404);
    await request(t.server).get(`${API}/metrics`).expect(404);

    const base = `http://127.0.0.1:${t.app.get(MetricsServer).port}`;
    expect((await fetch(`${base}/`)).status).toBe(404);
    expect((await fetch(`${base}/metrics`, { method: 'POST' })).status).toBe(
      404,
    );
  });
});

interface Received {
  readonly raw: string;
  readonly event: Sentry.Event;
}

/** Сервер приёма ошибок вместо Sentry: формат конверта тот же. */
async function fakeSentry() {
  const received: Received[] = [];
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const raw = (
        req.headers['content-encoding'] === 'gzip' ? gunzipSync(body) : body
      ).toString('utf8');
      // Конверт: заголовок, затем пары «заголовок элемента — элемент», по строке на каждый
      const lines = raw.split('\n').filter((line) => line !== '');
      for (let i = 1; i + 1 < lines.length; i += 2) {
        const header = JSON.parse(lines[i] ?? '{}') as { type?: string };
        if (header.type === 'event') {
          received.push({
            raw,
            event: JSON.parse(lines[i + 1] ?? '{}') as Sentry.Event,
          });
        }
      }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}');
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  return {
    received,
    dsn: `http://public@127.0.0.1:${port}/1`,
    close: async () => {
      server.close();
      await once(server, 'close');
    },
  };
}

describe('Ошибки в Sentry (§13.3)', () => {
  let t: TestApp;
  let sentry: Awaited<ReturnType<typeof fakeSentry>>;

  beforeAll(async () => {
    sentry = await fakeSentry();
    t = await createTestApp({
      controllers: [ProbeController],
      env: {
        SENTRY_DSN: sentry.dsn,
        SENTRY_ENVIRONMENT: 'staging',
        APP_RELEASE: 'test-release',
      },
    });
  });

  afterAll(async () => {
    await t.close();
    await sentry.close();
  });

  beforeEach(() => {
    sentry.received.length = 0;
  });

  it('ошибка сервера приходит с requestId из ответа, маршрутом и версией', async () => {
    const response = await request(t.server)
      .get(`${API}/probe/fail/42?q=Нурланова`)
      .set('Cookie', 'refresh_token=cookie-secret')
      .set('Authorization', 'Bearer header-secret')
      .expect(500);
    await Sentry.flush(2000);

    expect(sentry.received).toHaveLength(1);
    const [{ raw, event }] = sentry.received as [Received];
    expect(event).toMatchObject({
      environment: 'staging',
      release: 'test-release',
      tags: {
        requestId: response.headers['x-request-id'] as string,
        route: `${API}/probe/fail/:id`,
        method: 'GET',
      },
      exception: { values: [{ type: 'Error', value: 'Сбой расчёта' }] },
    });
    expect(raw).not.toMatch(
      /Нурланова|777000|cookie-secret|header-secret|\/42/,
    );
  });

  it('тело запроса в отчёт не попадает', async () => {
    await request(t.server)
      .post(`${API}/probe/fail`)
      .send({ salary: '888000', fullName: 'Ахметова' })
      .expect(500);
    await Sentry.flush(2000);

    expect(sentry.received).toHaveLength(1);
    expect(sentry.received[0]?.raw).not.toMatch(/888000|Ахметова|salary/);
  });

  it('о пользователе — только id', async () => {
    const session = await loginAs(t.server, t.prisma, Role.PERFORMER);

    await request(t.server)
      .get(`${API}/probe/mine`)
      .set(session.auth)
      .expect(500);
    await Sentry.flush(2000);

    expect(sentry.received[0]?.event.user).toEqual({ id: session.user.id });
    expect(sentry.received[0]?.raw).not.toContain(session.user.email);
  });

  it('ошибки клиента (4xx) не отправляются', async () => {
    await request(t.server).get(`${API}/probe/missing/1`).expect(404);
    await request(t.server).get(`${API}/auth/me`).expect(401);
    await Sentry.flush(2000);

    expect(sentry.received).toHaveLength(0);
  });
});
