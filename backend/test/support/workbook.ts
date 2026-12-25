import { strFromU8, unzipSync } from 'fflate';
import type { ApiClient } from './http';

/** Скачать книгу и раскрыть её листы по именам. */
export async function downloadWorkbook(api: ApiClient, path: string) {
  const response = await api
    .get(path)
    .buffer(true)
    .parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        done(null, Buffer.concat(chunks));
      });
    })
    .expect(200);
  const content = response.body as Buffer;
  const files = unzipSync(new Uint8Array(content));
  const read = (name: string) => strFromU8(files[name] ?? new Uint8Array());
  const names = [...read('xl/workbook.xml').matchAll(/<sheet name="([^"]+)"/g)]
    .map((m) => m[1] ?? '')
    .filter(Boolean);
  return {
    content,
    names,
    sheet: (name: string) =>
      read(`xl/worksheets/sheet${String(names.indexOf(name) + 1)}.xml`),
  };
}
