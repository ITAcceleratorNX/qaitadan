import { createHash } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import type { TestApp } from './app';
import { dataOf, type ApiClient } from './http';
let pdf: Promise<Buffer> | undefined;
export function testPdf() {
  pdf ??= (async () => {
    const document = await PDFDocument.create();
    document.addPage().drawText('Signed agreement and appendix');
    return Buffer.from(await document.save());
  })();
  return pdf;
}
export async function seedDraftFiles(
  t: TestApp,
  contractId: string,
  versionId: string,
  dealId: string,
) {
  const bytes = await testPdf();
  for (const type of ['CONTRACT_DRAFT', 'APPENDIX'])
    await t.prisma.document.create({
      data: {
        type,
        fileName: `${type}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: bytes.length,
        contractId,
        contractVersionId: versionId,
        dealId,
        content: {
          create: {
            bytes: Uint8Array.from(bytes),
            sha256: createHash('sha256').update(bytes).digest('hex'),
          },
        },
      },
    });
}
export async function uploadDraftFiles(api: ApiClient, versionId: string) {
  const version = dataOf<{ dealId: string }>(
    await api.get(`/contract-versions/${versionId}`).expect(200),
  );
  const base64 = (await testPdf()).toString('base64');
  for (const type of ['CONTRACT_DRAFT', 'APPENDIX'])
    await api
      .post('/private-files', {
        type,
        fileName: `${type}.pdf`,
        base64,
        dealId: version.dealId,
        contractVersionId: versionId,
      })
      .expect(201);
}
export async function signedFile(api: ApiClient, id: string) {
  const head = dataOf<{ dealId: string; currentVersionId: string }>(
    await api.get(`/contracts/${id}`).expect(200),
  );
  return dataOf<{ id: string }>(
    await api
      .post('/private-files', {
        type: 'SIGNED',
        fileName: 'signed.pdf',
        base64: (await testPdf()).toString('base64'),
        dealId: head.dealId,
        contractVersionId: head.currentVersionId,
      })
      .expect(201),
  ).id;
}
