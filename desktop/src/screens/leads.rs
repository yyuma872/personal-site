use iced::widget::{column, row, space, text};
use iced::{Alignment, Fill};

use crate::model::{LEAD_STATUSES, Lead, label, moment};
use crate::ui::{self, El, Kind};
use crate::{App, Message, remote};

const CLOSED: &str = "closed-leads";

pub fn view(app: &App) -> El<'_> {
    crate::page(ui::title("Заявки", "С формы на сайте"), remote(&app.leads, |leads| data(app, leads)))
}

fn data<'a>(app: &'a App, leads: &'a [Lead]) -> El<'a> {
    let count = |s: &str| leads.iter().filter(|l| l.status == s).count();
    let chip = |name: String, filter| {
        let kind = if app.lead_filter == filter { Kind::Current } else { Kind::Quiet };
        iced::widget::button(text(name).size(14).font(ui::BOLD)).padding([10, 16]).style(ui::styled(kind)).on_press(Message::LeadFilter(filter))
    };
    let mut bar = row![chip(format!("Все {}", leads.len()), None)].spacing(8).align_y(Alignment::Center);
    for (code, name) in LEAD_STATUSES {
        bar = bar.push(chip(format!("{name} {}", count(code)), Some(code)));
    }
    bar = bar.push(space::horizontal());
    if count("closed") > 0 {
        bar = bar.push(ui::confirm(app.confirm.as_deref(), CLOSED, "Удалить закрытые", Message::DeleteClosed));
    }
    let mut list = column![bar].spacing(18);
    let mut shown = leads.iter().filter(|l| app.lead_filter.is_none_or(|f| f == l.status)).peekable();
    if shown.peek().is_none() {
        list = list.push(ui::blank("Здесь пусто", "Заявки с сайта появятся в этом списке"));
    }
    for lead in shown {
        list = list.push(item(app, lead));
    }
    list.into()
}

fn item<'a>(app: &'a App, lead: &'a Lead) -> El<'a> {
    let mut buttons = row![].spacing(8).align_y(Alignment::Center);
    for (code, name) in LEAD_STATUSES {
        let current = lead.status == code;
        buttons = buttons.push(ui::btn(name, if current { Kind::Current } else { Kind::Quiet }, Message::LeadStatus(lead.id.clone(), code)));
    }
    buttons = buttons.push(space::horizontal()).push(ui::confirm(app.confirm.as_deref(), &lead.id, "Удалить", Message::DeleteLead(lead.id.clone())));
    ui::card(
        column![
            row![column![ui::head(&lead.name), ui::small(moment(lead.created_at))].spacing(4).width(Fill), ui::badge(label(&lead.kind), ui::BLUE_TEXT),].spacing(12),
            text(&lead.task).size(16).line_height(1.5),
            row![text(&lead.contact).size(16).font(ui::BOLD).color(ui::BLUE_TEXT), ui::btn("Скопировать", Kind::Quiet, Message::Copy(lead.contact.clone()))]
                .spacing(14)
                .align_y(Alignment::Center),
            buttons,
        ]
        .spacing(16),
    )
    .into()
}
