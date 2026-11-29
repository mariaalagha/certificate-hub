import ExcelJS from 'exceljs';

export interface ParsedParticipantRow {
  rowNumber: number;
  full_name_ar: string;
  full_name_en: string;
  email: string;
  phone: string;
  national_id: string;
  affiliation: string;
  notes: string;
  error?: string;
}

const HEADER_MAP: Record<string, keyof Omit<ParsedParticipantRow, 'rowNumber' | 'error'>> = {
  // Arabic headers
  'الاسم': 'full_name_ar',
  'الاسم الكامل': 'full_name_ar',
  'الاسم بالعربية': 'full_name_ar',
  'الاسم الكامل بالعربية': 'full_name_ar',
  'الاسم الكامل بالعربي': 'full_name_ar',
  'اسم المشارك': 'full_name_ar',
  'اسم المشاركة': 'full_name_ar',
  'الاسم الثلاثي': 'full_name_ar',
  'الاسم الرباعي': 'full_name_ar',
  'الاسم بالإنجليزية': 'full_name_en',
  'الاسم بالانجليزية': 'full_name_en',
  'الاسم الانجليزي': 'full_name_en',
  'الاسم الكامل بالإنجليزية': 'full_name_en',
  'الاسم الكامل بالانجليزية': 'full_name_en',
  'البريد': 'email',
  'البريد الإلكتروني': 'email',
  'البريد الالكتروني': 'email',
  'الإيميل': 'email',
  'الايميل': 'email',
  'الجوال': 'phone',
  'رقم الجوال': 'phone',
  'الهاتف': 'phone',
  'رقم الهاتف': 'phone',
  'الهوية': 'national_id',
  'رقم الهوية': 'national_id',
  'المعرف': 'national_id',
  'الجهة': 'affiliation',
  'جهة العمل': 'affiliation',
  'المؤسسة': 'affiliation',
  'الجامعة': 'affiliation',
  'ملاحظات': 'notes',
  'الملاحظات': 'notes',
  // English headers
  'name': 'full_name_ar',
  'full name': 'full_name_ar',
  'full_name': 'full_name_ar',
  'full name (ar)': 'full_name_ar',
  'full name (arabic)': 'full_name_ar',
  'full_name_ar': 'full_name_ar',
  'arabic name': 'full_name_ar',
  'participant': 'full_name_ar',
  'participant name': 'full_name_ar',
  'full name (en)': 'full_name_en',
  'full name (english)': 'full_name_en',
  'full_name_en': 'full_name_en',
  'english name': 'full_name_en',
  'name_en': 'full_name_en',
  'email': 'email',
  'email address': 'email',
  'e-mail': 'email',
  'phone': 'phone',
  'mobile': 'phone',
  'phone number': 'phone',
  'national id': 'national_id',
  'national_id': 'national_id',
  'id': 'national_id',
  'id number': 'national_id',
  'affiliation': 'affiliation',
  'organization': 'affiliation',
  'company': 'affiliation',
  'university': 'affiliation',
  'notes': 'notes',
  'note': 'notes',
};

function normalizeHeader(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function parseCsvText(csvText: string): string[][] {
  const text = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  // Detect delimiter (comma or semicolon) from first line
  const firstLine = text.split(/\r?\n/)[0] || '';
  const delimiter =
    (firstLine.match(/;/g)?.length || 0) > (firstLine.match(/,/g)?.length || 0)
      ? ';'
      : ',';

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

function cellValueToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if ('text' in obj && typeof obj.text === 'string') return obj.text.trim();
    if ('result' in obj && obj.result != null) return String(obj.result).trim();
    if ('richText' in obj && Array.isArray(obj.richText)) {
      return obj.richText.map((r: { text?: string }) => r.text || '').join('').trim();
    }
  }
  return String(val).trim();
}

export async function parseParticipantsFile(
  buffer: Buffer,
  originalFilename: string
): Promise<ParsedParticipantRow[]> {
  const ext = originalFilename.toLowerCase().split('.').pop() || '';
  let matrix: string[][] = [];

  if (ext === 'csv' || ext === 'txt') {
    matrix = parseCsvText(buffer.toString('utf8'));
  } else {
    const workbook = new ExcelJS.Workbook();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await workbook.xlsx.load(buffer as any);
    const sheet = workbook.worksheets[0];
    if (!sheet) return [];

    sheet.eachRow({ includeEmpty: false }, (row) => {
      const values: string[] = [];
      const colCount = Math.max(row.cellCount, sheet.columnCount);
      for (let c = 1; c <= colCount; c++) {
        values.push(cellValueToString(row.getCell(c).value));
      }
      if (values.some((v) => v !== '')) {
        matrix.push(values);
      }
    });
  }

  if (matrix.length === 0) return [];

  // Map header columns
  const headerRow = matrix[0];
  const colToField = new Map<number, keyof Omit<ParsedParticipantRow, 'rowNumber' | 'error'>>();
  let matchedHeaders = 0;

  headerRow.forEach((h, idx) => {
    const norm = normalizeHeader(h);
    const mapped = HEADER_MAP[norm];
    if (mapped) {
      colToField.set(idx, mapped);
      matchedHeaders++;
    }
  });

  // Fallback positional mapping if user uploaded headerless or unrecognized headers
  let startIndex = 1;
  if (matchedHeaders === 0) {
    colToField.set(0, 'full_name_ar');
    colToField.set(1, 'full_name_en');
    colToField.set(2, 'email');
    colToField.set(3, 'phone');
    colToField.set(4, 'affiliation');
    colToField.set(5, 'national_id');
    startIndex = 0;
  }

  const parsed: ParsedParticipantRow[] = [];

  for (let i = startIndex; i < matrix.length; i++) {
    const cells = matrix[i];
    const record: ParsedParticipantRow = {
      rowNumber: i + 1,
      full_name_ar: '',
      full_name_en: '',
      email: '',
      phone: '',
      national_id: '',
      affiliation: '',
      notes: '',
    };

    colToField.forEach((field, colIdx) => {
      const val = (cells[colIdx] || '').trim();
      if (val && !record[field]) {
        record[field] = val;
      }
    });

    if (!record.full_name_ar && record.full_name_en) {
      record.full_name_ar = record.full_name_en;
    }

    if (!record.full_name_ar) {
      record.error = 'الاسم مطلوب / Name is required';
    } else if (record.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email)) {
      record.error = 'صيغة البريد الإلكتروني غير صحيحة / Invalid email format';
    }

    parsed.push(record);
  }

  return parsed;
}

export async function generateImportTemplateXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('المشاركون - Participants', {
    views: [{ rightToLeft: true }],
  });

  ws.columns = [
    { header: 'الاسم بالعربية', key: 'full_name_ar', width: 28 },
    { header: 'الاسم بالإنجليزية', key: 'full_name_en', width: 26 },
    { header: 'البريد الإلكتروني', key: 'email', width: 28 },
    { header: 'رقم الجوال', key: 'phone', width: 18 },
    { header: 'الجهة', key: 'affiliation', width: 24 },
    { header: 'رقم الهوية', key: 'national_id', width: 18 },
    { header: 'ملاحظات', key: 'notes', width: 24 },
  ];

  const headerRow = ws.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 12 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF722731' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
  headerRow.height = 28;

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export async function exportTableToXlsx(
  sheetName: string,
  columns: Array<{ header: string; key: string; width?: number }>,
  rows: Array<Record<string, unknown>>
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Certificate Hub';
  wb.created = new Date();

  const ws = wb.addWorksheet(sheetName.slice(0, 31), {
    views: [{ rightToLeft: true }],
  });

  ws.columns = columns.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width || 22,
  }));

  const headerRow = ws.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF722731' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
  headerRow.height = 26;

  rows.forEach((r, idx) => {
    const row = ws.addRow(r);
    if (idx % 2 === 1) {
      row.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFFDF5F5' },
      };
    }
    row.alignment = { vertical: 'middle' };
  });

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export function exportTableToCsv(
  columns: Array<{ header: string; key: string }>,
  rows: Array<Record<string, unknown>>
): Buffer {
  const escapeCsv = (val: unknown): string => {
    let str = val === null || val === undefined ? '' : String(val);
    // Neutralize CSV formula injection (Excel DDE/formula execution)
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines: string[] = [];
  lines.push(columns.map((c) => escapeCsv(c.header)).join(','));
  for (const row of rows) {
    lines.push(columns.map((c) => escapeCsv(row[c.key])).join(','));
  }

  // UTF-8 BOM ensures Microsoft Excel displays Arabic properly
  return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf8');
}
