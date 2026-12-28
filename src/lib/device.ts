// Подпись устройства по User-Agent для списка входов. Это подсказка владельцу, а не защита: заголовок можно подделать.
const BROWSERS: [RegExp, string][] = [
  [/YaBrowser\//, 'Яндекс Браузер'],
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/(Firefox|FxiOS)\//, 'Firefox'],
  [/(Chrome|CriOS)\//, 'Chrome'],
  [/Safari\//, 'Safari'],
]
const SYSTEMS: [RegExp, string][] = [
  [/iPhone/, 'iPhone'],
  [/iPad/, 'iPad'],
  [/Android/, 'Android'],
  [/Windows/i, 'Windows'],
  [/Mac OS X|macos/i, 'macOS'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/i, 'Linux'],
]

const find = (list: [RegExp, string][], ua: string) => list.find(([re]) => re.test(ua))?.[1]

export function deviceLabel(ua: string | null | undefined): string {
  if (!ua) return 'Неизвестное устройство'
  const app = /^deploy-dashboard\//.test(ua) ? 'Приложение DEPLOY' : find(BROWSERS, ua)
  return [app, find(SYSTEMS, ua)].filter(Boolean).join(', ') || 'Неизвестное устройство'
}
