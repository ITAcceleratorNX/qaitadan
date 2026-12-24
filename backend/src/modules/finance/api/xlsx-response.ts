import { StreamableFile } from '@nestjs/common';

export const XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const XLSX_FILE = {
  description: 'Файл XLSX',
  content: { [XLSX]: { schema: { type: 'string', format: 'binary' } } },
} as const;
export const sendXlsx = (file: { content: Uint8Array; fileName: string }) =>
  new StreamableFile(Buffer.from(file.content), {
    type: XLSX,
    disposition: `attachment; filename="${file.fileName}"`,
  });
