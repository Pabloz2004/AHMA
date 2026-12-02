// The list of commonly used and known-compromised passwords (see data/common-passwords.SOURCE.txt).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let list: Set<string> | null = null;

export function isCommonPassword(password: string): boolean {
  if (!list) {
    const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'common-passwords.txt');
    list = new Set(readFileSync(file, 'utf8').split('\n').map((line) => line.trim()).filter(Boolean));
  }
  return list.has(password.toLowerCase());
}
