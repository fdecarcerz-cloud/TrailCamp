// Planilla de Excel (.xlsx) armada a mano, sin librerías. Un .xlsx es un zip con unos pocos
// XML: el libro, una hoja y los estilos. Alcanza para una hoja con formato, sin imágenes.

// Una celda: texto, número (o fecha ya convertida con excelDate) o fórmula con su resultado.
// Un texto vacío con estilo sirve para pintar celdas sin nada.
export type XCell = null | { v: string | number; s?: number; f?: string };

export interface XSheet {
  name: string;
  rows: XCell[][];
  widths: number[]; // ancho de cada columna, en caracteres
  heights?: Record<number, number>; // alto de algunas filas (índice desde 0), en puntos
  merges?: string[]; // rangos unidos, como "F5:H5"
}

// Índices de los estilos definidos en STYLES_XML (cellXfs), en el mismo orden
export const S = {
  title: 1,
  subtitle: 2,
  section: 3,
  head: 4, // encabezado de tabla
  headNum: 5, // encabezado de una columna de montos (a la derecha)
  headCenter: 6,
  text: 7,
  wrap: 8, // texto largo que baja de línea
  date: 9,
  money: 10,
  balance: 11, // verde si es positivo, rojo si es negativo
  totalLabel: 12,
  totalMoney: 13,
  owes: 14, // rojo
  owed: 15, // verde
  even: 16, // gris
  headIndent: 17, // encabezado de la columna de estado (con sangría, como sus celdas)
} as const;

const GREEN = "FF047857";
const DARK_GREEN = "FF065F46";
const GRAY = "FF6B7280";
const LINE = "FFE5E7EB";

const font = (extra = "") => `<font>${extra}<sz val="11"/><name val="Calibri"/><family val="2"/></font>`;
const fontSized = (extra: string, size: number) =>
  `<font>${extra}<sz val="${size}"/><name val="Calibri"/><family val="2"/></font>`;
const xf = (attrs: string, inner = "") => `<xf xfId="0" ${attrs}${inner ? `>${inner}</xf>` : "/>"}`;
const top = '<alignment vertical="top"/>';
const indented = '<alignment horizontal="left" vertical="top" indent="1"/>';

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3">
<numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0"/>
<numFmt numFmtId="165" formatCode="[Color10]&quot;$&quot;#,##0;[Red]\\-&quot;$&quot;#,##0;&quot;$&quot;0"/>
<numFmt numFmtId="166" formatCode="dd\\-mm\\-yyyy"/>
</numFmts>
<fonts count="9">
${font()}
${font("<b/>")}
${fontSized(`<b/><color rgb="${DARK_GREEN}"/>`, 16)}
${fontSized(`<i/><color rgb="${GRAY}"/>`, 10)}
${font('<b/><color rgb="FFFFFFFF"/>')}
${fontSized(`<b/><color rgb="${GREEN}"/>`, 12)}
${font('<b/><color rgb="FFB91C1C"/>')}
${font(`<b/><color rgb="${GREEN}"/>`)}
${font(`<color rgb="${GRAY}"/>`)}
</fonts>
<fills count="4">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="${GREEN}"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFECFDF5"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="3">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left/><right/><top/><bottom style="thin"><color rgb="${LINE}"/></bottom><diagonal/></border>
<border><left/><right/><top style="medium"><color rgb="${GREEN}"/></top><bottom/><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="18">
${xf('numFmtId="0" fontId="0" fillId="0" borderId="0"')}
${xf('numFmtId="0" fontId="2" fillId="0" borderId="0" applyFont="1"')}
${xf('numFmtId="0" fontId="3" fillId="0" borderId="0" applyFont="1"')}
${xf('numFmtId="0" fontId="5" fillId="0" borderId="0" applyFont="1"')}
${xf('numFmtId="0" fontId="4" fillId="2" borderId="0" applyFont="1" applyFill="1" applyAlignment="1"', '<alignment vertical="center"/>')}
${xf('numFmtId="0" fontId="4" fillId="2" borderId="0" applyFont="1" applyFill="1" applyAlignment="1"', '<alignment horizontal="right" vertical="center"/>')}
${xf('numFmtId="0" fontId="4" fillId="2" borderId="0" applyFont="1" applyFill="1" applyAlignment="1"', '<alignment horizontal="center" vertical="center"/>')}
${xf('numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1" applyAlignment="1"', top)}
${xf('numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1" applyAlignment="1"', '<alignment vertical="top" wrapText="1"/>')}
${xf('numFmtId="166" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"', '<alignment horizontal="left" vertical="top"/>')}
${xf('numFmtId="164" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"', top)}
${xf('numFmtId="165" fontId="1" fillId="0" borderId="1" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"', top)}
${xf('numFmtId="0" fontId="1" fillId="3" borderId="2" applyFont="1" applyFill="1" applyBorder="1"')}
${xf('numFmtId="164" fontId="1" fillId="3" borderId="2" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"')}
${xf('numFmtId="0" fontId="6" fillId="0" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1"', indented)}
${xf('numFmtId="0" fontId="7" fillId="0" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1"', indented)}
${xf('numFmtId="0" fontId="8" fillId="0" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1"', indented)}
${xf('numFmtId="0" fontId="4" fillId="2" borderId="0" applyFont="1" applyFill="1" applyAlignment="1"', '<alignment horizontal="left" vertical="center" indent="1"/>')}
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

// Columna 0 → "A", 25 → "Z", 26 → "AA"
export const colName = (i: number): string =>
  (i >= 26 ? colName(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

// "AAAA-MM-DD" → el número de día con que Excel guarda las fechas
export function excelDate(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  return (Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

const esc = (s: string) =>
  s
    // Saca los caracteres que un XML no admite
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function cellXml(c: XCell, ref: string): string {
  if (!c) return "";
  const s = c.s ? ` s="${c.s}"` : "";
  if (typeof c.v === "number") {
    const v = Number.isFinite(c.v) ? c.v : 0;
    return `<c r="${ref}"${s}>${c.f ? `<f>${esc(c.f)}</f>` : ""}<v>${v}</v></c>`;
  }
  if (c.v === "") return `<c r="${ref}"${s}/>`;
  // Texto: queda como texto aunque parta con "=", así nunca se ejecuta como fórmula
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`;
}

function sheetXml(sh: XSheet): string {
  const cols = sh.widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("");
  const rows = sh.rows
    .map((row, r) => {
      const cells = row.map((c, i) => cellXml(c, colName(i) + (r + 1))).join("");
      const ht = sh.heights?.[r] ? ` ht="${sh.heights[r]}" customHeight="1"` : "";
      return cells || ht ? `<row r="${r + 1}"${ht}>${cells}</row>` : "";
    })
    .join("");
  const merges = sh.merges?.length
    ? `<mergeCells count="${sh.merges.length}">${sh.merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${cols}</cols>
<sheetData>${rows}</sheetData>
${merges}
<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>
<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
}

export function buildXlsx(sheet: XSheet): Uint8Array<ArrayBuffer> {
  const sheetName = esc(sheet.name.replace(/[[\]:*?/\\]/g, " ").slice(0, 31) || "Hoja1");
  const files: [string, string][] = [
    [
      "[Content_Types].xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
    ],
    [
      "_rels/.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    ],
    [
      "xl/workbook.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets>
<calcPr calcId="191029" fullCalcOnLoad="1"/>
</workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    ],
    ["xl/styles.xml", STYLES_XML],
    ["xl/worksheets/sheet1.xml", sheetXml(sheet)],
  ];
  const encoder = new TextEncoder();
  return zip(files.map(([name, text]) => ({ name: encoder.encode(name), data: encoder.encode(text) })));
}

// ---------- Zip sin comprimir (los archivos son chicos) ----------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(files: { name: Uint8Array; data: Uint8Array }[]): Uint8Array<ArrayBuffer> {
  const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1; // la fecha de los archivos da igual
  const size = files.reduce((n, f) => n + 30 + f.name.length + f.data.length + 46 + f.name.length, 22);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  let pos = 0;
  const u16 = (v: number) => (view.setUint16(pos, v, true), (pos += 2));
  const u32 = (v: number) => (view.setUint32(pos, v, true), (pos += 4));
  const bytes = (b: Uint8Array) => (out.set(b, pos), (pos += b.length));

  const entries = files.map((f) => {
    const entry = { ...f, crc: crc32(f.data), offset: pos };
    u32(0x04034b50);
    u16(20);
    u16(0x0800); // nombres en UTF-8
    u16(0); // sin comprimir
    u16(0);
    u16(DOS_DATE);
    u32(entry.crc);
    u32(f.data.length);
    u32(f.data.length);
    u16(f.name.length);
    u16(0);
    bytes(f.name);
    bytes(f.data);
    return entry;
  });

  const directory = pos;
  for (const e of entries) {
    u32(0x02014b50);
    u16(20);
    u16(20);
    u16(0x0800);
    u16(0);
    u16(0);
    u16(DOS_DATE);
    u32(e.crc);
    u32(e.data.length);
    u32(e.data.length);
    u16(e.name.length);
    u16(0);
    u16(0);
    u16(0);
    u16(0);
    u32(0);
    u32(e.offset);
    bytes(e.name);
  }
  const directorySize = pos - directory;
  u32(0x06054b50);
  u16(0);
  u16(0);
  u16(entries.length);
  u16(entries.length);
  u32(directorySize);
  u32(directory);
  u16(0);
  return out;
}
