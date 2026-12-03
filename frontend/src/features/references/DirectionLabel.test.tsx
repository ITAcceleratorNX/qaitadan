import { screen } from '@testing-library/react';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import { DirectionLabel, DirectionLabels } from './DirectionLabel';
import { ReferencesProvider } from './ReferencesContext';

const ADWAVE = {
  id: '00000000-0000-4000-8000-0000000000d1',
  code: 'ADWAVE',
  name: 'Adwave',
  color: '#1f6f8b',
  isActive: true,
  sortOrder: 1,
};

function renderLabels(ui: React.ReactNode) {
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([ADWAVE]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
  );
  return renderWithProviders(<ReferencesProvider>{ui}</ReferencesProvider>, {
    session: sessionWith(['references.read']),
  });
}

describe('DirectionLabels', () => {
  it('без цвета в ответе берёт его из справочника', async () => {
    renderLabels(
      <DirectionLabel direction={{ id: ADWAVE.id, name: 'Adwave' }} />,
    );
    const tag = await screen.findByText('Adwave');
    expect(tag.style.getPropertyValue('--tag-color')).toBe('#1f6f8b');
  });

  it('запись без направлений относится ко всем', async () => {
    renderLabels(<DirectionLabels directions={[]} />);
    expect(await screen.findByText('Все направления')).toBeVisible();
  });
});
