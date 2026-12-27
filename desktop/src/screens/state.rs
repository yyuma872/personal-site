use iced::widget::{column, grid, progress_bar, row, text};
use iced::{Alignment, Border, Color, Fill};

use crate::model::Check;
use crate::ui::{self, El};
use crate::{App, remote};

pub fn view(app: &App) -> El<'_> {
    crate::page(ui::title("Состояние", "Проверки самого сайта"), remote(&app.checks, |checks| grid(checks.iter().map(item)).fluid(360).spacing(18).height(iced::Shrink).into()))
}

fn item(c: &Check) -> El<'_> {
    let color = match c.state.as_str() {
        "ok" => ui::BLUE_TEXT,
        "warn" => ui::WARN,
        "bad" => ui::DANGER,
        _ => ui::INK3,
    };
    let mut body = column![row![ui::head(&c.label).width(Fill), ui::badge(&c.word, color)].align_y(Alignment::Center)].spacing(14);
    if let Some(percent) = c.percent {
        body = body.push(progress_bar(0.0..=100.0, percent).girth(8).style(move |_: &iced::Theme| progress_bar::Style {
            background: Color { a: 0.12, ..Color::WHITE }.into(),
            bar: color.into(),
            border: Border { radius: 9.into(), ..Border::default() },
        }));
    }
    ui::card(body.push(text(&c.detail).size(14).color(ui::INK2).line_height(1.5))).height(142).into()
}
