import fs from 'node:fs';
import path from 'node:path';
import { Converter } from 'opencc-js';
import { pinyin } from 'pinyin-pro';
import { json, readBaseline, root, write } from './migrate-v1.mjs';

const { book, study } = readBaseline();
const toS = Converter({ from: 'tw', to: 'cn' });
const toT = Converter({ from: 'cn', to: 't' });
const pair = (s) => ({ s, t: toT(s) });
const idOf = (number) => String(number).padStart(3, '0');
const readings = json('tools/dictionaries/readings.json');
const drafts = readDrafts();
const classicalPath = 'tools/raw/classical-excerpts.json';
const classical = fs.existsSync(path.join(root, classicalPath)) ? json(classicalPath) : {};
const readDictionary = json('tools/dictionaries/glossary.json');
const modernNames = { xingcai:'荇菜（Nymphoides peltata）', fuyi:'车前一类', jianjia:'芦苇一类', fan:'蒿属一类', li:'鲤（Cyprinus carpio）', shu:'黍（Panicum miliaceum）', fuyou:'蜉蝣目昆虫', chong:'蟋蟀总科昆虫', se:'瑟', sheng:'笙', qin2:'琴' };
const glossary = readDictionary.map(([id, category, t, pinyin, summary, ...alternatives]) => ({
  id, category, name: { t, s: toS(t) }, pinyin, modernName: modernNames[id] ?? '', summary, image: null, occurrences: [], alternatives
}));
const index = [];
const search = [];
const audit = [];

for (const original of book) {
  const { id: num, group: category, section, name, themes, t, s, wiki, source } = original;
  const id = idOf(num);
  const old = study[num];
  const draft = drafts[id];
  if (draft && draft.chapters.length !== t.length) throw new Error(id + '译注章数与原文不同');
  const historical = classical[id] || {};
  const poem = {
    id, num, category, section, title: { s: name, t: source.split('_')[0] }, themes,
    reviewed: Boolean(old),
    contentStatus: old ? 'reviewed' : draft ? 'draft' : 'original',
    source: {
      wiki, wikisource: source,
      url: wiki ? 'https://zh.wikisource.org/wiki/詩經/' + encodeURIComponent(source)
        : 'https://github.com/chinese-poetry/chinese-poetry/blob/master/诗经/shijing.json'
    },
    background: pair(old?.bg ?? draft?.background ?? ''),
    appreciation: pair(old?.art ?? draft?.appreciation ?? ''),
    variantNotes: pair(old?.alt ?? ''),
    prefaces: historical.preface ? { maoXu: traditionalPair(historical.preface.text) } : {},
    sourceNotes: historical.preface ? { maoXu: historical.preface.url } : {},
    chapters: [],
    glossaryIds: []
  };

  for (let i = 0; i < t.length; i++) {
    const part = draft?.chapters[i];
    const legacy = old?.ch[i];
    const sources = historical.chapters?.[i] ?? {};
    const chapter = {
      index: i, lines: alignLines(t[i], s[i], id),
      translation: pair(legacy?.[0] ?? part?.translation ?? ''),
      notes: [], classicalNotes: {}, classicalSources: {}
    };
    if (legacy?.[1]) chapter.legacyNotes = pair(legacy[1]);
    if (legacy?.[3]) {
      chapter.classicalNotes.v1Summary = pair(legacy[3]);
      chapter.classicalSources.v1Summary = { label: legacy[2], url: 'https://zh.wikisource.org/wiki/毛詩正義' };
    }
    for (const [field, value] of Object.entries(sources)) {
      chapter.classicalNotes[field] = traditionalPair(value.text);
      chapter.classicalSources[field] = { url: value.url };
    }
    const annotations = part?.notes ?? legacyTerms(legacy?.[1]);
    if (annotations.length) {
      for (const item of annotations) {
        const span = findWord(chapter.lines, item.word);
        if (!span) {
          if (part) audit.push({ poem: id, chapter: i, missingWord: item.word });
          continue;
        }
        const { lineIndex, start, length } = span;
        const line = chapter.lines[lineIndex];
        const word = {
          s: [...line.s].slice(start, start + length).join(''),
          t: [...line.t].slice(start, start + length).join('')
        };
        const spelling = item.pinyin?.split(/\s+/);
        if (spelling?.length === length && spelling.every((sound) => /^\p{Script=Latin}+$/u.test(sound.normalize('NFC')))) {
          line.pinyin.splice(start, length, ...spelling);
        }
        chapter.notes.push({ word, lineIndex, start, length, pinyin: item.pinyin ?? line.pinyin.slice(start, start + length).join(' '), meaning: pair(item.meaning) });
      }
    }
    for (const [lineIndex, line] of chapter.lines.entries()) {
      for (const term of glossary) {
        const names = [term.name.t, term.name.s, ...term.alternatives];
        if (!names.some((token) => line.s.includes(token) || line.t.includes(token))) continue;
        term.occurrences.push({ poemId: id, chapterIndex: i, lineIndex, quote: line.s, text: { s: line.s, t: line.t } });
        if (!poem.glossaryIds.includes(term.id)) poem.glossaryIds.push(term.id);
      }
    }
    poem.chapters.push(chapter);
  }

  write('data/poems/' + id + '.json', poem);
  index.push({
    id, num, category, section, title: poem.title, chapterCount: t.length,
    firstLine: { s: poem.chapters[0].lines[0].s, t: poem.chapters[0].lines[0].t },
    reviewed: poem.reviewed, contentStatus: poem.contentStatus, themes, glossaryIds: poem.glossaryIds
  });
  search.push({ id, title: poem.title, chapters: poem.chapters.map((chapter) => searchChapter(chapter, poem)) });
}

write('data/index.json', index);
write('data/search-index.json', search, 0);
write('data/glossary.json', glossary.filter((term) => term.occurrences.length).map(({ alternatives, ...term }) => term));
write('data/shengshi.json', [
  ['南陔','鹿鸣之什'], ['白華','鹿鸣之什'], ['華黍','鹿鸣之什'],
  ['由庚','南有嘉鱼之什'], ['崇丘','南有嘉鱼之什'], ['由儀','南有嘉鱼之什']
].map(([title, section]) => ({ title: traditionalPair(title), category: '小雅', section })));
write('tools/raw/alignment-report.json', audit);
console.log('已生成 ' + index.length + ' 篇，' + index.filter((poem) => poem.contentStatus === 'draft').length + ' 篇 AI 初稿，' + glossary.filter((term) => term.occurrences.length).length + ' 个名物词条。词注未命中 ' + audit.length + ' 条。');
if (audit.length) {
  console.error('请检查 tools/raw/alignment-report.json 中未能定位的词注。');
  process.exitCode = 1;
}

function readDrafts() {
  const folder = path.join(root, 'tools/raw/ai-drafts');
  const entries = {};
  if (!fs.existsSync(folder)) return entries;
  for (const file of fs.readdirSync(folder).sort()) {
    if (!/^\d{3}-\d{3}\.json$/.test(file)) continue;
    for (const [rawId, draft] of Object.entries(json('tools/raw/ai-drafts/' + file))) {
      const id = idOf(Number(rawId));
      if (!book[Number(rawId) - 1] || study[Number(rawId)] || entries[id]) throw new Error(file + '包含无效或重复篇号 ' + rawId);
      if (!hasText(draft.background) || !hasText(draft.appreciation) || !Array.isArray(draft.chapters) || draft.chapters.some((c) => !validChapter(c))) {
        throw new Error(id + '初稿缺少背景、赏析或逐章译注');
      }
      entries[id] = draft;
    }
  }
  return entries;
}

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function validChapter(chapter) {
  return hasText(chapter?.translation)
    && Array.isArray(chapter.notes)
    && chapter.notes.every((note) => hasText(note?.word) && hasText(note?.meaning) && (note.pinyin === undefined || hasText(note.pinyin)));
}

function traditionalPair(t) {
  return { t, s: toS(t) };
}

function legacyTerms(note = '') {
  return note.split('。').flatMap((segment) => {
    const match = segment.match(/^(\p{Script=Han}{1,8})(?:（([^）]+)）(?:之)?)?，(.+)$/u);
    return match ? [{ word: match[1], pinyin: match[2], meaning: match[3] }] : [];
  });
}

function alignLines(t, s, id) {
  const tc = [...t];
  const sc = [...s];
  if (tc.length !== sc.length) throw new Error(id + '原文繁简码点错位');
  const split = /[^。！？；]+[。！？；]*[”」]?|[。！？；]+/gu;
  let offset = 0;
  return (t.match(split) ?? [t]).map((line) => {
    const length = [...line].length;
    const simplified = sc.slice(offset, offset + length).join('');
    offset += length;
    return { t: line, s: simplified, pinyin: annotate(line, simplified, id) };
  });
}

function annotate(traditional, simplified, id) {
  const original = [...traditional];
  const fallback = [...simplified];
  const full = pinyin(simplified, { type: 'array', nonZh: 'consecutive' });
  const result = full.length === original.length ? full : fallback.map((char) => pinyin(char));
  for (const [index, char] of original.entries()) {
    if (!/\p{Script=Han}/u.test(char)) {
      result[index] = '';
      continue;
    }
    if (!result[index] || /\p{Script=Han}/u.test(result[index])) {
      const alt = pinyin(char);
      result[index] = /\p{Script=Han}/u.test(alt) ? '' : alt;
    }
  }
  for (const dictionary of [readings.phrases, readings.poems[id] ?? {}]) {
    for (const [phrase, sounds] of Object.entries(dictionary)) {
      for (const text of [traditional, simplified]) {
        let offset = text.indexOf(phrase);
        while (offset !== -1) {
          const start = [...text.slice(0, offset)].length;
          const syllables = sounds.split(' ');
          if (syllables.length !== [...phrase].length) throw new Error('注音词典音节错位：' + phrase);
          result.splice(start, syllables.length, ...syllables);
          offset = text.indexOf(phrase, offset + phrase.length);
        }
      }
    }
  }
  return result;
}

function findWord(lines, word) {
  const length = [...word].length;
  for (const [lineIndex, line] of lines.entries()) {
    for (const text of [line.s, line.t]) {
      const offset = text.indexOf(word);
      if (offset >= 0) return { lineIndex, start: [...text.slice(0, offset)].length, length };
    }
  }
  return null;
}

function searchChapter(chapter, poem) {
  const join = (values, key) => values.map((part) => part?.[key] ?? '').filter(Boolean).join(' ');
  const notes = [chapter.translation, chapter.legacyNotes, ...chapter.notes.flatMap((n) => [n.word, n.meaning])];
  const classicalNotes = Object.values(chapter.classicalNotes);
  if (chapter.index === 0) {
    notes.push(poem.background, poem.appreciation, poem.variantNotes);
    classicalNotes.push(...Object.values(poem.prefaces));
  }
  return {
    index: chapter.index, text: { s: join(chapter.lines, 's'), t: join(chapter.lines, 't') },
    notes: { s: join(notes, 's'), t: join(notes, 't') },
    classicalNotes: { s: join(classicalNotes, 's'), t: join(classicalNotes, 't') }
  };
}
