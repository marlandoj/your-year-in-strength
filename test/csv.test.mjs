import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, parseCsvObjects } from "../src/engine/csv.js";

test("parses quoted fields, escaped quotes, CRLF and embedded newlines", () => {
  const rows = parseCsv('a,b,c\r\n"x, y","he said ""hi""","line1\nline2"\r\n');
  assert.deepEqual(rows, [["a", "b", "c"], ["x, y", 'he said "hi"', "line1\nline2"]]);
});

test("keeps empty fields and handles a missing trailing newline", () => {
  assert.deepEqual(parseCsv("a,,c\n1,2,"), [["a", "", "c"], ["1", "2", ""]]);
});

test("strips a UTF-8 BOM and returns objects keyed by header", () => {
  const { header, rows } = parseCsvObjects("﻿date,steps\n2026-01-01,100\n\n2026-01-02,200\n");
  assert.deepEqual(header, ["date", "steps"]);
  assert.deepEqual(rows, [{ date: "2026-01-01", steps: "100" }, { date: "2026-01-02", steps: "200" }]);
});

test("empty input gives no rows", () => {
  assert.deepEqual(parseCsv(""), []);
  assert.deepEqual(parseCsvObjects(""), { header: [], rows: [] });
});
