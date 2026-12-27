#!/usr/bin/env -S node --import tsx
/**
 * download-cfpb.ts
 *
 * Acquires the CFPB Consumer Complaint Database via direct HTTPS download
 * from the CFPB's public file server, unzips, verifies row count and
 * SHA-256 integrity, and records acquisition metadata to
 * `datasets/finance/raw/ACQUISITION.json`.
 *
 * Source:  https://files.consumerfinance.gov/ccdb/complaints.csv.zip
 * License: US Federal government work — public domain under 17 USC § 105.
 *          (See CFPB data policy: https://www.consumerfinance.gov/data/.)
 *
 * Idempotency:
 *   - If `datasets/finance/raw/complaints.csv` already exists, the download
 *     step is skipped; verification still runs.
 *   - If the zip is partially downloaded, `curl -C -` resumes it.
 *
 * Prerequisites:
 *   - `curl` on PATH
 *   - `unzip` on PATH (macOS + Linux default)
 *   - ~10 GB free disk space (the unzipped CSV was 8.2 GB in May 2026 and
 *     6.1 GB in December 2026)
 *
 * The public file no longer contains the complaint narratives (removed by CFPB
 * in September 2026), so this script stops on a current download. See
 * `datasets/finance/RECIPE.md`.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sha256OfFile } from '../src/file-hash.js';
import { countRows, readHeaders } from '../src/streaming-csv.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const RAW_DIR = resolve(REPO_ROOT, 'datasets', 'finance', 'raw');
const ZIP_PATH = resolve(RAW_DIR, 'complaints.csv.zip');
const CSV_PATH = resolve(RAW_DIR, 'complaints.csv');
const ACQUISITION_PATH = resolve(RAW_DIR, 'ACQUISITION.json');
const EXPECTED_HASH_PATH = resolve(RAW_DIR, 'EXPECTED-HASH.txt');

const SOURCE_URL = 'https://files.consumerfinance.gov/ccdb/complaints.csv.zip';

// Paper 2 needs the free-text column. CFPB removed it from the public file in
// September 2026 (Release 24).
const NARRATIVE_COLUMN = 'Consumer complaint narrative';
const CFPB_RELEASE_NOTES_URL = 'https://cfpb.github.io/api/ccdb/release-notes.html';

// Guards against a truncated file. There is no upper limit, because the
// database grows daily (15.3 million rows in May 2026).
const MIN_ROW_COUNT = 3_000_000;

function run(cmd: string, args: string[]): void {
  const r = spawnSync(cmd, args, { stdio: 'inherit' });
  if (r.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} failed (exit ${r.status}).`);
  }
}

async function main(): Promise<void> {
  mkdirSync(RAW_DIR, { recursive: true });

  if (!existsSync(CSV_PATH)) {
    if (!existsSync(ZIP_PATH)) {
      process.stdout.write(`[download] url:        ${SOURCE_URL}\n`);
      process.stdout.write(`[download] target zip: ${ZIP_PATH}\n`);
      run('curl', ['-fsSL', '--retry', '5', '--retry-delay', '10', '-C', '-', '-o', ZIP_PATH, SOURCE_URL]);
    } else {
      process.stdout.write(`[download] zip already present at ${ZIP_PATH}; skipping download.\n`);
    }
    process.stdout.write(`[unzip] extracting ${ZIP_PATH} → ${RAW_DIR}\n`);
    run('unzip', ['-o', ZIP_PATH, '-d', RAW_DIR]);
    if (!existsSync(CSV_PATH)) {
      throw new Error(
        `unzip succeeded but ${CSV_PATH} is missing. Inspect the archive contents at ${RAW_DIR}.`,
      );
    }
  } else {
    process.stdout.write(`[download] CSV already present at ${CSV_PATH}; skipping download/unzip.\n`);
  }

  if (!readHeaders(CSV_PATH).includes(NARRATIVE_COLUMN)) {
    throw new Error(
      `${CSV_PATH} has no '${NARRATIVE_COLUMN}' column.\n` +
        `CFPB removed the complaint narratives from the public database in September 2026 ` +
        `(Release 24, ${CFPB_RELEASE_NOTES_URL}).\n` +
        `The Paper 2 dataset cannot be rebuilt from a file downloaded since then. ` +
        `If you have an older complaints.csv with that column, put it at the path above and re-run.`,
    );
  }

  // ORDER MATTERS: hash first, then row count (mirror healthcare script's
  // discipline at download-mtsamples.ts:112-155).
  const csvHash = await sha256OfFile(CSV_PATH);
  const csvBytes = statSync(CSV_PATH).size;

  process.stdout.write(`[verify] sha256:       ${csvHash}\n`);
  process.stdout.write(`[verify] size bytes:   ${csvBytes}\n`);

  const hashFileExists = existsSync(EXPECTED_HASH_PATH);
  if (hashFileExists) {
    const expected = readFileSync(EXPECTED_HASH_PATH, 'utf8').trim();
    if (expected !== csvHash) {
      throw new Error(
        `SHA-256 mismatch — refusing to process this CSV:\n` +
          `  expected ${expected}\n` +
          `  actual   ${csvHash}\n` +
          `Note: CFPB updates the database daily, so a fresh download will produce a new hash.\n` +
          `If you have intentionally re-acquired the dataset, delete ${EXPECTED_HASH_PATH} and re-run.`,
      );
    }
    process.stdout.write(`[verify] sha256 matches EXPECTED-HASH.txt\n`);
  }

  const rowCount = countRows(CSV_PATH);
  process.stdout.write(`[verify] row count:    ${rowCount}\n`);

  if (rowCount < MIN_ROW_COUNT) {
    throw new Error(
      `Row count ${rowCount} is below ${MIN_ROW_COUNT}. The file may be incomplete; ` +
        `check it before proceeding.`,
    );
  }

  if (!hashFileExists) {
    writeFileSync(EXPECTED_HASH_PATH, `${csvHash}\n`, 'utf8');
    process.stdout.write(`[verify] recorded sha256 to EXPECTED-HASH.txt (first acquisition)\n`);
  }

  const curlVersion = (() => {
    const r = spawnSync('curl', ['--version'], { encoding: 'utf8' });
    const line = (r.stdout ?? '').split('\n')[0] ?? '';
    return line.trim() || 'unknown';
  })();

  const acquisition = {
    dataset: 'CFPB Consumer Complaint Database',
    source_url: SOURCE_URL,
    csv_path: 'datasets/finance/raw/complaints.csv',
    csv_sha256: csvHash,
    csv_bytes: csvBytes,
    row_count: rowCount,
    acquired_at_utc: new Date().toISOString(),
    curl_version: curlVersion,
    license: 'US Federal government work — public domain under 17 USC § 105',
  };
  writeFileSync(ACQUISITION_PATH, `${JSON.stringify(acquisition, null, 2)}\n`, 'utf8');
  process.stdout.write(`[ok] wrote ${ACQUISITION_PATH}\n`);
}

await main();
