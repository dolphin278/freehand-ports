import { expect, test } from "bun:test";
import { parseCsv } from "./csv.ts";

test("parses plain rows", () => {
  expect(parseCsv("a,b,c\n1,2,3")).toEqual([
    ["a", "b", "c"],
    ["1", "2", "3"],
  ]);
});

test("custom delimiter", () => {
  expect(parseCsv("a;b\n1;2", { delimiter: ";" })).toEqual([
    ["a", "b"],
    ["1", "2"],
  ]);
});

test("header mode maps rows to objects", () => {
  expect(parseCsv("name,age\nann,30\nbob,41", { header: true })).toEqual([
    { name: "ann", age: "30" },
    { name: "bob", age: "41" },
  ]);
});

test("header mode rejects a short row", () => {
  expect(() => parseCsv("a,b\n1", { header: true })).toThrow(/2/);
});
