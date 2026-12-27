use std::collections::HashSet;

use iced::widget::{button, column, container, image, markdown, row, space, text};
use iced::{Alignment, Fill, Theme};

use crate::model::{Found, Page};
use crate::ui::{self, El, Kind};
use crate::{App, Message, remote};

pub fn view(app: &App) -> El<'_> {
    let list: El<'_> = match &app.found {
        Some(found) if found.is_empty() => ui::note("Ничего не нашлось", ui::INK2),
        Some(found) => column(found.iter().map(|f| result(app, f))).spacing(4).into(),
        None => remote(&app.pages, |pages| tree(app, pages)),
    };
    let left = ui::card(
        column![
            row![
                ui::field("Поиск, Enter", &app.kb_query).on_input(Message::KbQuery).on_submit(Message::Search),
                ui::btn("Найти", Kind::Quiet, (!app.kb_query.trim().is_empty()).then_some(Message::Search)),
            ]
            .spacing(8)
            .align_y(Alignment::Center),
            ui::scroll(container(list).padding(iced::Padding::ZERO.right(12))).height(Fill),
        ]
        .spacing(14),
    )
    .padding(16)
    .width(330)
    .height(Fill);

    let right = ui::card(ui::scroll(container(article(app)).padding(iced::Padding::ZERO.right(18))).height(Fill).width(Fill)).padding(28).width(Fill).height(Fill);
    column![ui::title("База знаний", "Чтение и поиск. Править страницы удобнее на сайте"), row![left, right].spacing(20).height(Fill)]
        .spacing(24)
        .padding(iced::Padding { top: 14.0, right: 22.0, bottom: 28.0, left: crate::EDGE })
        .into()
}

/// Дерево плоским списком: (страница, глубина, есть ли дети). Скрыты ветки, которые не раскрыты.
pub fn visible<'a>(pages: &'a [Page], expanded: &HashSet<String>) -> Vec<(&'a Page, usize, bool)> {
    fn walk<'a>(pages: &'a [Page], parent: Option<&str>, depth: usize, expanded: &HashSet<String>, out: &mut Vec<(&'a Page, usize, bool)>) {
        for p in pages.iter().filter(|p| p.parent_id.as_deref() == parent) {
            out.push((p, depth, pages.iter().any(|c| c.parent_id.as_ref() == Some(&p.id))));
            // Глубина ограничена: битые данные с кругом в родителях не должны повесить окно.
            if expanded.contains(&p.id) && depth < 32 {
                walk(pages, Some(&p.id), depth + 1, expanded, out);
            }
        }
    }
    let mut out = Vec::new();
    walk(pages, None, 0, expanded, &mut out);
    out
}

fn tree<'a>(app: &'a App, pages: &'a [Page]) -> El<'a> {
    if pages.is_empty() {
        return ui::note("Страниц пока нет", ui::INK2);
    }
    column(visible(pages, &app.expanded).into_iter().map(|(p, depth, children)| {
        let current = app.open_page.as_ref().is_some_and(|o| o.id == p.id);
        let folder = p.kind == "folder";
        let icon = match p.kind.as_str() {
            "folder" => "folder",
            "secret" => "secret",
            _ => "docs",
        };
        let open = if folder { Message::Toggle(p.id.clone()) } else { Message::OpenPage(p.id.clone(), p.title.clone(), p.kind.clone()) };
        let arrow: El<'a> = if children {
            let name = if app.expanded.contains(&p.id) { "down" } else { "right" };
            button(ui::icon(name, 16.0, ui::INK2)).padding(8).style(ui::styled(Kind::Row)).on_press(Message::Toggle(p.id.clone())).into()
        } else {
            space().width(32).into()
        };
        let label = row![ui::icon(icon, 17.0, if folder { ui::BLUE_TEXT } else { ui::INK2 }), text(name(&p.title)).size(15).width(Fill).wrapping(text::Wrapping::WordOrGlyph)]
            .spacing(10)
            .align_y(Alignment::Center);
        row![
            space().width(depth as f32 * 14.0),
            arrow,
            button(label).width(Fill).padding([9, 10]).style(ui::styled(if current { Kind::Current } else { Kind::Row })).on_press(open)
        ]
        .align_y(Alignment::Center)
        .into()
    }))
    .spacing(2)
    .into()
}

fn name(title: &str) -> &str {
    if title.trim().is_empty() { "Без названия" } else { title }
}

fn result<'a>(app: &'a App, f: &'a Found) -> El<'a> {
    let current = app.open_page.as_ref().is_some_and(|o| o.id == f.id);
    // ⟦ и ⟧ отмечают найденные слова.
    let snippet = f.snippet.replace(['⟦', '⟧'], "");
    button(column![text(name(&f.title)).size(15).font(ui::BOLD), text(snippet).size(13).color(if current { iced::Color::WHITE } else { ui::INK2 })].spacing(4))
        .width(Fill)
        .padding([10, 12])
        .style(ui::styled(if current { Kind::Current } else { Kind::Row }))
        .on_press(Message::OpenPage(f.id.clone(), f.title.clone(), f.kind.clone()))
        .into()
}

fn article(app: &App) -> El<'_> {
    let Some(page) = &app.open_page else { return ui::note("Выберите страницу слева", ui::INK2) };
    let link = format!("/dashboard/knowledge?page={}", page.id);
    let head = row![text(name(&page.title)).size(34).font(ui::BOLD).line_height(1.15).width(Fill), ui::btn("Править на сайте", Kind::Quiet, Message::Link(link))].spacing(16);
    let body: El<'_> = match page.kind.as_str() {
        "secret" => ui::note("Это запись сейфа. Она открывается своим паролем только на сайте", ui::INK2),
        "folder" => ui::note("Это папка", ui::INK2),
        _ => remote(&page.body, |content| {
            if content.items().is_empty() {
                return ui::note("Страница пустая", ui::INK2);
            }
            let style = markdown::Style { font: ui::FONT, link_color: ui::BLUE_TEXT, ..markdown::Style::from(&ui::theme()) };
            markdown::view_with(content.items(), markdown::Settings::with_text_size(16, style), &Viewer { app })
        }),
    };
    column![head, body].spacing(22).into()
}

/// Картинка с подписью приходит с сайта куском HTML, а не разметкой: переводим её в `![](адрес)` и строку подписи.
pub fn figures(markdown: &str) -> String {
    let line = |l: &str| -> Option<String> {
        let (src, rest) = l.strip_prefix("<figure><img src=\"")?.split_once('"')?;
        let caption = rest.split_once("<figcaption>").and_then(|(_, r)| r.split_once("</figcaption>")).map_or("", |(c, _)| c);
        Some(format!("![{caption}]({src})\n\n{caption}"))
    };
    markdown.lines().map(|l| line(l).unwrap_or_else(|| l.to_owned())).collect::<Vec<_>>().join("\n")
}

struct Viewer<'a> {
    app: &'a App,
}

impl<'a> markdown::Viewer<'a, Message, Theme, iced::Renderer> for Viewer<'a> {
    fn on_link_click(url: markdown::Uri) -> Message {
        Message::Link(url)
    }

    fn heading(&self, settings: markdown::Settings, level: &'a markdown::HeadingLevel, text: &'a markdown::Text, index: usize) -> El<'a> {
        let style = markdown::Style { font: ui::BOLD, ..settings.style };
        markdown::heading(markdown::Settings { style, ..settings }, level, text, index, Self::on_link_click)
    }

    fn image(&self, _: markdown::Settings, url: &'a markdown::Uri, _: &'a str, _: &markdown::Text) -> El<'a> {
        match self.app.images.get(url) {
            Some(handle) => image(handle.clone()).border_radius(16).into(),
            None => {
                button(ui::icon_line("docs", "Картинка: открыть в браузере", ui::BLUE_TEXT)).style(ui::styled(Kind::Quiet)).padding(14).on_press(Message::Link(url.clone())).into()
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn captioned_image() {
        let html = r#"<figure><img src="/api/kb/images/a/b.webp"><figcaption>Схема</figcaption></figure>"#;
        assert_eq!(figures(&format!("до\n{html}\nпосле")), "до\n![Схема](/api/kb/images/a/b.webp)\n\nСхема\nпосле");
        assert_eq!(figures("<b>x</b>"), "<b>x</b>");
    }

    #[test]
    fn tree_opens_by_branch() {
        let page =
            |id: &str, parent: Option<&str>| Page { id: id.into(), parent_id: parent.map(Into::into), title: id.into(), kind: "page".into(), updated_at: Default::default() };
        let pages = [page("a", None), page("a1", Some("a")), page("a2", Some("a1")), page("b", None)];
        let ids = |open: &[&str]| {
            visible(&pages, &open.iter().map(|s| s.to_string()).collect()).iter().map(|(p, d, c)| format!("{}{d}{}", p.id, if *c { "+" } else { "" })).collect::<Vec<_>>()
        };
        assert_eq!(ids(&[]), ["a0+", "b0"]);
        assert_eq!(ids(&["a"]), ["a0+", "a11+", "b0"]);
        assert_eq!(ids(&["a", "a1"]), ["a0+", "a11+", "a22", "b0"]);
        assert_eq!(ids(&["a1"]), ["a0+", "b0"]);
    }
}
