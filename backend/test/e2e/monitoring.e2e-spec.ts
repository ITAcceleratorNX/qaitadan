import { Controller, Get } from '@nestjs/common';
import request from 'supertest';
import { DomainError } from '../../src/platform/errors/domain-error';
import { Public } from '../../src/platform/http/access-rule';
import { MetricsServer } from '../../src/platform/monitoring/metrics-server';
import { type TestApp, createTestApp } from '../support/app';
import { API } from '../support/http';
import { metricDelta, metricValue, scrapeMetrics } from '../support/metrics';

@Controller('probe')
class ProbeController {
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
