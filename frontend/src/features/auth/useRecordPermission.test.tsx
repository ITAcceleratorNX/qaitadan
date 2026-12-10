import { screen } from '@testing-library/react';
import { renderWithProviders, sessionWithGrants } from '../../test/render';
import { useRecordPermission } from './useRecordPermission';

function Probe({
  directionId,
  responsibleUserId,
}: {
  directionId: string | null;
  responsibleUserId?: string;
}) {
  const can = useRecordPermission();
  return (
    <p>
      {can('deal.write', { directionId, responsibleUserId })
        ? 'Разрешено'
        : 'Запрещено'}
    </p>
  );
}
it('право ALL одного направления не показывает изменение в другом', async () => {
  renderWithProviders(<Probe directionId="adwave" />, {
    session: sessionWithGrants([
      { permission: 'deal.write', scope: 'ALL', directionIds: ['qaitadan'] },
    ]),
  });
  expect(await screen.findByText('Запрещено')).toBeVisible();
});
it('заявку без направления можно вести по области ALL', async () => {
  renderWithProviders(<Probe directionId={null} />, {
    session: sessionWithGrants([
      { permission: 'deal.write', scope: 'ALL', directionIds: ['qaitadan'] },
    ]),
  });
  expect(await screen.findByText('Разрешено')).toBeVisible();
});
it('область RESPONSIBLE разрешает только собственную сделку', async () => {
  renderWithProviders(
    <Probe directionId="qaitadan" responsibleUserId="other" />,
    {
      session: sessionWithGrants([
        { permission: 'deal.write', scope: 'RESPONSIBLE', directionIds: null },
      ]),
    },
  );
  expect(await screen.findByText('Запрещено')).toBeVisible();
});
