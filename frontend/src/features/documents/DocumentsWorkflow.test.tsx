import { screen, waitFor } from '@testing-library/react';
import type {
  ContractResponse,
  ContractVersionResponse,
} from '../../shared/api/schema';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import { ContractSignModal } from './ContractSignModal';
import { FileManager } from './FileManager';
import { ProjectLaunch } from './ProjectLaunch';

describe('Документы: подписание, файлы и запуск', () => {
  it('подписывает выбранную редакцию по ID файла после подтверждения обеих сторон', async () => {
    let payload: unknown;
    const onClose = vi.fn();
    server.use(
      http.get(`${API}/private-files`, () =>
        ok(
          page([
            {
              id: 'signed-1',
              fileName: 'signed.pdf',
              type: 'SIGNED',
              contractVersionId: 'version-1',
            },
            {
              id: 'old',
              fileName: 'old.pdf',
              type: 'SIGNED',
              contractVersionId: 'version-0',
            },
          ]),
        ),
      ),
      http.post(`${API}/contracts/contract-1/sign`, async ({ request }) => {
        payload = await request.json();
        return ok({ id: 'contract-1', status: 'SIGNED' });
      }),
    );
    const { user } = renderWithProviders(
      <ContractSignModal
        contract={
          { id: 'contract-1', dealId: 'deal-1', version: 7 } as ContractResponse
        }
        version={{ id: 'version-1' } as ContractVersionResponse}
        onClose={onClose}
      />,
      { session: sessionWith(['contract.read', 'contract.sign']) },
    );
    await user.click(
      await screen.findByRole('button', { name: /Подписанный комплект/ }),
    );
    expect(
      await screen.findByRole('option', { name: 'signed.pdf' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('option', { name: 'old.pdf' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'signed.pdf' }));
    await user.click(
      screen.getByRole('button', { name: 'Подтвердить подписание' }),
    );
    expect(
      await screen.findByText('Подтвердите подписание обеими сторонами'),
    ).toBeVisible();
    await user.click(screen.getByLabelText(/Проверил подписание договора/));
    await user.click(
      screen.getByRole('button', { name: 'Подтвердить подписание' }),
    );
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(payload).toMatchObject({ version: 7, signedDocumentId: 'signed-1' });
    expect(Object.keys(payload as object).sort()).toEqual([
      'signedDocumentId',
      'signedOn',
      'version',
    ]);
  });
  it('передаёт назначение и версию файла и обновляет список после загрузки', async () => {
    let payload: unknown;
    let uploaded = false;
    const metadata = {
      id: 'file-1',
      fileName: 'appendix.pdf',
      type: 'APPENDIX',
      contractVersionId: 'version-1',
    };
    server.use(
      http.get(`${API}/private-files`, () =>
        ok(page(uploaded ? [metadata] : [])),
      ),
      http.post(`${API}/private-files`, async ({ request }) => {
        payload = await request.json();
        uploaded = true;
        return ok(metadata);
      }),
    );
    const { user } = renderWithProviders(
      <FileManager
        dealId="deal-1"
        contractVersionId="version-1"
        uploadTypes={['APPENDIX']}
      />,
      { session: sessionWith(['contract.read', 'contract.write']) },
    );
    await user.upload(
      await screen.findByLabelText(/Файл PDF или DOCX/),
      new File(['%PDF-test'], 'appendix.pdf', { type: 'application/pdf' }),
    );
    expect(screen.getByText('appendix.pdf')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Загрузить файл' }));
    expect(
      await screen.findByRole('button', { name: 'Скачать' }),
    ).toBeVisible();
    expect(screen.getByText('Файл не выбран')).toBeVisible();
    expect(payload).toMatchObject({
      dealId: 'deal-1',
      contractVersionId: 'version-1',
      type: 'APPENDIX',
      fileName: 'appendix.pdf',
    });
  });
  it('показывает ошибку отдельно от подписи и повторяет только запуск', async () => {
    let completed = false;
    let payload: unknown;
    server.use(
      http.get(`${API}/contracts/contract-1/launch`, () =>
        ok({
          state: completed ? 'SUCCEEDED' : 'FAILED',
          attempts: completed ? 2 : 1,
          projectId: completed ? 'project-1' : null,
          errorCode: completed ? null : 'PROJECT_LAUNCH_FAILED',
          canRetry: true,
        }),
      ),
      http.post(
        `${API}/contracts/contract-1/launch/retry`,
        async ({ request }) => {
          payload = await request.json();
          completed = true;
          return ok({
            state: 'SUCCEEDED',
            attempts: 2,
            projectId: 'project-1',
            errorCode: null,
            canRetry: true,
          });
        },
      ),
    );
    const { user } = renderWithProviders(
      <ProjectLaunch contractId="contract-1" />,
      {
        session: sessionWith([
          'contract.read',
          'contract.sign',
          'project.read',
        ]),
      },
    );
    expect(await screen.findByText('Ошибка запуска проекта')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Повторить запуск' }));
    expect(await screen.findByText('Проект создан')).toBeVisible();
    expect(payload).toEqual({ attempts: 1 });
    expect(
      screen.getByRole('link', { name: 'Открыть проект' }),
    ).toHaveAttribute('href', '/projects?project=project-1');
    expect(
      screen.queryByRole('button', { name: 'Повторить запуск' }),
    ).not.toBeInTheDocument();
  });
  it('РОП видит успешный запуск без закрытой ссылки на проект и повтора', async () => {
    server.use(
      http.get(`${API}/contracts/contract-1/launch`, () =>
        ok({
          state: 'SUCCEEDED',
          attempts: 1,
          projectId: null,
          errorCode: null,
          canRetry: false,
        }),
      ),
    );
    renderWithProviders(<ProjectLaunch contractId="contract-1" />, {
      session: sessionWith(['contract.read']),
    });
    expect(await screen.findByText('Проект создан')).toBeVisible();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
  it('бухгалтер видит успешный запуск без ссылки на недоступный раздел проектов', async () => {
    server.use(
      http.get(`${API}/contracts/contract-1/launch`, () =>
        ok({
          state: 'SUCCEEDED',
          attempts: 1,
          projectId: 'project-1',
          errorCode: null,
          canRetry: true,
        }),
      ),
    );
    renderWithProviders(<ProjectLaunch contractId="contract-1" />, {
      session: sessionWith([
        'contract.read',
        'contract.sign',
        'project.link.read',
      ]),
    });
    expect(await screen.findByText('Проект создан')).toBeVisible();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
  it('во время создания проекта не предлагает повторный запуск', async () => {
    server.use(
      http.get(`${API}/contracts/contract-1/launch`, () =>
        ok({ state: 'PENDING', attempts: 0, projectId: null, canRetry: true }),
      ),
    );
    renderWithProviders(<ProjectLaunch contractId="contract-1" />, {
      session: sessionWith(['contract.read', 'contract.sign']),
    });
    expect(await screen.findByText('Проект создаётся…')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Повторить запуск' }),
    ).not.toBeInTheDocument();
  });
});
