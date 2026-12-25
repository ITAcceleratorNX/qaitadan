import { IdempotentRequests } from '../../src/platform/idempotency';
import { DomainError } from '../../src/platform/errors/domain-error';
import { type TestApp, createTestApp } from '../support/app';
import { createUser } from '../support/factories';

describe('Повтор запроса (ADR-35)', () => {
  let t: TestApp;
  let requests: IdempotentRequests;
  let actorId: string;
  let otherId: string;

  beforeAll(async () => {
    t = await createTestApp();
    requests = t.app.get(IdempotentRequests);
    actorId = (await createUser(t.prisma)).id;
    otherId = (await createUser(t.prisma)).id;
  });
  afterAll(async () => {
    await t.close();
  });

  const request = (key: string, body: unknown = { volume: '12' }) => ({
    actorId,
    operation: 'test',
    key,
    body,
  });
  const saved = (key: string) =>
    t.prisma.idempotentRequest.count({ where: { key } });

  it('тот же ключ и то же тело возвращают прежний результат без второго действия', async () => {
    const action = jest.fn().mockResolvedValue({ id: 'first' });

    await expect(
      requests.run(request('same', { a: 1, b: 2 }), action),
    ).resolves.toEqual({ id: 'first' });
    await expect(
      requests.run(request('same', { b: 2, a: 1 }), action),
    ).resolves.toEqual({ id: 'first' });

    expect(action).toHaveBeenCalledTimes(1);
    expect(await saved('same')).toBe(1);
  });

  it('другое тело с тем же ключом — конфликт, действие не выполняется', async () => {
    await requests.run(request('changed'), () =>
      Promise.resolve({ id: 'first' }),
    );
    const action = jest.fn();

    await expect(
      requests.run(request('changed', { volume: '13' }), action),
    ).rejects.toEqual(new DomainError('IDEMPOTENCY_KEY_REUSED'));
    expect(action).not.toHaveBeenCalled();
  });

  it('ключи разных авторов и действий не пересекаются', async () => {
    const run = (overrides: object, id: string) =>
      requests.run({ ...request('shared'), ...overrides }, () =>
        Promise.resolve({ id }),
      );

    expect(await run({}, 'own')).toEqual({ id: 'own' });
    expect(await run({ actorId: otherId }, 'other')).toEqual({ id: 'other' });
    expect(await run({ operation: 'another' }, 'another')).toEqual({
      id: 'another',
    });
  });

  it('неудавшееся действие ключ не занимает', async () => {
    await expect(
      requests.run(request('failed'), () =>
        Promise.reject(new DomainError('BAD_REQUEST')),
      ),
    ).rejects.toThrow('BAD_REQUEST');
    expect(await saved('failed')).toBe(0);

    await expect(
      requests.run(request('failed'), () => Promise.resolve({ id: 'retry' })),
    ).resolves.toEqual({ id: 'retry' });
  });

  it('одновременный повтор ждёт первый запрос и получает его результат', async () => {
    let finish = () => {};
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const second = jest.fn();
    let first = Promise.resolve({ id: '' });
    // Повтор начинается, когда блокировка уже у первого: иначе он может его обогнать
    await new Promise<void>((lockTaken) => {
      first = requests.run(request('race'), async () => {
        lockTaken();
        await finished;
        return { id: 'first' };
      });
    });
    const repeated = requests.run(request('race'), second);
    await waitForLock();
    finish();

    expect(await Promise.all([first, repeated])).toEqual([
      { id: 'first' },
      { id: 'first' },
    ]);
    expect(second).not.toHaveBeenCalled();
  });

  /** Второй запрос остановился на advisory-блокировке первого. */
  async function waitForLock() {
    for (;;) {
      const [row] = await t.prisma.$queryRaw<{ waiting: boolean }[]>`
        SELECT count(*) > 0 AS waiting FROM pg_locks
        WHERE locktype = 'advisory' AND NOT granted
          AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`;
      if (row?.waiting) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }
});
