import { assignmentOf } from '../../../test/support/access';
import { Role } from '../../../test/support/roles';
import { AccessContext } from './access-context';
import { P, type Permission } from './permissions';
import type { RoleAssignment } from './role-assignment';

const QAITADAN = 'direction-qaitadan';
const ADWAVE = 'direction-adwave';

/**
 * Сделок в системе ещё нет, поэтому правило ТЗ №2 (§8, «Несколько ролей») проверяется на
 * тестовых записях обоих направлений. Так раздел продаж будет отдавать сделки в PR-3:
 * записи отбирает самое узкое право, остальные поля добавляются для каждой отдельно.
 */
describe('Наборы полей при совмещении ролей (ТЗ №2, Т1)', () => {
  const ME = 'user-1';
  const deal = (id: string, owner: string, directionId: string | null) => ({
    id,
    owner,
    directionId,
    amount: '100',
    margin: '40',
  });
  const DEALS = [
    deal('own-adwave', ME, ADWAVE),
    deal('own-qaitadan', ME, QAITADAN),
    deal('own-new', ME, null),
    deal('other-adwave', 'user-2', ADWAVE),
    deal('other-new', 'user-2', null),
  ];

  /** id → какие поля видны. */
  function visibleFields(...assignments: RoleAssignment[]) {
    const access = new AccessContext('user-1', assignments, null);
    return Object.fromEntries(
      DEALS.flatMap(({ id, owner, directionId }) => {
        const sees = (permission: Permission) =>
          access.allows(permission, directionId, {
            RESPONSIBLE: owner === access.userId,
          });
        if (!sees(P.DEAL_AMOUNT_READ)) return [];
        const fields = [
          'amount',
          ...(sees(P.DEAL_READ) ? ['card'] : []),
          ...(sees(P.DEAL_FINANCE_READ) ? ['margin'] : []),
        ];
        return [[id, fields.join()]];
      }),
    );
  }

  const ROP = assignmentOf(Role.SALES_HEAD, [ADWAVE]);
  const FINANCIER = assignmentOf(Role.FINANCIER, null);
  const FULL = 'amount,card,margin';

  it('РОП видит целиком только свои сделки: в своём направлении и без направления', () => {
    expect(visibleFields(ROP)).toEqual({
      'own-adwave': FULL,
      'own-new': FULL,
    });
  });

  it('финансист видит суммы всех сделок, но не карточки и не маржу', () => {
    expect(visibleFields(FINANCIER)).toEqual(
      Object.fromEntries(DEALS.map(({ id }) => [id, 'amount'])),
    );
  });

  it('РОП + финансист: роли не расширяют друг другу ни записи, ни направления, ни поля', () => {
    expect(visibleFields(ROP, FINANCIER)).toEqual({
      'own-adwave': FULL,
      'own-new': FULL,
      'own-qaitadan': 'amount',
      'other-adwave': 'amount',
      'other-new': 'amount',
    });
  });

  it('CEO видит всё, исполнитель и администратор — ничего', () => {
    const ceo = visibleFields(assignmentOf(Role.CEO, null));
    expect(new Set(Object.values(ceo))).toEqual(new Set([FULL]));
    expect(Object.keys(ceo)).toHaveLength(DEALS.length);
    expect(
      visibleFields(
        assignmentOf(Role.PERFORMER, [ADWAVE, QAITADAN]),
        assignmentOf(Role.ADMIN, null),
      ),
    ).toEqual({});
  });
});
