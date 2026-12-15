import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Converter } from 'opencc-js';
import { root, readBaseline, write } from './migrate-v1.mjs';

const sourceRepos = {
  mao: ['KR1c0004', 'd01a775bf0a6e97ca0893d269eb13bef4b58ba3d'],
  zhu: ['KR1c0015', 'd6a5f29d25d8e56f9062fd7652b46956070c5f5a']
};
const toS = Converter({ from: 'tw', to: 'cn' });
const variants = { '馀': '余', '徳': '德', '无': '無', '説': '說', '兎': '兔', '欵': '款', '㑹': '會', '㝠': '冥', '逰': '遊', '鴈': '雁', '脩': '修', '閒': '閑', '昬': '昏', '㛰': '婚', '羣': '群', '歳': '歲', '巳': '已', '𤞤': '玁', '夀': '壽', '埜': '野', '汙': '污', '迺': '乃', '曽': '曾', '喪': '丧', '髙': '高', '茍': '苟', '于': '於', '藴': '蘊' };
const normalize = (text) => toS([...text].map((char) => variants[char] ?? char).join(''));
const han = (text) => [...normalize(text).replace(/[^\p{Script=Han}]/gu, '')];
const fileExists = (dir) => fs.existsSync(path.join(dir, '.git'));

const repos = Object.entries(sourceRepos).map(([kind, [repo, revision]]) => {
  const dir = path.join(root, 'tools/raw', kind);
  if (!fileExists(dir)) {
    if (!process.argv.includes('--download')) throw new Error('缺少 ' + repo + '。可运行 node tools/fetch-kanripo.mjs --download。');
    execFileSync('git', ['init', dir], { stdio: 'inherit' });
  }
  const matchesRevision = () => {
    try {
      return execFileSync('git', ['-C', dir, 'rev-parse', '--verify', 'HEAD'], { encoding: 'utf8', stdio: ['ignore','pipe','ignore'] }).trim() === revision;
    } catch {
      return false;
    }
  };
  if (!matchesRevision()) {
    if (!process.argv.includes('--download')) throw new Error(repo + ' 版本不同。请用 --download 获取固定底本版本。');
    execFileSync('git', ['-C', dir, 'fetch', '--depth', '1', 'https://github.com/kanripo/' + repo + '.git', revision], { stdio: 'inherit' });
    execFileSync('git', ['-C', dir, 'checkout', '--detach', revision], { stdio: 'inherit' });
  }
  const files = fs.readdirSync(dir).filter((file) => /_\d{3}\.txt$/.test(file) && !file.endsWith('_000.txt')).sort();
  const entries = [];
  const prefaces = [];
  for (const file of files) {
    const url = 'https://github.com/kanripo/' + repo + '/blob/' + revision + '/' + file;
    let text = fs.readFileSync(path.join(dir, file), 'utf8')
      .split(/\r?\n/).filter((line) => !line.startsWith('#') && !line.startsWith('<pb:'));
    const supplement = text.findIndex((line) => /^\s*毛詩注疏卷[^¶]+考證/.test(line));
    if (supplement >= 0) text = text.slice(0, supplement);
    if (kind === 'mao') {
      // 毛序所在行是篇界。把各篇单独分段，避免近似句首匹配到另一篇。
      let start = -1;
      for (const [i, line] of text.entries()) {
        const match = line.match(/^\s*序([^¶(]+?)(?:音義|箋|疏|¶)/);
        if (!match) continue;
        if (start >= 0) {
          prefaces.at(-1).entries.push(...extractMao(text.slice(start, i).join('').replace(/[¶\/\u3000\s]/g, ''), url));
        }
        start = i;
        prefaces.push({ text: match[1], url, entries: [] });
      }
      if (start >= 0) {
        prefaces.at(-1).entries.push(...extractMao(text.slice(start).join('').replace(/[¶\/\u3000\s]/g, ''), url));
      }
    }
    const raw = text.join('').replace(/[¶\/\u3000\s]/g, '');
    // 爲避免以經文、序、疏互冒，只釋出帶明確標記且與原文句首匹配的節錄。
    if (kind === 'zhu') entries.push(...extractZhu(raw, url));
  }
  return { kind, entries, prefaces };
});

const { book } = readBaseline();
const out = {};
const skipped = [];
const totals = {};
for (const repo of repos) {
  let cursor = 0;
  let prefaceCursor = 0;
  for (const p of book) {
    const id = String(p.id).padStart(3, '0');
    const poem = out[id] ??= { chapters: p.t.map(() => ({})) };
    const title = normalize(p.source.split('_')[0]);
    const preface = repo.prefaces.findIndex((entry, i) => i >= prefaceCursor && i < prefaceCursor + 40 && normalize(entry.text).startsWith(title));
    if (preface >= 0) {
      const { text, url } = repo.prefaces[preface];
      poem.preface = { text, url };
      prefaceCursor = preface + 1;
      totals.preface = (totals.preface ?? 0) + 1;
    }
    if (repo.kind === 'mao') {
      if (preface === -1) {
        skipped.push(...p.t.map((_, chapter) => ({ id, chapter, kind: repo.kind })));
        continue;
      }
      alignMao(p, repo.prefaces[preface].entries, poem, totals, skipped, id);
      continue;
    }
    for (const [ch, words] of p.t.entries()) {
      const target = han(words).slice(0, 19).join('');
      const common = p.t.filter((candidate) => han(candidate).slice(0, 8).join('') === target.slice(0, 8)).length > 1;
      const match = repo.entries.findIndex((entry, i) => {
        if (i < cursor || i >= cursor + 120) return false;
        // Repeated openings require the first changed line as a second anchor.
        return entry.anchor.includes(target.slice(0, common ? 12 : 8))
          && (!common || entry.anchor.includes(target.slice(10, 17)));
      });
      if (match === -1) {
        skipped.push({ id, chapter: ch, kind: repo.kind });
        continue;
      }
      for (const [field, text] of Object.entries(repo.entries[match].extracts)) {
        const clean = removeTrailingVerse(text, words);
        if ([...clean].length >= 4) {
          poem.chapters[ch][field] = { text: clean, url: repo.entries[match].url };
          totals[field] = (totals[field] ?? 0) + 1;
        }
      }
      cursor = match + 1;
    }
  }
}

write('tools/raw/classical-excerpts.json', out, 0);
write('tools/raw/classical-report.json', { totals, skipped });
console.log(totals);

function extractMao(raw, url) {
  // Parentheses hold phonetic notation and subcommentary in this transcription.
  const outside = tokens(raw).filter(({ comment }) => !comment).map(({ text }) => text).join('');
  const entries = [];
  for (const m of outside.matchAll(/([^\u0000]{1,18}?)(𫝊|傳|箋云)/gu)) {
    const preceding = han(outside.slice(Math.max(0, m.index - 32), m.index + m[1].length));
    if (preceding.length < 4) continue;
    const at = m.index + m[0].length;
    const rawText = outside.slice(at, at + 140);
    const cut = rawText.search(/音義|疏|𫝊|傳|箋云|[○]/u);
    const after = rawText.slice(0, cut === -1 ? Math.min(45, rawText.length) : cut);
    if (cut < 0 || !after) continue;
    const extracts = { [m[2] === '箋云' ? 'zhengJian' : 'maoZhuan']: after };
    if (m[2] !== '箋云' && rawText.slice(cut).startsWith('箋云')) {
      const next = rawText.slice(cut + 2).match(/^(.{4,95}?)(?:音義|疏|𫝊|傳|○)/u);
      if (next) extracts.zhengJian = next[1];
    }
    entries.push({ anchor: preceding.slice(-32).join(''), extracts, url });
  }
  return entries;
}

function verseAnchors(verse) {
  const clauses = verse.split(/[，。！？；、：”」]/u).map((segment) => han(segment).join('')).filter(Boolean);
  return clauses.flatMap((clause, i) => [clause, (clauses[i - 1] || '') + clause]).filter((value) => [...value].length >= 4);
}

function alignMao(p, entries, poem, totals, skipped, id) {
  const anchors = p.t.map(verseAnchors);
  for (const [chapter, words] of p.t.entries()) {
    const accepted = new Map();
    for (const entry of entries) {
      const score = Math.max(0, ...anchors[chapter].filter((a) => entry.anchor.endsWith(a)).map((a) => a.length));
      if (score < 4) continue;
      const ambiguous = anchors.some((candidates, other) => other !== chapter && candidates.some((a) => a.length >= score && entry.anchor.endsWith(a)));
      if (ambiguous) continue;
      for (const [field, text] of Object.entries(entry.extracts)) {
        const clean = removeTrailingVerse(text, words);
        if ([...clean].length >= 4 && (accepted.get(field)?.score ?? 0) < score) {
          accepted.set(field, { text: clean, url: entry.url, score });
        }
      }
    }
    if (!accepted.size) skipped.push({ id, chapter, kind: 'mao' });
    for (const [field, { text, url }] of accepted) {
      poem.chapters[chapter][field] = { text, url };
      totals[field] = (totals[field] ?? 0) + 1;
    }
  }
}

function extractZhu(raw, url) {
  const entries = [];
  let prior = '';
  for (const token of tokens(raw)) {
    if (!token.comment) {
      prior = (prior + token.text).slice(-350);
      continue;
    }
    const intro = token.text.match(/(?:^|○)([賦比興]也[\s\S]*)/u);
    if (!intro) {
      // Meaningful commentary continues in separately wrapped blocks. Short
      // phonetic annotations may also occur mid-verse and don't end a stanza.
      continue;
    }
    const anchor = han(prior).join('');
    // The poem text precedes the commentary. Start anchors are matched against
    // this preceding section, which may contain several lines of verse.
    if (anchor.length >= 8) entries.push({
      anchor,
      extracts: { zhuXi: [...intro[1]].slice(0, 100).join('') },
      url
    });
    prior = '';
  }
  return entries;
}

function removeTrailingVerse(excerpt, verse) {
  const normalized = normalize(excerpt);
  const phrases = verse.split(/[，。！？；、：]/u).map(normalize).filter((piece) => [...piece].length >= 4);
  const candidates = phrases.map((phrase) => normalized.lastIndexOf(phrase)).filter((i) => i >= 4);
  const cut = candidates.length ? Math.min(...candidates) : -1;
  return cut >= 0 ? excerpt.slice(0, cut) : excerpt;
}

function tokens(raw) {
  const out = [];
  let level = 0;
  let buffer = '';
  for (const char of raw) {
    if (char === '(' || char === '（') {
      if (level++ === 0) {
        out.push({ comment: false, text: buffer });
        buffer = '';
      }
    } else if ((char === ')' || char === '）') && level > 0) {
      if (--level === 0) {
        out.push({ comment: true, text: buffer });
        buffer = '';
      }
    } else buffer += char;
  }
  if (buffer) out.push({ comment: level > 0, text: buffer });
  return out;
}
