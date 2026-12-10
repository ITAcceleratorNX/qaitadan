import { uploadProblem } from './documentRules';

it('проверяет формат подписанного комплекта отдельно от черновика', () => {
  const draft = new File(['sample'], 'draft.docx');
  expect(uploadProblem(draft)).toBe('');
  expect(uploadProblem(draft, true)).toMatch(/PDF/);
  expect(uploadProblem(new File(['sample'], 'signed.PDF'), true)).toBe('');
});

it('отклоняет пустой, слишком большой и неподдерживаемый файл', () => {
  expect(uploadProblem(new File([], 'empty.pdf'))).toMatch(/пустой/);
  expect(
    uploadProblem(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.pdf')),
  ).toMatch(/5 МБ/);
  expect(uploadProblem(new File(['txt'], 'note.txt'))).toMatch(/PDF или DOCX/);
});
