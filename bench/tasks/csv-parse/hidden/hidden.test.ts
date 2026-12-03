import { expect, test } from "bun:test";
import { parseCsv } from "./csv.ts";

const P = (t: string, o?: { delimiter?: string; header?: boolean }) => parseCsv(t, o);

test("empty input", () => expect(P("")).toEqual([]));
test("single blank line", () => expect(P("\n")).toEqual([[""]]));
test("simple LF", () => expect(P("a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]]));
test("trailing LF adds no row", () => expect(P("a,b\n1,2\n")).toEqual([["a", "b"], ["1", "2"]]));
test("trailing CRLF adds no row", () => expect(P("a,b\r\n1,2\r\n")).toEqual([["a", "b"], ["1", "2"]]));
test("second trailing newline adds a row", () => expect(P("a\n\n")).toEqual([["a"], [""]]));
test("CRLF leaves no \\r", () => expect(P("a,b\r\n1,2")).toEqual([["a", "b"], ["1", "2"]]));
test("blank line in the middle", () => expect(P("a\n\nb")).toEqual([["a"], [""], ["b"]]));
test("empty fields", () => expect(P(",,\n,x,")).toEqual([["", "", ""], ["", "x", ""]]));
test("lone delimiter", () => expect(P(",")).toEqual([["", ""]]));
test("quoted empty field", () => expect(P('a,"",b')).toEqual([["a", "", "b"]]));
test("field with only quotes", () => expect(P('""""')).toEqual([['"']]));
test("doubled quotes inside", () => expect(P('"say ""hi"" now",x')).toEqual([['say "hi" now', "x"]]));
test("delimiter inside quotes", () => expect(P('"a,b",c')).toEqual([["a,b", "c"]]));
test("LF inside quotes", () => expect(P('"a\nb",c\nd,e')).toEqual([["a\nb", "c"], ["d", "e"]]));
test("CRLF inside quotes preserved", () => expect(P('"a\r\nb",c\r\n')).toEqual([["a\r\nb", "c"]]));
test("bare CR is data", () => expect(P("a\rb,c")).toEqual([["a\rb", "c"]]));
test("quoted field at end without newline", () => expect(P('x,"y"')).toEqual([["x", "y"]]));
test("quoted field followed by CRLF", () => expect(P('"y"\r\n"z"\r\n')).toEqual([["y"], ["z"]]));
test("BOM stripped", () => expect(P("﻿a,b")).toEqual([["a", "b"]]));
test("BOM then quoted field", () => expect(P('﻿"a,b",c')).toEqual([["a,b", "c"]]));
test("only a BOM", () => expect(P("﻿")).toEqual([]));
test("whitespace preserved", () => expect(P(" a , b \n\t,  ")).toEqual([[" a ", " b "], ["\t", "  "]]));
test("quote after space is literal", () => expect(P(' "a",b')).toEqual([[' "a"', "b"]]));
test("quote mid-field is literal", () => expect(P('a"b,c')).toEqual([['a"b', "c"]]));
test("tab delimiter", () => expect(P("a\tb,c\n1\t\"2\t3\"", { delimiter: "\t" })).toEqual([["a", "b,c"], ["1", "2\t3"]]));
test("semicolon delimiter, comma is data", () => expect(P('a,b;"c;d"', { delimiter: ";" })).toEqual([["a,b", "c;d"]]));
test("ragged rows allowed without header", () => expect(P("a\nb,c,d")).toEqual([["a"], ["b", "c", "d"]]));
test("unicode", () => expect(P('héllo,"日本\n語",😀')).toEqual([["héllo", "日本\n語", "😀"]]));

test("unterminated quote throws", () => {
  expect(() => P('a,"b')).toThrow(/unterminated/);
  expect(() => P('"a""')).toThrow(/unterminated/);
  expect(() => P('x\n"')).toThrow(/unterminated/);
});
test("quoted field swallowing the rest is unterminated", () => {
  expect(() => P('"a\nb,c\n')).toThrow(/unterminated/);
});

test("header mode maps rows", () => {
  expect(P("n,v\r\na,1\r\nb,2\r\n", { header: true })).toEqual([{ n: "a", v: "1" }, { n: "b", v: "2" }]);
});
test("header mode quoted fields", () => {
  expect(P('k,"x,y"\n"1\n2",z', { header: true })).toEqual([{ k: "1\n2", "x,y": "z" }]);
});
test("header only / empty", () => {
  expect(P("a,b\n", { header: true })).toEqual([]);
  expect(P("a,b", { header: true })).toEqual([]);
  expect(P("", { header: true })).toEqual([]);
});
test("header duplicate names: last wins", () => {
  expect(P("a,b,a\n1,2,3", { header: true })).toEqual([{ a: "3", b: "2" }]);
});
test("header mismatch names the row number", () => {
  const text = "a,b\n1,2\n3,4\n5,6\n7,8\n9,10\n11,12\n13,14,15,16,17\n";
  expect(() => P(text, { header: true })).toThrow(/\b8\b/);
  expect(() => P("a,b\n1", { header: true })).toThrow(/\b2\b/);
  expect(() => P("a,b,c,d,e\n1,2,3,4,5\n1,2,3,4,5\n1,2,3,4,5\n1,2", { header: true })).toThrow(/\b5\b/);
});
test("header mismatch: quoted newline does not shift the row number", () => {
  expect(() => P('a,b\n"x\ny\nz",1\n5', { header: true })).toThrow(/\b3\b/);
});
test("header mismatch: blank line is a row with one field", () => {
  expect(() => P("a,b\n1,2\n\n3,4", { header: true })).toThrow(/\b3\b/);
});

// property: parse(serialize(t)) == t
function quoteField(f: string, d: string): string {
  const needs = f === "" ? false : /["\r\n]/.test(f) || f.includes(d);
  return needs ? `"${f.replaceAll('"', '""')}"` : f;
}
function serialize(table: string[][], d: string, eol: string): string {
  return table.map((r) => r.map((f) => quoteField(f, d)).join(d) + eol).join("");
}
let seed = 0x2545f491;
const rnd = () => {
  seed ^= seed << 13; seed >>>= 0;
  seed ^= seed >>> 17;
  seed ^= seed << 5; seed >>>= 0;
  return seed / 0x100000000;
};
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)] as T;
const ALPHA = ["a", "b", "Z", "0", " ", "\t", '"', '"', ",", ",", "\r", "\n", "\r\n", ";", "é", "日", "😀", " ", "'"] as const;
function randField(): string {
  const n = Math.floor(rnd() * 7);
  let s = "";
  for (let i = 0; i < n; i++) s += pick(ALPHA);
  return s;
}
function randTable(): string[][] {
  const rows = 1 + Math.floor(rnd() * 5);
  const out: string[][] = [];
  for (let r = 0; r < rows; r++) {
    const cols = 1 + Math.floor(rnd() * 5);
    out.push(Array.from({ length: cols }, randField));
  }
  // a lone empty-field row serialises to a blank line, which is the one-empty-field record: fine.
  return out;
}

test("property: parse(serialize(table)) equals table, 300 random tables", () => {
  for (let k = 0; k < 300; k++) {
    const table = randTable();
    const d = pick([",", ",", ";", "\t", "|"]);
    const eol = pick(["\n", "\r\n"]);
    const text = serialize(table, d, eol);
    const got = parseCsv(text, d === "," ? undefined : { delimiter: d });
    expect(got).toEqual(table);
  }
});
