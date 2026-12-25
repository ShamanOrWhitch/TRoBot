import { closeSync, copyFileSync, existsSync, fsyncSync, openSync, readFileSync, renameSync, writeSync } from "node:fs";
/* The power goes off without a warning here, and once it left a file full of zeros. So a file is written beside the old
   one, pushed to the disk itself, and only then takes its place; the one before stays as .bak. */
export function writeSafe(file, data, keep = false) {
  const tmp = file + ".tmp", fd = openSync(tmp, "w");
  try { const b = Buffer.isBuffer(data) ? data : Buffer.from(data); let at = 0; while (at < b.length) at += writeSync(fd, b, at); fsyncSync(fd); } finally { closeSync(fd); }
  if (keep && existsSync(file)) copyFileSync(file, file + ".bak");
  renameSync(tmp, file);
}
// The file, or the copy when the file is broken, or null.
export function readSafe(file) {
  for (const f of [file, file + ".bak"]) try { return JSON.parse(readFileSync(f, "utf8")); } catch { /* the next one */ }
  return null;
}
