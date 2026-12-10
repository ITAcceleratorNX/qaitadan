import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { zipSync, strToU8 } from 'fflate';
import { validateFile, validateResultFile } from './file-validation';
describe('Приватные документы: содержимое и размер', () => {
  async function pdf() {
    const document = await PDFDocument.create();
    document.addPage();
    return document;
  }
  it('принимает настоящий PDF и проверяет содержимое, а не расширение', async () => {
    const bytes = await (await pdf()).save();
    expect(
      (
        await validateFile(
          'document.pdf',
          Buffer.from(bytes).toString('base64'),
        )
      ).mimeType,
    ).toBe('application/pdf');
    await expect(
      validateFile('fake.pdf', Buffer.from('MZ executable').toString('base64')),
    ).rejects.toThrow('DOCUMENT_FILE_INVALID');
    await expect(
      validateFile('../file.pdf', Buffer.from(bytes).toString('base64')),
    ).rejects.toThrow();
    await expect(
      validateFile('run.exe', Buffer.from(bytes).toString('base64')),
    ).rejects.toThrow();
  });
  it('не допускает активные действия PDF, в том числе в массивах объектов', async () => {
    const document = await pdf();
    const action = document.context.obj({
      S: PDFName.of('JavaScript'),
      JS: PDFString.of('app.alert(1)'),
    });
    document.catalog.set(PDFName.of('Names'), document.context.obj([action]));
    await expect(
      validateFile(
        'active.pdf',
        Buffer.from(await document.save()).toString('base64'),
      ),
    ).rejects.toThrow('DOCUMENT_FILE_INVALID');
  });
  it('принимает DOCX с настоящей структурой и отклоняет архивы, макросы и внешние связи', async () => {
    const files = {
      '[Content_Types].xml': strToU8(
        '<Types><Override ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      ),
      'word/document.xml': strToU8(
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>',
      ),
    };
    const encoded = (data: Record<string, Uint8Array>) =>
      Buffer.from(zipSync(data)).toString('base64');
    expect(
      (await validateFile('template.docx', encoded(files))).mimeType,
    ).toContain('wordprocessingml');
    await expect(
      validateFile('fake.docx', encoded({ 'readme.txt': strToU8('not Word') })),
    ).rejects.toThrow();
    await expect(
      validateFile(
        'macro.docx',
        encoded({ ...files, 'word/vbaProject.bin': strToU8('macro') }),
      ),
    ).rejects.toThrow();
    await expect(
      validateFile(
        'remote.docx',
        encoded({
          ...files,
          'word/_rels/document.xml.rels': strToU8(
            '<Relationship TargetMode="External"/>',
          ),
        }),
      ),
    ).rejects.toThrow();
  });
  it('ограничивает размер файла', async () => {
    await expect(
      validateFile(
        'large.pdf',
        Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64'),
      ),
    ).rejects.toThrow('DOCUMENT_FILE_INVALID');
  });
});

describe('validateResultFile', () => {
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from('rest'),
  ]).toString('base64');
  it('принимает картинку по сигнатуре', async () => {
    await expect(validateResultFile('кадр.png', png)).resolves.toMatchObject({
      mimeType: 'image/png',
    });
  });
  it('отклоняет подмену расширения и путь в имени', async () => {
    await expect(validateResultFile('кадр.jpg', png)).rejects.toThrow(
      'DOCUMENT_FILE_INVALID',
    );
    await expect(validateResultFile('a/кадр.png', png)).rejects.toThrow(
      'DOCUMENT_FILE_INVALID',
    );
    await expect(
      validateResultFile('скрипт.exe', Buffer.from('MZ').toString('base64')),
    ).rejects.toThrow('DOCUMENT_FILE_INVALID');
  });
});
