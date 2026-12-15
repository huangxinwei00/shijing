import assert from 'node:assert/strict';
import { json, readBaseline } from './migrate-v1.mjs';

const index = json('data/index.json');
const glossary = json('data/glossary.json');
const search = json('data/search-index.json');
const silentTitles = json('data/shengshi.json');
const { book, study } = readBaseline();
assert.equal(index.length, 305);
assert.equal(search.length, 305);
assert.equal(silentTitles.length, 6);
const glossaryIds = new Set(glossary.map(({ id }) => id));
assert.equal(glossaryIds.size, glossary.length);
const counts = { reviewed: 0, draft: 0, original: 0 };
let unknownReadings = 0;
let chapters = 0;
const poems = new Map();

for (const [offset, entry] of index.entries()) {
  const id = String(offset + 1).padStart(3, '0');
  const poem = json('data/poems/' + id + '.json');
  const baseline = book[offset];
  poems.set(id, poem);
  assert.equal(entry.id, id);
  assert.equal(poem.id, id);
  assert.equal(poem.num, offset + 1);
  assert.equal(poem.category, entry.category);
  assert.equal(poem.section, entry.section);
  assert.equal(poem.chapters.length, entry.chapterCount);
  assert.equal(poem.chapters.length, baseline.t.length);
  assert.equal(poem.reviewed, Boolean(study[poem.num]));
  assert(Object.hasOwn(counts, poem.contentStatus), id + '内容状态无效');
  counts[poem.contentStatus]++;
  assert(poem.glossaryIds.every((ref) => glossaryIds.has(ref)), id + '包含未知名物引用');
  assert.equal(search[offset].id, poem.id);
  assert.equal(search[offset].chapters.length, poem.chapters.length);
  if (poem.reviewed) {
    assert.equal(poem.background.s, study[poem.num].bg);
    assert.equal(poem.appreciation.s, study[poem.num].art);
    assert.equal(poem.variantNotes.s, study[poem.num].alt);
  }
  for (const [ch, chapter] of poem.chapters.entries()) {
    chapters++;
    assert.equal(chapter.index, ch);
    assert.equal(search[offset].chapters[ch].index, ch);
    for (const form of ['s', 't']) {
      assert.equal(chapter.lines.map((line) => line[form]).join(''), baseline[form][ch], id + '原文变更');
    }
    if (poem.contentStatus !== 'original') assert(chapter.translation.s.trim());
    if (poem.reviewed) {
      assert.equal(chapter.translation.s, study[poem.num].ch[ch][0]);
      assert.equal(chapter.legacyNotes.s, study[poem.num].ch[ch][1]);
      assert.equal(chapter.classicalSources.v1Summary.label, study[poem.num].ch[ch][2]);
      assert.equal(chapter.classicalNotes.v1Summary.s, study[poem.num].ch[ch][3]);
    }
    for (const line of chapter.lines) {
      assert.equal([...line.s].length, [...line.t].length);
      assert.equal([...line.t].length, line.pinyin.length);
      for (const [i, symbol] of [...line.t].entries()) {
        const sound = line.pinyin[i];
        assert.equal(typeof sound, 'string');
        if (/\p{Script=Han}/u.test(symbol)) {
          assert(!/\p{Script=Han}/u.test(sound));
          if (!sound) unknownReadings++;
        } else assert.equal(sound, '');
      }
    }
    for (const note of chapter.notes) {
      assert(Number.isInteger(note.lineIndex) && note.lineIndex >= 0);
      assert(Number.isInteger(note.start) && note.start >= 0);
      assert(Number.isInteger(note.length) && note.length > 0);
      const line = chapter.lines[note.lineIndex];
      assert(line);
      for (const form of ['s', 't']) {
        const actual = [...line[form]].slice(note.start, note.start + note.length).join('');
        assert.equal(actual, note.word[form], id + '注释偏移错误');
      }
    }
    for (const [field, { url }] of Object.entries(chapter.classicalSources)) {
      assert(url.startsWith('https://'));
      assert(chapter.classicalNotes[field]?.t);
    }
  }
}
assert.equal(counts.reviewed, 10);
for (const term of glossary) {
  for (const ref of term.occurrences) {
    const poem = poems.get(ref.poemId);
    assert(poem?.glossaryIds.includes(term.id));
    const line = poem.chapters[ref.chapterIndex]?.lines[ref.lineIndex];
    assert.equal(line.s, ref.quote);
    assert.equal(line.t, ref.text.t);
  }
}
console.log({ poems: index.length, chapters, ...counts, glossary: glossary.length, unknownReadings });
if (process.argv.includes('--complete-drafts')) assert.equal(counts.original, 0, '仍有篇目未完成现代白话译注');
