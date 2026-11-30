import { AuditAction } from '@prisma/client';
import request from 'supertest';
import { AttemptThrottle } from '../../src/access/auth/throttle/attempt-throttle';
import { loginTargets } from '../../src/access/auth/throttle/throttle-rules';
import { type TestApp, createTestApp } from '../support/app';
import { MutableClock } from '../support/clock';
import { TEST_PASSWORD, createUser } from '../support/factories';
import { API, errorOf } from '../support/http';

describe('Ограничение попыток входа (e2e, SEC-4)', () => {
  let clock: MutableClock;
  let t: TestApp;
  let throttle: AttemptThrottle;

  beforeEach(async () => {
    clock = new MutableClock();
    // Один reverse proxy: адрес клиента берётся из X-Forwarded-For
    t = await createTestApp({ clock, env: { TRUST_PROXY: '1' } });
    throttle = t.app.get(AttemptThrottle, { strict: false });
  });

  afterEach(async () => {
    await t.close();
  });

  const attempt = (email: string, password: string, ip = '203.0.113.1') =>
    request(t.server)
      .post(`${API}/auth/login`)
      .set('X-Forwarded-For', ip)
      .send({ email, password });

  async function fail(email: string, times: number, ip?: string) {
    for (let i = 0; i < times; i += 1) {
      await attempt(email, 'wrong-password', ip).expect(401);
    }
  }

  /** Попытка без проверки пароля: для правил с большим порогом. */
  const consume = (email: string, ip: string) =>
    throttle.consume(loginTargets(email, ip));

  it('после 5 ошибок не пускает даже с верным паролем и сообщает, когда повторить', async () => {
    const user = await createUser(t.prisma);
    await fail(user.email, 5);

    const response = await attempt(user.email, TEST_PASSWORD).expect(429);

    expect(errorOf(response).code).toBe('TOO_MANY_ATTEMPTS');
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(55);
    expect(Number(response.headers['retry-after'])).toBeLessThanOrEqual(60);
    expect(errorOf(response).details).toEqual({
      retryAfterSeconds: Number(response.headers['retry-after']),
    });
  });

  it('пауза растёт: 1, 2, 4, 8 и дальше 15 минут', async () => {
    const user = await createUser(t.prisma);
    await fail(user.email, 4);

    for (const minutes of [1, 2, 4, 8, 15, 15]) {
      await fail(user.email, 1);
      clock.advance({ minutes: minutes - 1, seconds: 50 });
      await attempt(user.email, TEST_PASSWORD).expect(429);
      clock.advance({ seconds: 11 });
    }
  });

  it('запросы во время паузы её не продлевают; после паузы верный пароль сбрасывает счётчик', async () => {
    const user = await createUser(t.prisma);
    await fail(user.email, 5);
    for (let i = 0; i < 20; i += 1) {
      await attempt(user.email, 'wrong-password').expect(429);
    }
    clock.advance({ seconds: 61 });

    await attempt(user.email, TEST_PASSWORD).expect(200);

    await fail(user.email, 4);
    await attempt(user.email, TEST_PASSWORD).expect(200);
  });

  it('пачка одновременных запросов не проверяет больше 5 паролей', async () => {
    const user = await createUser(t.prisma);

    const responses = await Promise.all(
      Array.from({ length: 30 }, () => attempt(user.email, 'wrong-password')),
    );

    const count = (status: number) =>
      responses.filter((r) => r.status === status).length;
    expect({ checked: count(401), blocked: count(429) }).toEqual({
      checked: 5,
      blocked: 25,
    });
  });

  it('регистр email не даёт новых попыток', async () => {
    const user = await createUser(t.prisma);
    await fail(user.email, 3);
    await fail(user.email.toUpperCase(), 2);

    await attempt(user.email, TEST_PASSWORD).expect(429);
  });

  it('ограничение касается только этой сети и email', async () => {
    const [blocked, colleague] = [
      await createUser(t.prisma),
      await createUser(t.prisma),
    ];
    await fail(blocked.email, 5);

    await attempt(colleague.email, TEST_PASSWORD).expect(200);
    await attempt(blocked.email, TEST_PASSWORD, '198.51.100.7').expect(200);
  });

  it('IPv6-адреса из одной сети /64 считаются одним клиентом', async () => {
    const user = await createUser(t.prisma);
    for (let i = 1; i <= 5; i += 1) {
      await fail(user.email, 1, `2001:db8:1:2::${i}`);
    }

    await attempt(user.email, TEST_PASSWORD, '2001:db8:1:2:ffff::1').expect(
      429,
    );
    await attempt(user.email, TEST_PASSWORD, '2001:db8:1:3::1').expect(200);
  });

  it('подделанный X-Forwarded-For не даёт новых попыток', async () => {
    const user = await createUser(t.prisma);
    for (let i = 1; i <= 5; i += 1) {
      // Клиент дописывает адреса слева, последний добавляет наш proxy
      await fail(user.email, 1, `10.0.0.${i}, 203.0.113.1`);
    }

    await attempt(user.email, TEST_PASSWORD, '10.9.9.9, 203.0.113.1').expect(
      429,
    );
  });

  it('с одного адреса нельзя заблокировать вход в чужую учётную запись', async () => {
    const victim = await createUser(t.prisma);
    await fail(victim.email, 5);
    for (let i = 0; i < 120; i += 1) {
      await expect(consume(victim.email, '203.0.113.1')).rejects.toMatchObject({
        code: 'TOO_MANY_ATTEMPTS',
      });
    }

    await attempt(victim.email, TEST_PASSWORD, '198.51.100.7').expect(200);
  });

  it('перебор одного email с многих адресов ограничен: меньше 100 попыток в час', async () => {
    const victim = await createUser(t.prisma);
    let allowed = 0;
    // 200 адресов; через каждые 20 попыток проходит 5 минут — всего 50 минут
    for (let i = 0; i < 200; i += 1) {
      if (i > 0 && i % 20 === 0) clock.advance({ minutes: 5 });
      const passed = await consume(victim.email, `198.51.100.${i}`).then(
        () => true,
        () => false,
      );
      if (passed) allowed += 1;
    }

    expect(allowed).toBeGreaterThanOrEqual(90);
    expect(allowed).toBeLessThan(100);
  });

  it('перебор многих email с одного адреса ограничен, успешный вход попытку возвращает', async () => {
    const office = '203.0.113.50';
    for (let i = 0; i < 150; i += 1) {
      const targets = loginTargets(`employee${i}@test.local`, office);
      await throttle.consume(targets);
      await throttle.succeed(targets);
    }

    for (let i = 0; i < 100; i += 1) {
      await consume(`victim${i}@test.local`, office);
    }

    await expect(consume('victim101@test.local', office)).rejects.toMatchObject(
      { code: 'TOO_MANY_ATTEMPTS' },
    );
  });

  it('через сутки без попыток счётчик начинается заново', async () => {
    const user = await createUser(t.prisma);
    await fail(user.email, 4);
    clock.advance({ hours: 25 });

    await fail(user.email, 4);

    await attempt(user.email, TEST_PASSWORD).expect(200);
  });

  it('истёкшие счётчики удаляются при успешном входе, действующие остаются', async () => {
    const user = await createUser(t.prisma);
    await fail('old@test.local', 1, '198.51.100.1');
    clock.advance({ hours: 25 });
    await fail('recent@test.local', 1, '198.51.100.2');

    await attempt(user.email, TEST_PASSWORD).expect(200);

    const keys = (await t.prisma.authThrottle.findMany()).map((r) => r.key);
    const [recent] = loginTargets('recent@test.local', '198.51.100.2');
    const [old] = loginTargets('old@test.local', '198.51.100.1');
    expect(keys).toContain(recent?.key);
    expect(keys).not.toContain(old?.key);
  });

  it('в базе нет введённых email и адресов, а неизвестный email не попадает в журнал', async () => {
    const user = await createUser(t.prisma);
    await fail('my-password-by-mistake@test.local', 1);
    await fail(user.email, 1);

    const throttles = JSON.stringify(await t.prisma.authThrottle.findMany());
    expect(throttles).not.toContain('@');
    expect(throttles).not.toContain('203.0.113.1');
    expect(
      await t.prisma.auditLog.findMany({
        where: { action: AuditAction.LOGIN_FAILED },
        select: { entityId: true, ip: true, actorUserId: true },
      }),
    ).toEqual([{ entityId: user.id, ip: '203.0.113.1', actorUserId: null }]);
  });
});
