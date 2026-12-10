import { unzipSync } from 'fflate';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { DomainError } from '../errors/domain-error';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const UNSAFE_PDF = new Set([
  'JS',
  'JavaScript',
  'Launch',
  'EmbeddedFiles',
  'EmbeddedFile',
  'OpenAction',
  'AA',
  'RichMedia',
  'XFA',
]);
function inspect(value: unknown, depth = 0): void {
  if (depth > 40) throw new DomainError('DOCUMENT_FILE_INVALID');
  if (value instanceof PDFName && UNSAFE_PDF.has(value.decodeText()))
    throw new DomainError('DOCUMENT_FILE_INVALID');
  if (value instanceof PDFArray)
    for (let i = 0; i < value.size(); i++) inspect(value.get(i), depth + 1);
  const dict = value instanceof PDFRawStream ? value.dict : value;
  if (dict instanceof PDFDict)
    for (const [key, child] of dict.entries()) {
      if (UNSAFE_PDF.has(key.decodeText()))
        throw new DomainError('DOCUMENT_FILE_INVALID');
      inspect(child, depth + 1);
    }
}
export async function validateFile(fileName: string, base64: string) {
  const bytes = Buffer.from(base64, 'base64');
  if (
    !bytes.length ||
    bytes.length > MAX_FILE_BYTES ||
    bytes.toString('base64') !== base64 ||
    /[\\/]/.test(fileName) ||
    Array.from(fileName).some((c) => c.charCodeAt(0) < 32)
  )
    throw new DomainError('DOCUMENT_FILE_INVALID');
  try {
    if (/\.pdf$/i.test(fileName)) {
      if (bytes.subarray(0, 5).toString() !== '%PDF-')
        throw new Error('header');
      const pdf = await PDFDocument.load(bytes);
      if (pdf.isEncrypted || pdf.getPageCount() < 1 || pdf.getPageCount() > 500)
        throw new Error('pages');
      for (const [, object] of pdf.context.enumerateIndirectObjects())
        inspect(object);
      return { bytes, mimeType: 'application/pdf' };
    }
    if (/\.docx$/i.test(fileName)) {
      let total = 0;
      let count = 0;
      const files = unzipSync(bytes, {
        filter: (entry) => {
          total += entry.originalSize;
          count++;
          if (
            count > 1000 ||
            total > 30 * 1024 * 1024 ||
            /(^\/|\.\.|vbaProject|embeddings\/|activeX\/|\.exe$|\.dll$|\.js$)/i.test(
              entry.name,
            )
          )
            throw new Error('archive');
          return true;
        },
      });
      if (!files['[Content_Types].xml'] || !files['word/document.xml'])
        throw new Error('word');
      const contentTypes = Buffer.from(files['[Content_Types].xml']).toString(
        'utf8',
      );
      const main = Buffer.from(files['word/document.xml']).toString('utf8');
      if (
        !contentTypes.includes(
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml',
        ) ||
        !main.includes(':document') ||
        /<!DOCTYPE|<!ENTITY/i.test(contentTypes + main)
      )
        throw new Error('word structure');
      for (const [name, data] of Object.entries(files))
        if (
          /\.rels$|\[Content_Types\]\.xml$/i.test(name) &&
          /macroEnabled|TargetMode\s*=\s*["']External/i.test(
            Buffer.from(data).toString('utf8'),
          )
        )
          throw new Error('active content');
      return {
        bytes,
        mimeType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      };
    }
  } catch {
    throw new DomainError('DOCUMENT_FILE_INVALID');
  }
  throw new DomainError('DOCUMENT_FILE_INVALID');
}

/** Картинки результата задачи: тип определяется по сигнатуре, а не по имени файла. */
const IMAGE_SIGNATURES: readonly {
  ext: RegExp;
  mimeType: string;
  matches: (bytes: Buffer) => boolean;
}[] = [
  {
    ext: /\.png$/i,
    mimeType: 'image/png',
    matches: (b) =>
      b
        .subarray(0, 8)
        .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    ext: /\.jpe?g$/i,
    mimeType: 'image/jpeg',
    matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    ext: /\.webp$/i,
    mimeType: 'image/webp',
    matches: (b) =>
      b.subarray(0, 4).toString('latin1') === 'RIFF' &&
      b.subarray(8, 12).toString('latin1') === 'WEBP',
  },
];

/**
 * Файл результата задачи (ADR-28 В4): PDF и DOCX с теми же проверками, что у документов,
 * или картинка PNG, JPEG, WebP. Не больше 5 МБ; видео сдаются ссылками.
 */
export async function validateResultFile(fileName: string, base64: string) {
  const image = IMAGE_SIGNATURES.find((s) => s.ext.test(fileName));
  if (!image) return validateFile(fileName, base64);
  const bytes = Buffer.from(base64, 'base64');
  if (
    !bytes.length ||
    bytes.length > MAX_FILE_BYTES ||
    bytes.toString('base64') !== base64 ||
    /[\\/]/.test(fileName) ||
    Array.from(fileName).some((c) => c.charCodeAt(0) < 32) ||
    !image.matches(bytes)
  )
    throw new DomainError('DOCUMENT_FILE_INVALID');
  return { bytes, mimeType: image.mimeType };
}
