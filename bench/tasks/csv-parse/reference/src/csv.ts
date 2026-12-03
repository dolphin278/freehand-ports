export type CsvOptions = {
  /** Single-character field delimiter. Default ",". */
  delimiter?: string;
  /** When true, the first row is a header and the result is an array of objects. */
  header?: boolean;
};

const QUOTE = '"';

function parseRows(input: string, delimiter: string): string[][] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let atFieldStart = true;
  let inRecord = false; // some char consumed since the last record break
  let i = 0;
  while (i < text.length) {
    const ch = text[i] as string;
    inRecord = true;
    if (ch === QUOTE && atFieldStart) {
      i++;
      for (;;) {
        const q = text.indexOf(QUOTE, i);
        if (q < 0) throw new Error("unterminated quoted field");
        field += text.slice(i, q);
        if (text[q + 1] === QUOTE) {
          field += QUOTE;
          i = q + 2;
        } else {
          i = q + 1;
          break;
        }
      }
      atFieldStart = false;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
      atFieldStart = true;
      i++;
    } else if (ch === "\n" || (ch === "\r" && text[i + 1] === "\n")) {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      atFieldStart = true;
      inRecord = false;
      i += ch === "\r" ? 2 : 1;
    } else {
      field += ch;
      atFieldStart = false;
      i++;
    }
  }
  if (inRecord) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function parseCsv(text: string, opts?: { delimiter?: string; header?: false }): string[][];
export function parseCsv(text: string, opts: { delimiter?: string; header: true }): Record<string, string>[];
export function parseCsv(text: string, opts?: CsvOptions): string[][] | Record<string, string>[];
export function parseCsv(text: string, opts: CsvOptions = {}): string[][] | Record<string, string>[] {
  const delimiter = opts.delimiter ?? ",";
  const rows = parseRows(text, delimiter);
  if (!opts.header) return rows;
  const [head, ...body] = rows;
  if (head === undefined) return [];
  return body.map((row, i) => {
    if (row.length !== head.length) {
      throw new Error(`row ${i + 2}: expected ${head.length} fields, got ${row.length}`);
    }
    const obj: Record<string, string> = {};
    head.forEach((name, j) => {
      obj[name] = row[j] as string;
    });
    return obj;
  });
}
