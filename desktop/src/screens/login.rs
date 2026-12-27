use iced::widget::{column, container, row, space, text};
use iced::{Alignment, Fill, Padding};

use crate::ui::{self, El, Kind};
use crate::{Login, Message};

pub const CODE: &str = "login-code";

pub fn view(login: &Login) -> El<'_> {
    let step: El<'_> = if login.need_code {
        column![
            ui::small("Код из приложения на телефоне или резервный код"),
            ui::field("000000", &login.code).id(CODE).size(22).on_input(Message::Code).on_submit(Message::SubmitCode),
            row![
                ui::btn(if login.busy { "Проверяю…" } else { "Войти" }, Kind::Primary, (!login.busy).then_some(Message::SubmitCode)),
                ui::btn("Назад", Kind::Quiet, Message::BackToPassword),
            ]
            .spacing(10),
        ]
        .spacing(14)
        .into()
    } else {
        column![
            labeled("Адрес сайта", ui::field("https://example.com", &login.site).on_input(Message::Site).on_submit(Message::SubmitPassword).into()),
            labeled("Почта", ui::field("name@example.com", &login.email).on_input(Message::Email).on_submit(Message::SubmitPassword).into()),
            labeled("Пароль", ui::field("", &login.password).secure(true).on_input(Message::Password).on_submit(Message::SubmitPassword).into()),
            space().height(4),
            ui::btn(if login.busy { "Вхожу…" } else { "Дальше" }, Kind::Primary, (!login.busy).then_some(Message::SubmitPassword)),
        ]
        .spacing(14)
        .into()
    };
    let mut body = column![text("DEPLOY").size(52).font(ui::BOLD), ui::small("Кабинет. Почта и пароль те же, что на сайте"), space().height(8), step].spacing(10).width(Fill);
    if let Some(e) = &login.error {
        body = body.push(ui::note(e.as_str(), ui::DANGER));
    }
    container(ui::card(body).padding(Padding::from([32, 34])).max_width(440.0)).center_x(Fill).center_y(Fill).align_y(Alignment::Center).into()
}

fn labeled<'a>(label: &'a str, input: El<'a>) -> El<'a> {
    column![ui::small(label), input].spacing(6).into()
}
