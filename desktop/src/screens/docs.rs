use iced::widget::{column, row, text};
use iced::{Alignment, Fill};

use crate::model::{DOC_CATEGORIES, Doc, almaty, date, label, size};
use crate::ui::{self, El, Kind};
use crate::{App, Message, remote};

pub fn view(app: &App) -> El<'_> {
    crate::page(ui::title("Документы", "Хранятся на сайте в зашифрованном виде"), remote(&app.docs, |docs| data(app, docs)))
}

/// Имя для сохранения: без разделителей пути и с расширением по типу файла.
pub fn file_name(doc: &Doc) -> String {
    let ext = match doc.mime.as_str() {
        "application/pdf" => ".pdf",
        "image/png" => ".png",
        "image/jpeg" => ".jpg",
        _ => "",
    };
    let name: String = doc.name.chars().map(|c| if c.is_control() || "/\\:*?\"<>|".contains(c) { '_' } else { c }).collect();
    let lower = name.to_lowercase();
    if lower.ends_with(ext) || (ext == ".jpg" && lower.ends_with(".jpeg")) { name } else { name + ext }
}

fn data<'a>(app: &'a App, docs: &'a [Doc]) -> El<'a> {
    let mut upload = row![ui::small("Новый файл:")].spacing(8).align_y(Alignment::Center);
    for (code, name) in DOC_CATEGORIES {
        upload = upload.push(ui::btn(name, if app.doc_category == code { Kind::Current } else { Kind::Quiet }, Message::DocCategory(code)));
    }
    upload = upload.push(ui::btn("Загрузить", Kind::Primary, Message::Upload));

    let query = app.doc_query.trim().to_lowercase();
    let shown: Vec<_> = docs.iter().filter(|d| d.name.to_lowercase().contains(&query)).collect();
    let list: El<'a> = if shown.is_empty() {
        ui::blank(if docs.is_empty() { "Документов пока нет" } else { "Ничего не нашлось" }, "Подходят PDF, PNG и JPG до 4 МБ")
    } else {
        ui::card(column(shown.into_iter().map(|d| item(app, d))).spacing(8)).padding(14).into()
    };
    column![upload.wrap().vertical_spacing(10), ui::field("Найти по названию", &app.doc_query).on_input(Message::DocQuery), list].spacing(18).into()
}

fn item<'a>(app: &'a App, doc: &'a Doc) -> El<'a> {
    if let Some((id, name)) = &app.renaming
        && *id == doc.id
    {
        return ui::inset(
            row![
                ui::field("Название", name).on_input(Message::RenameTo).on_submit(Message::Rename),
                ui::btn("Сохранить", Kind::Primary, Message::Rename),
                ui::btn("Отмена", Kind::Quiet, Message::CancelRename),
            ]
            .spacing(8)
            .align_y(Alignment::Center),
        )
        .into();
    }
    let about = format!("{} · {} · {}", label(&doc.category), size(doc.size), date(almaty(doc.created_at).date_naive()));
    ui::inset(
        row![
            ui::icon("docs", 22.0, ui::BLUE_TEXT),
            column![text(&doc.name).size(16).wrapping(text::Wrapping::WordOrGlyph), ui::small(about).size(13)].spacing(3).width(Fill),
            ui::btn("Скачать", Kind::Quiet, Message::SaveDoc(doc.clone())),
            ui::btn("Переименовать", Kind::Quiet, Message::StartRename(doc.id.clone(), doc.name.clone())),
            ui::confirm(app.confirm.as_deref(), &doc.id, "Удалить", Message::DeleteDoc(doc.id.clone())),
        ]
        .spacing(10)
        .align_y(Alignment::Center),
    )
    .into()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saved_name_is_safe() {
        let doc = |name: &str, mime: &str| Doc { id: String::new(), name: name.into(), category: "other".into(), mime: mime.into(), size: 1, created_at: Default::default() };
        assert_eq!(file_name(&doc("Договор 12/3", "application/pdf")), "Договор 12_3.pdf");
        assert_eq!(file_name(&doc("../../.bashrc", "application/pdf")), ".._.._.bashrc.pdf");
        assert_eq!(file_name(&doc("Скан.PDF", "application/pdf")), "Скан.PDF");
        assert_eq!(file_name(&doc("фото.jpeg", "image/jpeg")), "фото.jpeg");
    }
}
