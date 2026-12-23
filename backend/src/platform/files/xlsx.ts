import { strToU8, zipSync } from 'fflate';

/**
 * Минимальная книга XLSX (Office Open XML) без внешних библиотек: листы со строками,
 * суммы — числами, даты — датами (серийный номер Excel со стилем даты), текст — строками.
 * Формул и объединений нет: выгрузка — данные, а не отчёт для печати.
 */
export type CellType = 'text' | 'number' | 'money' | 'date' | 'percent';

export interface XlsxColumn {
  readonly header: string;
  readonly type: CellType;
  /** Ширина колонки в символах */
  readonly width?: number;
}

export type XlsxValue = string | number | null;

export interface XlsxSheet {
  readonly name: string;
  readonly columns: readonly XlsxColumn[];
  readonly rows: readonly (readonly XlsxValue[])[];
  /** Строки над таблицей: заголовок ведомости, период, статус */
  readonly title?: readonly string[];
}

// Стили: 0 — обычный, 1 — заголовок колонки, 2 — дата, 3 — деньги, 4 — число, 5 — заголовок книги, 6 — процент (0,1771 → 17,71 %)
const STYLE: Record<CellType, number> = {
  text: 0,
  date: 2,
  money: 3,
  number: 4,
  percent: 6,
};

const escape = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Управляющие символы недопустимы в XML 1.0
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

/** Буквы колонки: 0 → A, 25 → Z, 26 → AA. */
export function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

/** Дата YYYY-MM-DD → серийный номер Excel (система 1900, без ошибки 29.02.1900 после марта). */
export function excelSerial(date: string): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const utc = Date.UTC(y, m - 1, d);
  return utc / 86_400_000 + 25_569;
}

/** Число в записи строкой: суммы передаются без потери точности. */
const NUMBER = /^-?\d+(\.\d+)?$/;

function cell(ref: string, value: XlsxValue, type: CellType, style?: number) {
  const s = style ?? STYLE[type];
  if (value === null || value === '') return `<c r="${ref}" s="${s}"/>`;
  if (type === 'date' && typeof value === 'string')
    return `<c r="${ref}" s="${s}"><v>${excelSerial(value)}</v></c>`;
  if (
    (type === 'money' || type === 'number' || type === 'percent') &&
    (typeof value === 'number' ? Number.isFinite(value) : NUMBER.test(value))
  )
    return `<c r="${ref}" s="${s}"><v>${String(value)}</v></c>`;
  return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${escape(String(value))}</t></is></c>`;
}

function sheetXml(sheet: XlsxSheet): string {
  const lines: string[] = [];
  let row = 1;
  for (const title of sheet.title ?? []) {
    lines.push(`<row r="${row}">${cell(`A${row}`, title, 'text', 5)}</row>`);
    row += 1;
  }
  if (sheet.title?.length) row += 1;
  const headerRow = row;
  lines.push(
    `<row r="${row}">${sheet.columns
      .map((c, i) => cell(`${columnName(i)}${row}`, c.header, 'text', 1))
      .join('')}</row>`,
  );
  for (const values of sheet.rows) {
    row += 1;
    lines.push(
      `<row r="${row}">${sheet.columns
        .map((c, i) =>
          cell(`${columnName(i)}${row}`, values[i] ?? null, c.type),
        )
        .join('')}</row>`,
    );
  }
  const cols = sheet.columns
    .map(
      (c, i) =>
        `<col min="${i + 1}" max="${i + 1}" width="${c.width ?? 16}" customWidth="1"/>`,
    )
    .join('');
  const last = columnName(Math.max(sheet.columns.length - 1, 0));
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${cols}</cols>` +
    `<sheetData>${lines.join('')}</sheetData>` +
    (sheet.rows.length
      ? `<autoFilter ref="A${headerRow}:${last}${headerRow + sheet.rows.length}"/>`
      : '') +
    '</worksheet>'
  );
}

const STYLES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="2"><numFmt numFmtId="164" formatCode="dd.mm.yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00"/></numFmts>' +
  '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="13"/><name val="Calibri"/></font></fonts>' +
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFF3F8"/></patternFill></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="7">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '</cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>';

/** Имя листа: до 31 символа, без символов, запрещённых Excel. */
const sheetName = (name: string) =>
  name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31);

export function buildXlsx(sheets: readonly XlsxSheet[]): Uint8Array {
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets
          .map(
            (_s, i) =>
              `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join('') +
        '</Types>',
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    ),
    'xl/workbook.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        `<sheets>${sheets
          .map(
            (s, i) =>
              `<sheet name="${escape(sheetName(s.name))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
          )
          .join('')}</sheets>` +
        `<definedNames>${sheets
          .flatMap((s, i) =>
            s.rows.length
              ? [
                  `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${escape(sheetName(s.name))}'!$A$${(s.title?.length ? s.title.length + 1 : 0) + 1}:$${columnName(s.columns.length - 1)}$${(s.title?.length ? s.title.length + 1 : 0) + 1 + s.rows.length}</definedName>`,
                ]
              : [],
          )
          .join('')}</definedNames>` +
        '</workbook>',
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets
          .map(
            (_s, i) =>
              `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
          )
          .join('') +
        `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        '</Relationships>',
    ),
    'xl/styles.xml': strToU8(STYLES),
  };
  sheets.forEach((sheet, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(sheet));
  });
  return zipSync(files, { level: 6, mtime: new Date('2026-01-01T00:00:00Z') });
}
