export type CsvOptions = {
  /** Single-character field delimiter. Default ",". */
  delimiter?: string;
  /** When true, the first row is a header and the result is an array of objects. */
  header?: boolean;
};

export function parseCsv(text: string, opts?: { delimiter?: string; header?: false }): string[][];
export function parseCsv(text: string, opts: { delimiter?: string; header: true }): Record<string, string>[];
export function parseCsv(text: string, opts?: CsvOptions): string[][] | Record<string, string>[];
export function parseCsv(text: string, opts: CsvOptions = {}): string[][] | Record<string, string>[] {
  const delimiter = opts.delimiter ?? ",";
  const rows = text.split("\n").map((line) => line.split(delimiter));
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
