export const defaultPrefs = Object.freeze({
  trad: false,
  dark: false,
  vertical: false,
  showPinyin: true,
  fontSize: 'md',
})

export function validPreference(key, value) {
  if (key === 'fontSize') return ['sm', 'md', 'lg', 'xl'].includes(value)
  return Object.hasOwn(defaultPrefs, key) && typeof value === 'boolean'
}

export function applyPreferences(preferences, root = document.documentElement) {
  root.lang = preferences.trad ? 'zh-Hant' : 'zh-Hans'
  root.dataset.theme = preferences.dark ? 'dark' : 'light'
  root.dataset.fontSize = preferences.fontSize
  root.dataset.script = preferences.trad ? 'trad' : 'simp'
  root.dataset.direction = preferences.vertical ? 'vertical' : 'horizontal'
  root.dataset.pinyin = preferences.showPinyin ? 'show' : 'hide'
  root.classList.toggle('dark', preferences.dark)
}
