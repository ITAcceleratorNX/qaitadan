import { JwtService } from '@nestjs/jwt';
import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { type AuthSession, errorOf, getMe, loginAs } from '../support/http';

describe('Access-токен: подделка (e2e, SEC-6)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  const login = () => loginAs(t.server, t.prisma, Role.PERFORMER);

  const sign = async (
    session: AuthSession,
    options: Parameters<JwtService['signAsync']>[1],
  ) => {
    const jwt = t.app.get(JwtService, { strict: false });
    const { sid } = jwt.decode<{ sid: string }>(session.token);
    const token = await jwt.signAsync({ sub: session.user.id, sid }, options);
    return { auth: { Authorization: `Bearer ${token}` } };
  };

  it('без подмены принимается (контроль)', async () => {
    await getMe(t.server, await sign(await login(), {})).expect(200);
  });

  it.each([
    ['другой издатель', { issuer: 'another-system' }],
    ['другое назначение', { audience: 'another-api' }],
    ['другой алгоритм', { algorithm: 'HS512' as const }],
    ['истёкший', { expiresIn: -10 }],
    ['другой секрет', { secret: 'x'.repeat(40) }],
  ])('отклоняется: %s', async (_name, options) => {
    const forged = await sign(await login(), options);

    const response = await getMe(t.server, forged).expect(401);

    expect(errorOf(response).code).toBe('UNAUTHORIZED');
  });

  it('без подписи (alg=none) отклоняется', async () => {
    const session = await login();
    const [, payload = ''] = session.token.split('.');
    const header = Buffer.from('{"alg":"none","typ":"JWT"}').toString(
      'base64url',
    );

    await getMe(t.server, {
      auth: { Authorization: `Bearer ${header}.${payload}.` },
    }).expect(401);
  });

  it('с чужой сессией не работает', async () => {
    const [mine, victim] = [await login(), await login()];
    const jwt = t.app.get(JwtService, { strict: false });
    const { sid } = jwt.decode<{ sid: string }>(mine.token);
    const token = await jwt.signAsync({ sub: victim.user.id, sid });

    await getMe(t.server, {
      auth: { Authorization: `Bearer ${token}` },
    }).expect(401);
  });
});
