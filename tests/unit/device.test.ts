import { expect, it } from 'vitest'
import { deviceLabel } from '@/lib/device'

it.each([
  ['deploy-dashboard/0.1.0 (linux)', 'Приложение DEPLOY, Linux'],
  ['deploy-dashboard/0.1.0', 'Приложение DEPLOY'],
  ['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36', 'Chrome, Linux'],
  ['Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36', 'Chrome, Android'],
  ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0 YaBrowser/25.8 Safari/537.36', 'Яндекс Браузер, Windows'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Version/26.0 Mobile Safari/604.1', 'Safari, iPhone'],
  ['curl/8', 'Неизвестное устройство'],
  [null, 'Неизвестное устройство'],
])('%s', (ua, label) => expect(deviceLabel(ua)).toBe(label))
