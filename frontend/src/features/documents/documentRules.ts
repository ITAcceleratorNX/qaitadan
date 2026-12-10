import type { TemplateResponse } from '../../shared/api/schema';

/** Выбранная историческая версия сохраняется; новую выбирают только из действующих на дату. */
export function availableTemplates(
  templates: TemplateResponse[],
  selectedId: string | null | undefined,
  on: string,
) {
  return templates.filter(
    (t) =>
      t.id === selectedId ||
      (t.isActive && t.validFrom <= on && (!t.validTo || t.validTo >= on)),
  );
}

export function uploadProblem(file?: File, signed = false) {
  if (!file) return 'Выберите файл для загрузки.';
  if (!file.size) return 'Выбран пустой файл.';
  if (file.size > 5 * 1024 * 1024) return 'Выберите файл размером до 5 МБ.';
  if (signed && !/\.pdf$/i.test(file.name))
    return 'Для подписанного комплекта нужен PDF.';
  if (!/\.(pdf|docx)$/i.test(file.name)) return 'Выберите PDF или DOCX.';
  return '';
}
