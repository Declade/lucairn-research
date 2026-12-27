/**
 * file-hash.ts — SHA-256 of a file of any size.
 *
 * `readFileSync` refuses files above Node's single-read limit
 * (ERR_FS_FILE_TOO_LARGE), and the CFPB complaints CSV is several times
 * larger than that. Streaming keeps memory flat regardless of file size.
 */

import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';

export async function sha256OfFile(filePath: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(filePath), hash);
  return hash.digest('hex');
}
