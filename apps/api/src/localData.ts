// Looks after the data folder on this computer: one program at a time, and a backup each day.
import { mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { exportAll } from './backup.js';
import type { Db } from './db/types.js';

/** Two programs writing to one data folder would damage it. The lock ends with the program, even if it crashes. */
export function lockData(dataDir: string): boolean {
  const lock = new DatabaseSync(`${path.resolve(dataDir)}-lock`);
  try {
    lock.exec('BEGIN EXCLUSIVE');
    held.push(lock);
    return true;
  } catch {
    lock.close();
    return false;
  }
}
const held: DatabaseSync[] = []; // kept, so the lock is not let go early

export const KEEP_BACKUPS = 14;
const NAME = /^careerops-\d{4}-\d{2}-\d{2}\.json$/;

/** Saves today's backup if there is none yet, and keeps the newest 14. Returns the file, or null when there was nothing to do. */
export async function dailyBackup(db: Db, dir: string, now = new Date()): Promise<string | null> {
  mkdirSync(dir, { recursive: true });
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const name = `careerops-${day}.json`;
  if (readdirSync(dir).includes(name)) return null;
  const data = await exportAll(db, now);
  if (Object.values(data.tables).every((rows) => rows.length === 0)) return null;
  const file = path.join(dir, name);
  writeFileSync(`${file}.tmp`, JSON.stringify(data));
  renameSync(`${file}.tmp`, file); // never leaves half a backup under a real name
  for (const old of readdirSync(dir).filter((f) => NAME.test(f)).sort().slice(0, -KEEP_BACKUPS)) rmSync(path.join(dir, old));
  return file;
}
