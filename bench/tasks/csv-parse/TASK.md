Fix a bug in the CSV parser `src/csv.ts`.

Bug report from users of `parseCsv(text, opts?)`:

- Quoted fields that contain a delimiter, a newline (LF or CRLF) or a doubled quote come out broken.
- Files with CRLF line endings leave a `\r` at the end of the last field of every row.
- A trailing newline at the end of the file produces a phantom empty row.

Required behaviour: RFC 4180 (https://www.rfc-editor.org/rfc/rfc4180), plus the following precisely.

- Records end at LF or CRLF. A bare `\r` that is not followed by `\n` is ordinary data. A single line break at the very end of the input ends the last record and adds no row; any further line break adds a row.
- `""` (empty input) returns `[]`. A blank line elsewhere is a record with one empty field (`"a\n\nb"` gives `[["a"],[""],["b"]]`; `"\n"` gives `[[""]]`).
- A field that starts with `"` is quoted: it runs to the closing quote, `""` inside is one literal quote, and delimiters, LF and CRLF inside are kept verbatim (a CRLF inside quotes stays CRLF). The surrounding quotes are not part of the value (`""` is an empty field, `""""` is a single `"`).
- A quote that is not at the very start of a field is an ordinary character. Whitespace around fields is preserved and never trimmed (a field starting with a space is not quoted, even if a quote follows the space).
- A quoted field that is not closed before the end of the input throws an `Error` whose message contains `unterminated`.
- A leading UTF-8 byte order mark (U+FEFF) at the start of the input is dropped.
- `opts.delimiter` is a single character (default `,`), for example `"\t"` or `";"`. Rows may have different field counts in non-header mode.
- `opts.header: true`: the first record is the header and the result is an array of objects keyed by header name, one per remaining record (header only, or empty input, gives `[]`). If a record's field count differs from the header's, throw an `Error` whose message contains that record's row number, counting the header as row 1 (the first data record is row 2). If a header name is repeated, the last column with that name wins.

Interface (keep it): `parseCsv(text: string, opts?: { delimiter?: string; header?: boolean }): string[][] | Record<string, string>[]`, exported from `src/csv.ts`. No dependencies.

Add tests to `src/csv.test.ts` covering the change. Done when `bun test` passes. Do not commit.
