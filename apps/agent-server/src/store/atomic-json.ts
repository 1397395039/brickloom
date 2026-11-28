import { randomBytes } from 'node:crypto';
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const fileMutexQueues = new Map<string, Promise<unknown>>();

/**
 * Serializes read-modify-write operations targeting the same file path in-process
 * to prevent lost updates and torn JSON files under concurrent requests.
 */
export async function withFileLock<T>(filePath: string, fn: () => Promise<T>): Promise<T> {
  const previous = fileMutexQueues.get(filePath) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = previous.then(() => current);
  fileMutexQueues.set(filePath, chained);

  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (fileMutexQueues.get(filePath) === chained) {
      fileMutexQueues.delete(filePath);
    }
  }
}

/**
 * Atomically writes JSON to disk via a sibling temporary file + POSIX `rename()`.
 */
export async function writeJsonAtomic(filePath: string, data: unknown): Promise<void> {
  const dir = dirname(filePath);
  await mkdir(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  const payload = JSON.stringify(data, null, 2);
  try {
    await writeFile(tmpPath, payload, 'utf8');
    await rename(tmpPath, filePath);
  } catch (err) {
    await rm(tmpPath, { force: true }).catch(() => {});
    throw err;
  }
}

/**
 * Reads and parses a JSON file safely:
 * - Returns `fallback` ONLY when the file does not exist yet (`ENOENT`)
 * - Backs up corrupted JSON before rethrowing so transient I/O or syntax errors NEVER wipe historical data!
 */
export async function readJsonSafe<T>(filePath: string, fallback: T): Promise<T> {
  let raw: string;
  try {
    raw = await readFile(filePath, 'utf8');
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      return fallback;
    }
    throw err;
  }

  try {
    return JSON.parse(raw) as T;
  } catch (parseErr) {
    await copyFile(filePath, `${filePath}.corrupt.${Date.now()}`).catch(() => {});
    throw parseErr;
  }
}

/**
 * Performs a serialized, atomic read-modify-write cycle on a JSON file.
 */
export async function updateJsonAtomic<T>(
  filePath: string,
  fallback: T,
  updater: (current: T) => T | Promise<T>,
): Promise<T> {
  return await withFileLock(filePath, async () => {
    const current = await readJsonSafe<T>(filePath, fallback);
    const next = await updater(current);
    await writeJsonAtomic(filePath, next);
    return next;
  });
}
