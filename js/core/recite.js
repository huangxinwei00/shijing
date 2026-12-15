export const normalize = text => String(text ?? '').normalize('NFC').replace(/[\s\p{P}]/gu, '')

export function compare(simplified, traditional, input) {
  const expected = [...normalize(simplified)]
  const alternate = [...normalize(traditional)]
  const actual = [...normalize(input)]
  const equal = (i, j) => expected[i] === actual[j] || alternate[i] === actual[j]
  const table = Array.from({length: expected.length + 1}, () => new Uint16Array(actual.length + 1))
  for (let i = 0; i <= expected.length; i++) {
    for (let j = 0; j <= actual.length; j++) {
      table[i][j] = !i ? j : !j ? i : equal(i - 1, j - 1) ? table[i - 1][j - 1] :
        1 + Math.min(table[i - 1][j], table[i][j - 1], table[i - 1][j - 1])
    }
  }
  let i = expected.length
  let j = actual.length
  const result = []
  while (i || j) {
    if (i && j && equal(i - 1, j - 1)) {
      result.push({type: '', text: actual[--j]})
      i--
    } else if (i && j && table[i][j] === 1 + table[i - 1][j - 1]) {
      result.push({type: '错', text: actual[--j] + ' → ' + expected[--i]})
    } else if (i && table[i][j] === 1 + table[i - 1][j]) {
      result.push({type: '漏', text: expected[--i]})
    } else {
      result.push({type: '多', text: actual[--j]})
    }
  }
  return result.reverse()
}
