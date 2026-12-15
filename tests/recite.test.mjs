import test from 'node:test'
import assert from 'node:assert/strict'
import {compare, normalize} from '../js/core/recite.js'

test('按位置接受同一底本的简体、繁体和混输', () => {
  const result = compare('关关雎鸠，在河之洲。', '關關雎鳩，在河之洲。', '關关雎鳩\n 在河之洲！')
  assert(result.every(item => !item.type))
})

test('编辑距离区分错字、漏字和多字', () => {
  for (const [input, type] of [['甲丁丙','错'],['甲丙','漏'],['甲甲乙丙','多']]) {
    assert(compare('甲乙丙','甲乙丙',input).some(item => item.type === type))
  }
})

test('生僻字按 Unicode 码点核对', () => {
  assert.equal(normalize('既见𤞤狁。'), '既见𤞤狁')
  assert(compare('𤞤狁','玁狁','玁狁').every(item => !item.type))
})
