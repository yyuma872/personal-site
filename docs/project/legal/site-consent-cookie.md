> Черновик, не юридическая консультация. Перед подписанием проверить у юриста.

# Согласие у галочки и баннер cookie

## Одна галочка или две

Разделить. Сейчас одна галочка объединяет согласие на данные и принятие соглашения (`home.ask.consent`).

- Галочка — только согласие на персональные данные. Не отмечена заранее, обязательна.
- Соглашение — строка под кнопкой, без галочки.
- Полный текст согласия раскрывается рядом с галочкой. Ссылки на политику мало: ст. 8 п. 4 Закона № 94-V перечисляет, что должно включать само согласие.

Прямого запрета объединять согласие с соглашением в проверенных статьях (7, 8) я не нашёл. Разделение — рекомендация: согласие можно отозвать отдельно, и его получение проще доказать (ст. 25 п. 2). Считать ли галочку «иным способом, позволяющим подтвердить получение согласия» (ст. 8 п. 1) — наше прочтение, подтвердить у юриста.

## RU: у галочки

Галочка:

> Даю согласие на сбор и обработку моих персональных данных, в том числе на передачу за пределы Казахстана, на условиях ниже и <privacy>политики конфиденциальности</privacy>

Раскрывающийся блок, ссылка: «Текст согласия».

Под кнопкой:

> Отправляя заявку, вы принимаете <terms>пользовательское соглашение</terms>.

Ошибка без галочки: «Без согласия отправить заявку нельзя».

## RU: текст согласия

### Согласие на обработку персональных данных

Кому: {{ФИО}}, ИИН {{ИИН}} (собственник базы и оператор).

От кого: лицо, чьи фамилия, имя и отчество (если есть) указаны в этой форме.

Что собирается: фамилия, имя, отчество; контакт (Telegram, телефон или почта); что нужно сделать; описание задачи; язык страницы; дата, время и версия согласия.

Зачем: ответить на заявку и обсудить заказ. Действия: сбор, запись, хранение, использование, изменение, удаление.

Срок: 12 месяцев с даты отправки или до отзыва согласия, если он раньше.

Передача третьим лицам:
- **Вариант А (сейчас):** да — Vercel (хостинг), Neon (база данных), Telegram (уведомление владельцу).
- **Вариант Б (для запуска):** да — {{ХОСТИНГ_РК}} (сервер); Telegram или почтовый сервис, если ответ идёт через них.

Трансграничная передача:
- **Вариант А (сейчас):** да — в страны, где находятся серверы этих сервисов, в том числе в США.
- **Вариант Б (для запуска):** только при ответе вам через Telegram или почту, серверы которых могут быть за пределами Казахстана.

Распространение в общедоступных источниках: не осуществляется.

Отзыв: напишите на {{КОНТАКТ}}. Обработка прекращается в течение пятнадцати рабочих дней, если закон не требует сохранить данные.

## EN: at the checkbox

Checkbox:

> I consent to the collection and processing of my personal data, including transfer outside Kazakhstan, on the terms below and in the <privacy>privacy policy</privacy>

Expandable block link: “Consent text”.

Under the button:

> By sending the request you accept the <terms>terms of use</terms>.

Error: “I cannot take the request without your consent”.

## EN: consent text

### Consent to the processing of personal data

To: {{ФИО}}, IIN {{ИИН}} (database owner and operator).

From: the person whose last name, first name and patronymic (if any) are entered in this form.

Data collected: last name, first name, patronymic; contact (Telegram, phone or email); what is needed; task description; page language; date, time and consent version.

Purpose: to reply to the request and discuss an order. Actions: collection, recording, storage, use, change, deletion.

Term: 12 months from sending, or until consent is withdrawn if that is earlier.

Transfer to third parties:
- **Option A (now):** yes — Vercel (hosting), Neon (database), Telegram (notification to the owner).
- **Option B (for launch):** yes — {{ХОСТИНГ_РК}} (server); Telegram or an email service if the reply goes through them.

Cross-border transfer:
- **Option A (now):** yes — to the countries where these services’ servers are, including the USA.
- **Option B (for launch):** only when replying to you through Telegram or email, whose servers may be outside Kazakhstan.

Publication in publicly available sources: none.

Withdrawal: write to {{КОНТАКТ}}. Processing stops within fifteen working days unless the law requires the data to be kept.

## Баннер cookie

Отдельной нормы о cookie в проверенных статьях Закона № 94-V я не нашёл; другие акты на этот счёт не проверял.

### Вариант 1: сейчас, статистики нет

Выбирать нечего, поэтому одна кнопка. Просить разрешения на несуществующую статистику не стоит.

| | RU | EN |
|---|---|---|
| Заголовок | Файлы cookie | Cookies |
| Текст | Сайт запоминает только то, что вы закрыли это окно. Статистики и рекламы здесь нет. | The site only remembers that you closed this window. There are no statistics or ads here. |
| Кнопка | Понятно | Got it |

### Вариант 2: когда появится статистика

| | RU | EN |
|---|---|---|
| Заголовок | Файлы cookie | Cookies |
| Текст | Нужные запоминают ваш выбор. Статистику посещений включим, только если разрешите. | Necessary ones remember your choice. Visit statistics run only if you allow them. |
| Кнопка 1 | Только нужные | Necessary only |
| Кнопка 2 | Разрешить статистику | Allow statistics |
| Переключатель | Статистика посещений | Visit statistics |
| Сохранить | Сохранить выбор | Save choice |
| Ссылка в подвале | Настройки cookie | Cookie settings |

Обе кнопки одинаково заметные, переключатель выключен. Окно не запоминает язык: он виден в адресе страницы (из макета фразу про язык убрали).

До подключения статистики: назвать сервис в политике и согласии, проверить, где он хранит данные.
