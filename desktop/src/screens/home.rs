use chrono::Timelike;
use iced::widget::{button, column, row, space, text};
use iced::{Alignment, Fill, FillPortion};

use crate::model::{self, Home, plural};
use crate::ui::{self, El, Kind};
use crate::{App, Message, Tab, remote};

/// Высота первого ряда: карточки в нём равны.
const ROW: f32 = 244.0;

fn greeting(hour: u32) -> &'static str {
    match hour {
        0..5 => "Доброй ночи",
        5..12 => "Доброе утро",
        12..18 => "Добрый день",
        _ => "Добрый вечер",
    }
}

pub fn view(app: &App) -> El<'_> {
    let now = model::almaty(chrono::Utc::now());
    let hero = ui::hero(column![text(model::date_long(now.date_naive())).size(15), text(greeting(now.hour())).size(50).font(ui::BOLD).line_height(1.1)].spacing(6));
    crate::page(hero, remote(&app.home, |h| data(app, h)))
}

fn data<'a>(app: &'a App, h: &'a Home) -> El<'a> {
    let month = h.clicks.counts.len().saturating_sub(30);
    let last: Vec<u32> = h.clicks.counts[month..].to_vec();
    let (sum, before) = (last.iter().sum::<u32>(), h.clicks.counts[..month].iter().sum::<u32>());
    let from = h.clicks.days.get(month).map(|d| model::date(*d)).unwrap_or_default();
    let clicks = ui::card(
        column![
            row![
                column![ui::head("Клики по «Заказать»"), ui::small(format!("за 30 дней, до этого {before}"))].spacing(4).width(Fill),
                text(sum).size(44).font(ui::BOLD).line_height(1.0),
            ],
            ui::squares(last, 9.0, 90.0),
            row![ui::small(from).size(12), space::horizontal(), ui::small("сегодня").size(12)],
        ]
        .spacing(16),
    )
    .width(FillPortion(5))
    .height(ROW);

    let word = plural(h.new_leads as usize, "новая заявка", "новые заявки", "новых заявок");
    let leads = ui::card(
        column![
            ui::head("Заявки"),
            text(h.new_leads).size(64).font(ui::BOLD).line_height(1.0),
            ui::small(word),
            space().height(6),
            ui::btn("Открыть", if h.new_leads > 0 { Kind::Primary } else { Kind::Quiet }, Message::Open(Tab::Leads)),
        ]
        .spacing(10),
    )
    .width(FillPortion(2))
    .height(ROW);

    let mut notes = column![].spacing(2);
    for p in &h.notes {
        notes = notes.push(line(p.title.as_str(), model::date(model::almaty(p.updated_at).date_naive()), Message::OpenPage(p.id.clone(), p.title.clone(), p.kind.clone())));
    }
    let mut docs = column![].spacing(2);
    for d in &h.docs {
        docs = docs.push(line(d.name.as_str(), model::label(&d.category).to_owned(), Message::Open(Tab::Docs)));
    }
    // Обе карточки одной высоты: по самому длинному списку.
    let lists = 84.0 + 40.0 * h.notes.len().max(h.docs.len()).max(1) as f32;
    let list = |title: &'a str, total: usize, body: iced::widget::Column<'a, Message>, empty: &'a str| {
        let body: El<'a> = if total == 0 { ui::note(empty, ui::INK2) } else { body.into() };
        ui::card(column![row![ui::head(title), space::horizontal(), ui::small(total.to_string())].align_y(Alignment::Center), body].spacing(12)).width(FillPortion(1)).height(lists)
    };

    let (state, color) = match h.bot.state.as_str() {
        "connected" => ("на связи", ui::BLUE_TEXT),
        "lost" => ("нет связи", ui::WARN),
        _ => ("выключен", ui::INK3),
    };
    let mut inbox = column![
        row![ui::head("Входящие"), space::horizontal(), ui::small("бот"), ui::badge(state, color)].spacing(10).align_y(Alignment::Center),
        row![
            ui::field("Записать мысль", &app.note).on_input(Message::Note).on_submit(Message::SendNote),
            ui::btn("Записать", Kind::Primary, (!app.note.trim().is_empty()).then_some(Message::SendNote)),
        ]
        .spacing(10)
        .align_y(Alignment::Center),
    ]
    .spacing(12);
    if app.note_sent {
        inbox = inbox.push(ui::small("Записано во «Входящие»").color(ui::BLUE_TEXT));
    }
    for note in &h.inbox {
        inbox = inbox.push(ui::inset(text(note).size(15)));
    }

    column![
        row![clicks, leads].spacing(20),
        row![list("Заметки", h.notes_total, notes, "Страниц пока нет"), list("Документы", h.docs_total, docs, "Документов пока нет")].spacing(20),
        ui::card(inbox),
    ]
    .spacing(24)
    .into()
}

fn line<'a>(label: &'a str, side: String, message: Message) -> El<'a> {
    let label = text(if label.is_empty() { "Без названия" } else { label }).size(15).width(Fill).wrapping(text::Wrapping::WordOrGlyph);
    button(row![label, ui::small(side)].spacing(12)).width(Fill).padding([10, 12]).style(ui::styled(Kind::Row)).on_press(message).into()
}
