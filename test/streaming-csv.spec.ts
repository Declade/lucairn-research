import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { countRows, readHeaders } from '../src/streaming-csv.js';

describe('countRows', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'streaming-csv-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function count(csv: string): number {
    const file = join(dir, 'in.csv');
    writeFileSync(file, csv);
    return countRows(file);
  }

  it('counts a row with line breaks in a quoted field once', () => {
    expect(count('id,narrative\n1,"first line\nsecond line\n\nlast line"\n2,short\n')).toBe(2);
  });

  it('counts the last row when the file has no trailing newline', () => {
    expect(count('id,narrative\n1,a\n2,b')).toBe(2);
  });

  it('returns 0 for a file with only a header', () => {
    expect(count('id,narrative\n')).toBe(0);
  });
});

describe('readHeaders', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'read-headers-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function headers(csv: string): string[] {
    const file = join(dir, 'in.csv');
    writeFileSync(file, csv);
    return readHeaders(file);
  }

  it('returns only the header record', () => {
    expect(headers('Date received,"Sub-product, detail",Complaint ID\n2026-05-01,x,1\n')).toEqual([
      'Date received',
      'Sub-product, detail',
      'Complaint ID',
    ]);
  });

  it('handles a byte order mark and CRLF line endings', () => {
    expect(headers('\uFEFFa,b\r\n1,2\r\n')).toEqual(['a', 'b']);
  });

  it('returns no headers for an empty file', () => {
    expect(headers('')).toEqual([]);
  });
});
