const cache = new Map()

export function loadData(path) {
  if (!cache.has(path)) {
    const request = fetch(new URL('../../data/' + path, import.meta.url)).then(response => {
      if (!response.ok) throw new Error('无法加载 ' + path)
      return response.json()
    }).catch(error => {
      cache.delete(path)
      throw error
    })
    cache.set(path, request)
  }
  return cache.get(path)
}

export function loadPoem(id) {
  const key = String(id).padStart(3, '0')
  if (!/^[0-9]{3}$/.test(key) || Number(key) < 1 || Number(key) > 305) {
    return Promise.reject(new Error('未找到这首诗'))
  }
  return loadData('poems/' + key + '.json')
}
