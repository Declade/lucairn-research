import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { sha256OfFile } from '../src/file-hash.js';

const MIB = 1024 * 1024;

describe('sha256OfFile', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'file-hash-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('matches the published SHA-256 test vector for "abc"', async () => {
    const file = join(dir, 'abc.txt');
    writeFileSync(file, 'abc');
    expect(await sha256OfFile(file)).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('hashes an empty file', async () => {
    const file = join(dir, 'empty.csv');
    writeFileSync(file, '');
    expect(await sha256OfFile(file)).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });

  it('keeps byte order across read chunks', async () => {
    const file = join(dir, 'chunks.csv');
    const data = Buffer.alloc(3 * MIB + 17);
    for (let i = 0; i < data.length; i++) data[i] = i % 251;
    writeFileSync(file, data);
    expect(await sha256OfFile(file)).toBe(createHash('sha256').update(data).digest('hex'));
  });

  it('rejects when the file does not exist', async () => {
    await expect(sha256OfFile(join(dir, 'missing.csv'))).rejects.toThrow(/ENOENT/);
  });

  // Regression test for issue #5: above 2 GiB, a readFileSync-based hash throws
  // ERR_FS_FILE_TOO_LARGE. The file is sparse, so it needs almost no disk space.
  it('hashes a file larger than 2 GiB', async () => {
    const file = join(dir, 'large.csv');
    const sizeMib = 2049;
    writeFileSync(file, '');
    truncateSync(file, sizeMib * MIB);

    const zeros = Buffer.alloc(MIB);
    const expected = createHash('sha256');
    for (let i = 0; i < sizeMib; i++) expected.update(zeros);
    expect(await sha256OfFile(file)).toBe(expected.digest('hex'));
  }, 120_000);
});
