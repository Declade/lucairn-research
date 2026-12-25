/**
 * sha256.ts — streaming SHA-256 over a file.
 *
 * The CFPB Consumer Complaint Database CSV is multiple GB, beyond V8's max
 * Buffer length, so hashing it with readFileSync fails with
 * ERR_FS_FILE_TOO_LARGE. Read the file in bounded chunks instead.
 */

import { createHash } from 'node:crypto';
import { closeSync, openSync, readSync } from 'node:fs';

const CHUNK_SIZE = 4 * 1024 * 1024;

export function sha256File(filePath: string): string {
  const hash = createHash('sha256');
  const fd = openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(CHUNK_SIZE);
    let bytesRead = 0;
    while ((bytesRead = readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, bytesRead));
    }
  } finally {
    closeSync(fd);
  }
  return hash.digest('hex');
}
