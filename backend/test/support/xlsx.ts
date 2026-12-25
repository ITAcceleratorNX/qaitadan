import { strFromU8, unzipSync } from 'fflate';
import type { ApiClient } from './http';

export type XlsxCell = string | number | null;

/** Скачивает книгу и возвращает строки листов: числа — числами, остальное — текстом. */
export async function downloadXlsx(api: ApiClient, path: string) {
  const response = await api
    .get(path)
    .buffer(true)
    .parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        done(null, Buffer.concat(chunks));
      });
    })
    .expect(200);
  const files = unzipSync(new Uint8Array(response.body as Buffer));
  const text = (name: string) => strFromU8(files[name] ?? new Uint8Array());
  const names = [...text('xl/workbook.xml').matchAll(/<sheet name="([^"]+)"/g)];
  return {
    fileName: /filename="([^"]+)"/.exec(
      String(response.headers['content-disposition']),
    )?.[1],
    sheets: new Map(
      names.map(([, name = ''], index) => [
        name,
        rowsOf(text(`xl/worksheets/sheet${String(index + 1)}.xml`)),
      ]),
    ),
  };
}

const rowsOf = (xml: string): XlsxCell[][] =>
  [...xml.matchAll(/<row [^>]*>(.*?)<\/row>/g)].map(([, row = '']) =>
    [...row.matchAll(/<c [^>]*?(?:\/>|>(.*?)<\/c>)/g)].map(([, cell]) => {
      if (!cell) return null;
      const value = /<v>(.*?)<\/v>/.exec(cell)?.[1];
      return value === undefined
        ? (/<t[^>]*>(.*?)<\/t>/.exec(cell)?.[1] ?? '')
        : Number(value);
    }),
  );

/** Таблица листа: строки под заголовком колонок, по их названиям. */
export function tableOf(rows: readonly XlsxCell[][], firstColumn: string) {
  const at = rows.findIndex(([first]) => first === firstColumn);
  const header = rows[at] ?? [];
  return rows
    .slice(at + 1)
    .map((row) =>
      Object.fromEntries(
        header.map((name, index) => [String(name), row[index] ?? null]),
      ),
    );
}
