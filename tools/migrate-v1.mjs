import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const json = (relative) => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
export function write(relative, value, indent = 2) {
  const target = path.join(root, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temporary = target + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temporary, JSON.stringify(value, null, indent) + '\n', { encoding: 'utf8', flag: 'wx' });
    fs.renameSync(temporary, target);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}
function source(relative) {
  const file = path.join(root, relative);
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  return execFileSync('git', ['show', '459823b:' + relative], { cwd: root, encoding: 'utf8' });
}
export function readBaseline() {
  const context = vm.createContext({});
  for (const file of ['data/poems/book.js', 'data/annotations/study.js', 'data/catalog.js']) {
    vm.runInContext(source(file), context, { filename: file, timeout: 5000 });
  }
  return vm.runInContext('({book, study})', context);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { book, study } = readBaseline();
  write('tools/raw/v1.json', { book, study });
  console.log('已导出 ' + book.length + ' 篇原文和 ' + Object.keys(study).length + ' 篇精读');
}
