use iced::widget::{button, canvas::Canvas, column, container, image, row, slider, space, text};
use iced::{Alignment, Color, ContentFit, Fill};

use crate::model::{Music, Track, clock, plural};
use crate::ui::{self, El, Kind};
use crate::{App, Message, remote};

pub fn view(app: &App) -> El<'_> {
    crate::page(ui::title("Музыка", "Треки с сайта. Новые загружаются там же или через бота"), remote(&app.music, |m| data(app, m)))
}

fn data<'a>(app: &'a App, m: &'a Music) -> El<'a> {
    let chip = |name: &'a str, id: Option<String>| ui::btn(name, if app.playlist == id { Kind::Current } else { Kind::Quiet }, Message::Playlist(id));
    let mut chips = row![chip("Все треки", None)].spacing(8);
    for p in &m.playlists {
        chips = chips.push(chip(&p.name, Some(p.id.clone())));
    }
    let query = app.music_query.trim().to_lowercase();
    let list = app.playlist.as_ref().and_then(|id| m.playlists.iter().find(|p| p.id == *id));
    let base: Vec<&Track> = match list {
        // В плейлисте свой порядок.
        Some(p) => p.track_ids.iter().filter_map(|id| m.tracks.iter().find(|t| t.id == *id)).collect(),
        None => m.tracks.iter().collect(),
    };
    let shown: Vec<&Track> = base.into_iter().filter(|t| format!("{} {} {}", t.title, t.artist, t.album).to_lowercase().contains(&query)).collect();
    let queue: Vec<String> = shown.iter().map(|t| t.id.clone()).collect();
    let body: El<'a> = if shown.is_empty() {
        ui::blank(if m.tracks.is_empty() { "Музыки пока нет" } else { "Ничего не нашлось" }, "Файлы загружаются в кабинете на сайте или боту в Telegram")
    } else {
        let total = shown.iter().map(|t| t.duration).sum::<f32>() / 60.0;
        let about = format!("{} {} · {} мин", shown.len(), plural(shown.len(), "трек", "трека", "треков"), total.ceil());
        let rows = shown.into_iter().enumerate().map(|(i, t)| item(app, i + 1, t, &queue));
        ui::card(column![container(ui::small(about)).padding([6, 12]), column(rows).spacing(2)].spacing(8)).padding(14).into()
    };
    column![chips.wrap(), ui::field("Название или исполнитель", &app.music_query).on_input(Message::MusicQuery), body].spacing(18).into()
}

fn item<'a>(app: &'a App, n: usize, t: &'a Track, queue: &[String]) -> El<'a> {
    let current = app.now.track.as_ref().is_some_and(|now| now.id == t.id);
    let side = if current { Color::WHITE } else { ui::INK2 };
    let mark: El<'a> = if current { ui::icon(if app.audio.playing() { "pause" } else { "play" }, 18.0, Color::WHITE).into() } else { text(n).size(14).color(ui::INK3).into() };
    let line = row![
        container(mark).width(28).align_x(Alignment::Center),
        column![text(&t.title).size(16), text(if t.artist.is_empty() { "Без исполнителя" } else { &t.artist }).size(13).color(side)].spacing(2).width(Fill),
        text(clock(t.duration)).size(14).color(side),
    ]
    .spacing(14)
    .align_y(Alignment::Center);
    let message = if current && !app.now.loading && app.now.error.is_none() { Message::PlayPause } else { Message::Play(t.id.clone(), queue.to_vec()) };
    button(line).width(Fill).padding([10, 14]).style(ui::styled(if current { Kind::Current } else { Kind::Row })).on_press(message).into()
}

/// Плеер внизу окна, виден во всех разделах.
pub fn player(app: &App) -> El<'_> {
    let Some(track) = &app.now.track else { return space().into() };
    let position = app.audio.position().min(track.duration);
    let cover: El<'_> = match &app.now.cover {
        Some((id, handle)) if *id == track.id => image(handle.clone()).width(56).height(56).content_fit(ContentFit::Cover).border_radius(14).into(),
        _ => container(ui::icon("music", 24.0, Color::WHITE)).center(56).style(ui::cover).into(),
    };
    let status: El<'_> = match (&app.now.error, app.now.loading) {
        (Some(e), _) => text(e).size(13).color(ui::DANGER).into(),
        (None, true) => ui::small("Загружаю…").size(13).into(),
        (None, false) => ui::small(&track.artist).size(13).into(),
    };
    let wave =
        Canvas::new(ui::Wave { played: if track.duration > 0.0 { position / track.duration } else { 0.0 }, level: app.audio.level(), phase: app.now.phase }).width(Fill).height(44);
    let toggle = if app.audio.playing() { "pause" } else { "play" };
    container(
        ui::card(
            row![
                cover,
                column![text(&track.title).size(16).font(ui::BOLD).wrapping(text::Wrapping::WordOrGlyph), status].spacing(3).width(170),
                ui::icon_btn("prev", Kind::Quiet, Message::Skip(-1)),
                ui::icon_btn(toggle, Kind::Primary, (!app.now.loading && app.now.error.is_none()).then_some(Message::PlayPause)),
                ui::icon_btn("next", Kind::Quiet, Message::Skip(1)),
                ui::small(clock(position)).size(13),
                wave,
                ui::small(clock(track.duration)).size(13),
                slider(0.0..=1.0, app.volume, Message::Volume).step(0.01_f32).width(80).style(ui::slider_style),
            ]
            .spacing(14)
            .align_y(Alignment::Center),
        )
        .padding(14),
    )
    .padding(iced::Padding::ZERO.left(crate::EDGE).right(22))
    .into()
}
