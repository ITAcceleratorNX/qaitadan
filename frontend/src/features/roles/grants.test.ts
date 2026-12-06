import {
  diffGrants,
  freeScopes,
  grantsFromPermissions,
  levelOf,
  missingRequirements,
  newGrant,
  withLevel,
  type Grant,
} from './grants';
import { CATALOG } from '../../test/access-catalog';

const grant = (
  resource: string,
  level: string,
  scope: Grant['scope'] = 'ALL',
): Grant => ({ resource, level, scope });

const resource = (code: string) => {
  const found = CATALOG.resources.find((item) => item.code === code);
  if (!found) throw new Error(code);
  return found;
};

describe('права роли', () => {
  it('уровень: чувствительное право не о себе — «Руководство»', () => {
    expect(levelOf(CATALOG, [grant('clients', 'READ')])).toBe('STANDARD');
    expect(levelOf(CATALOG, [grant('compensation', 'READ', 'SELF')])).toBe(
      'STANDARD',
    );
    expect(levelOf(CATALOG, [grant('clients', 'WRITE', 'RESPONSIBLE')])).toBe(
      'MANAGEMENT',
    );
  });

  it('новое право — самый узкий уровень в самой узкой свободной области', () => {
    const clients = resource('clients');

    expect(newGrant(clients, [])).toEqual(
      grant('clients', 'READ', 'RESPONSIBLE'),
    );
    expect(
      newGrant(clients, [grant('clients', 'READ', 'RESPONSIBLE')]),
    ).toEqual(grant('clients', 'READ', 'ALL'));
    expect(
      newGrant(clients, [
        grant('clients', 'READ', 'RESPONSIBLE'),
        grant('clients', 'READ', 'ALL'),
      ]),
    ).toBeNull();
  });

  it('другой уровень сохраняет область, если она у него есть, и свободные области', () => {
    const own = grant('clients', 'READ', 'RESPONSIBLE');

    expect(withLevel(CATALOG, own, 'WRITE')).toEqual(
      grant('clients', 'WRITE', 'RESPONSIBLE'),
    );
    expect(
      freeScopes(CATALOG, [own, grant('clients', 'READ', 'ALL')], own),
    ).toEqual(['RESPONSIBLE']);
  });

  it('требования: в той же области или во всех', () => {
    const write = grant('clients', 'WRITE', 'RESPONSIBLE');

    expect(missingRequirements(CATALOG, [write])).toEqual([
      { grant: write, resource: 'requisites', level: 'READ' },
    ]);
    expect(
      missingRequirements(CATALOG, [write, grant('requisites', 'READ')]),
    ).toEqual([]);
  });

  it('отличия от сохранённой роли: добавлено, изменено, убрано', () => {
    const saved = [grant('clients', 'READ'), grant('requisites', 'READ')];
    const draft = [grant('clients', 'WRITE'), grant('compensation', 'READ')];

    expect(diffGrants(saved, draft)).toEqual({
      added: [grant('compensation', 'READ')],
      changed: [
        { from: grant('clients', 'READ'), to: grant('clients', 'WRITE') },
      ],
      removed: [grant('requisites', 'READ')],
    });
  });

  it('права системной роли — самые широкие уровни, все разрешения которых есть', () => {
    expect(
      grantsFromPermissions(CATALOG, [
        { permission: 'client.read', scope: 'ALL' },
        { permission: 'client.write', scope: 'ALL' },
        { permission: 'client.read', scope: 'RESPONSIBLE' },
        { permission: 'compensation.read', scope: 'SELF' },
      ]),
    ).toEqual([
      grant('clients', 'WRITE', 'ALL'),
      grant('clients', 'READ', 'RESPONSIBLE'),
      grant('compensation', 'READ', 'SELF'),
    ]);
  });
});
