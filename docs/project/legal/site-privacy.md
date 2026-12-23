> Черновик, не юридическая консультация. Перед подписанием проверить у юриста.

# Политика конфиденциальности: текст для страницы сайта

Как переносить. Каждый `###` — заголовок раздела, абзацы под ним — элементы массива `privacy.sections`. Всё выше строки «RU» и пометки `[служебно]` на сайт не переносятся.

В разделах 4 и 5 есть два варианта. Выбрать один.

- **Вариант А** описывает то, что есть сейчас (Vercel, Neon, копия заявки в Telegram). По нашему прочтению ст. 12 Закона № 94-V такое хранение закону не соответствует (см. `site-notes.md`, п. 1). Для настоящих посетителей не публиковать.
- **Вариант Б** — для запуска: база и бэкапы в Казахстане, в Telegram уходит только сигнал без данных. Публиковать только после того, как это действительно сделано.

[служебно] Раздел 6 обещает автоматическое удаление. Кода под это пока нет: публиковать вместе с ним.

---

## RU

Заголовок: Политика конфиденциальности

Подзаголовок: Коротко: какие данные получает владелец сайта, зачем, где они лежат и как их удалить.

### 1. Кто отвечает за ваши данные

Оператор и собственник базы персональных данных — {{ФИО}}, ИИН {{ИИН}}, самозанятый разработчик из Казахстана.

По вопросам о данных пишите: {{КОНТАКТ}}.

### 2. Какие данные получает сайт

Из формы заявки: что нужно сделать, ваши имя и фамилия, контакт для ответа (Telegram, телефон или почта), описание задачи. Вместе с ними сохраняются язык страницы, дата, время и версия согласия.

Не пишите в описании задачи лишнего: паспортные данные, номера карт, сведения о здоровье и чужие данные нам не нужны.

Если вы пишете в Telegram сами, владелец видит ваше имя, username и то, что вы отправили.

Для защиты от спама сайт не хранит ваш IP-адрес, а сохраняет вычисленный из него код (HMAC) и число отправок. Код живёт около часа, на сайте без посещений — не дольше суток.

Кнопку «Заказать» сайт считает только числом и датой.

Хостинг ведёт свои технические журналы, в них могут попадать IP-адрес и сведения о браузере.

### 3. Зачем и на каком основании

Чтобы ответить вам, обсудить заказ и защитить форму от спама. Рекламу и рассылки не отправляем, данные не продаём и не публикуем.

Основание — ваше согласие. Вы даёте его галочкой в форме. Без согласия форма не отправится, но вы можете написать в Telegram.

### 4. Где хранятся данные

**Вариант А (сейчас).** Заявки лежат в базе данных Neon, сайт работает на хостинге Vercel (США). Оба сервиса находятся за пределами Казахстана. Копия заявки (имя, контакт и до 1000 знаков описания) приходит владельцу в Telegram.

**Вариант Б (для запуска).** Заявки и резервные копии хранятся на сервере в Казахстане ({{ХОСТИНГ_РК}}). Резервные копии зашифрованы. Владелец получает в Telegram только сообщение о том, что пришла заявка: без имени, контакта и текста.

Заявки видит только владелец: вход по паролю и второму коду.

### 5. Кому передаются данные и что уходит за границу

**Вариант А (сейчас).** Данные обрабатывают Vercel (хостинг), Neon (база) и Telegram (уведомление владельцу). Это трансграничная передача: серверы находятся за пределами Казахстана, в том числе в США. Вы даёте на неё согласие в форме.

**Вариант Б (для запуска).** Сервер предоставляет {{ХОСТИНГ_РК}}. За границу данные из формы сайт не отправляет. Исключение: когда владелец отвечает вам через Telegram или почту, ответ и ваш контакт проходят через этот сервис, а его серверы могут быть за пределами Казахстана.

Другим лицам данные передаются только в случаях, когда этого требует закон.

### 6. Сколько храним

Заявка удаляется автоматически через 12 месяцев после отправки. Если попросите раньше, удалим раньше.

Из резервных копий она исчезает ещё в течение 30 дней.

Если дело дошло до заказа, договор и расчётные документы хранятся отдельно: столько, сколько требуют договор и закон.

Переписка в мессенджере или почте удаляется по вашей просьбе, если её хранение не требуется по закону.

### 7. Cookie и память браузера

Сайт запоминает только ваш выбор в окне о cookie. Статистики посещений и рекламных трекеров сейчас нет.

Если статистика появится, она будет включаться только с вашего разрешения, а эта политика обновится заранее.

### 8. Ваши права

Вы можете узнать, есть ли у нас ваши данные, какие, откуда, зачем и на какой срок. Ответим в течение трёх рабочих дней.

Вы можете попросить исправить или дополнить данные, заблокировать их или удалить. Если для этого нужны подтверждающие документы, приложите их. Изменения и удаление делаем в течение одного рабочего дня.

Вы можете отозвать согласие. Мы прекратим обработку в течение пятнадцати рабочих дней или объясним, почему закон обязывает данные сохранить. Обычно удаляем сразу.

Напишите на {{КОНТАКТ}}. Мы можем уточнить, что заявка действительно ваша. Обращаться и знакомиться со своими данными можно бесплатно.

Если считаете, что права нарушены, вы можете обратиться в уполномоченный орган по защите персональных данных или в суд.

### 9. Если данные утекут

Мы сообщим о нарушении в уполномоченный орган в течение одного рабочего дня с момента обнаружения и примем меры. Уведомление людям направляется в порядке, установленном законом. Если у нас есть ваш контакт, напишем вам и сами.

### 10. Изменения

Актуальная редакция всегда на этой странице. Редакция от {{ДАТА_РЕДАКЦИИ}}.

Основной закон: Закон Республики Казахстан «О персональных данных и их защите» от 21 мая 2013 года № 94-V.

---

## EN

Title: Privacy policy

Lead: In short: what data the site owner gets, why, where it is kept and how to delete it.

### 1. Who is responsible for your data

The operator and owner of the personal data database is {{ФИО}}, individual identification number (IIN) {{ИИН}}, a self-employed developer from Kazakhstan.

For questions about your data, write to {{КОНТАКТ}}.

### 2. What data the site receives

From the request form: what you need, your first and last name, a contact to reply to (Telegram, phone or email) and the task description. The page language, date, time and consent version are saved with them.

Please keep the description to the task. We do not need ID documents, card numbers, health information or other people’s data.

If you message on Telegram yourself, the owner sees your name, username and whatever you send.

To stop spam, the site does not store your IP address. It stores a code calculated from it (HMAC) and the number of submissions. The code lives for about an hour, and no longer than a day on a quiet site.

Presses of the “Order” button are counted only as a number and a date.

The hosting provider keeps its own technical logs, which may include your IP address and browser details.

### 3. Why and on what basis

To reply to you, discuss an order and protect the form from spam. We send no advertising or newsletters, and we do not sell or publish your data.

The basis is your consent, given with the checkbox in the form. Without it the form will not be sent, but you can message on Telegram.

### 4. Where the data is kept

**Option A (now).** Requests are stored in a Neon database, and the site runs on Vercel hosting (USA). Both are outside Kazakhstan. A copy of the request (name, contact and up to 1,000 characters of the description) reaches the owner on Telegram.

**Option B (for launch).** Requests and backups are stored on a server in Kazakhstan ({{ХОСТИНГ_РК}}). Backups are encrypted. The owner gets only a Telegram message saying a request has arrived, with no name, contact or text.

Only the owner can see requests, signing in with a password and a second code.

### 5. Who receives the data and what leaves the country

**Option A (now).** The data is processed by Vercel (hosting), Neon (database) and Telegram (notification to the owner). This is a cross-border transfer: the servers are outside Kazakhstan, including in the USA. You consent to it in the form.

**Option B (for launch).** The server is provided by {{ХОСТИНГ_РК}}. The site does not send form data abroad. The exception: when the owner replies to you by Telegram or email, the reply and your contact pass through that service, whose servers may be outside Kazakhstan.

Data is passed to others only where the law requires it.

### 6. How long we keep it

A request is deleted automatically 12 months after you send it. If you ask earlier, we delete it earlier.

It disappears from backups within a further 30 days.

If the request becomes an order, the contract and payment documents are kept separately, for as long as the contract and the law require.

Messages in a messenger or email are deleted at your request, unless the law requires us to keep them.

### 7. Cookies and browser storage

The site remembers only your choice in the cookie window. There are currently no visit statistics and no advertising trackers.

If statistics are added, they will run only with your permission, and this policy will be updated first.

### 8. Your rights

You can find out whether we hold your data, which data, where it came from, why and for how long. We reply within three working days.

You can ask us to correct or complete your data, block it or delete it. If supporting documents are needed, attach them. We make changes and deletions within one working day.

You can withdraw your consent. We stop processing within fifteen working days or explain why the law requires us to keep the data. Usually we delete it straight away.

Write to {{КОНТАКТ}}. We may check that the request is really yours. Asking and seeing your data is free.

If you believe your rights have been breached, you can complain to the authorised personal data protection body or go to court.

### 9. If data leaks

We notify the authorised body within one working day of discovering the breach and take action. People are notified in the way set by law. If we have your contact, we will also write to you ourselves.

### 10. Changes

The current version is always on this page. Version dated {{ДАТА_РЕДАКЦИИ}}.

Main law: Law of the Republic of Kazakhstan “On Personal Data and Their Protection” of 21 May 2013 No. 94-V.
