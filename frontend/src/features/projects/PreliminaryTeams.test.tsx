import { screen, within } from '@testing-library/react';
import { App } from '../../app/App';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';

beforeEach(() => {
  localStorage.clear();
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
  );
});

describe('подбор команды', () => {
  it('«Подбор команды»: сделки и число кандидатов', async () => {
    server.use(
      http.get(`${API}/preliminary-teams`, () =>
        ok(
          page([
            {
              dealId: 'deal-5',
              dealNumber: 5,
              dealTitle: 'SMM для «Беты»',
              clientId: 'c-5',
              directionId: null,
              candidates: 2,
            },
          ]),
        ),
      ),
    );
    renderWithProviders(<App />, {
      route: '/projects/preliminary',
      session: sessionWith(['references.read', 'preliminary_team.read']),
    });
    const row = (await screen.findByText(/SMM для «Беты»/)).closest('tr');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText('2')).toBeVisible();
  });
});
