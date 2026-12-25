import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    readFileSync: ((...args: Parameters<typeof actual.readFileSync>) => {
      if (String(args[0]).endsWith('large.csv')) {
        const err = new Error('File size is greater than possible Buffer: 0x7fffffff bytes') as NodeJS.ErrnoException;
        err.code = 'ERR_FS_FILE_TOO_LARGE';
        throw err;
      }
      return actual.readFileSync(...args);
    }) as typeof actual.readFileSync,
  };
});

import { sha256File } from '../src/sha256.js';

describe('sha256File', () => {
  let dir: string | undefined;

  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it('hashes an empty file', () => {
    dir = mkdtempSync(join(tmpdir(), 'sha256-'));
    const file = join(dir, 'empty.csv');
    writeFileSync(file, '');
    expect(sha256File(file)).toBe(createHash('sha256').digest('hex'));
  });

  it('hashes a file larger than one read chunk', () => {
    dir = mkdtempSync(join(tmpdir(), 'sha256-'));
    const file = join(dir, 'large.csv');
    const data = Buffer.alloc(9 * 1024 * 1024 + 17, 'a');
    writeFileSync(file, data);
    expect(sha256File(file)).toBe(createHash('sha256').update(data).digest('hex'));
  });
});
