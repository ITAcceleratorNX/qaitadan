import { screen } from '@testing-library/react';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import { ReferencesProvider } from '../references/ReferencesContext';
import { ContractCard } from './ContractCard';

const head = {
  id: 'c1',
  number: 'TEST-1',
  kind: 'CONTRACT',
  status: 'DRAFT',
  directionId: 'd1',
  dealId: 'deal1',
  currentVersionId: 'old',
  version: 3,
};
const base = {
  contractId: 'c1',
  currency: 'KZT',
  amount: '1800000.00',
  startsOn: '2026-12-10',
  endsOn: '2027-01-10',
  version: 1,
  items: [],
};
const old = { ...base, id: 'old', status: 'APPROVED', versionNo: 1 };
const draft = { ...base, id: 'new', status: 'DRAFT', versionNo: 2 };
const session = sessionWith([
  'contract.read',
  'contract.write',
  'contract.approve',
  'contract.sign',
]);
function renderCard() {
  return renderWithProviders(
    <ReferencesProvider>
      <ContractCard id="c1" onClose={vi.fn()} />
    </ReferencesProvider>,
    { session },
  );
}
beforeEach(() => {
  server.use(
    http.get(`${API}/contracts/c1`, () => ok(head)),
    http.get(`${API}/private-files`, () => ok(page([]))),
    http.get(`${API}/contract-versions/:id/reviews`, () => ok(page([]))),
    http.get(`${API}/contract-versions/:id/approvals`, () => ok(page([]))),
  );
});

it('смена редакции сбрасывает выбранный файл, а историческая редакция не предлагает изменения', async () => {
  server.use(
    http.get(`${API}/contracts/c1/versions`, () => ok(page([draft, old]))),
  );
  const { user } = renderCard();
  await user.upload(
    await screen.findByLabelText(/Файл PDF или DOCX/),
    new File(['test'], 'contract.pdf', { type: 'application/pdf' }),
  );
  expect(screen.getByRole('button', { name: 'Загрузить файл' })).toBeEnabled();
  await user.click(screen.getByRole('button', { name: 'Редакция договора' }));
  await user.click(await screen.findByRole('option', { name: /Редакция 1/ }));
  expect(
    await screen.findByText(/Историческая редакция: только просмотр/),
  ).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Подтвердить подписание' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', {
      name: 'Комментарий / юридическая проверка',
    }),
  ).not.toBeInTheDocument();
  expect(screen.queryByLabelText(/Файл PDF или DOCX/)).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Редакция договора' }));
  await user.click(await screen.findByRole('option', { name: /Редакция 2/ }));
  expect(
    await screen.findByRole('button', { name: 'Загрузить файл' }),
  ).toBeDisabled();
});

it('после создания новой редакции сразу показывает её вместо старой', async () => {
  let created = false;
  server.use(
    http.get(`${API}/contracts/c1/versions`, () =>
      ok(page(created ? [draft, old] : [old])),
    ),
    http.post(`${API}/contracts/c1/versions`, () => {
      created = true;
      return ok(draft, 201);
    }),
  );
  const { user } = renderCard();
  await user.click(
    await screen.findByRole('button', { name: 'Новая редакция' }),
  );
  expect(
    await screen.findByText(/Структурированное приложение · редакция 2/),
  ).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Передать на согласование' }),
  ).toBeVisible();
});

it.each([
  [[], false],
  [['CONTRACT_DRAFT'], false],
  [['APPENDIX'], false],
  [['CONTRACT_DRAFT', 'APPENDIX'], true],
] as const)('проверяет файлы текущей редакции %j', async (types, ready) => {
  server.use(
    http.get(`${API}/contracts/c1/versions`, () => ok(page([draft, old]))),
    http.get(`${API}/private-files`, () =>
      ok(
        page([
          ...types.map((type) => ({
            id: type,
            type,
            contractVersionId: 'new',
            fileName: type,
          })),
          {
            id: 'old-file',
            type: 'APPENDIX',
            contractVersionId: 'old',
            fileName: 'old.pdf',
          },
        ]),
      ),
    ),
  );
  renderCard();
  await screen.findByText(types[0] ?? 'Файлов пока нет.');
  const button = screen.getByRole('button', {
    name: 'Передать на согласование',
  });
  if (ready) expect(button).toBeEnabled();
  else expect(button).toBeDisabled();
});
