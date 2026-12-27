use iced::widget::{button, column, progress_bar, row, space, text};
use iced::{Alignment, Border, Color, Fill, FillPortion};

use crate::model::{Project, ProjectDetails, date, label, moment};
use crate::ui::{self, El, Kind};
use crate::{App, Message, remote};

pub fn view(app: &App) -> El<'_> {
    crate::page(ui::title("Проекты", "Этапы и работа в GitHub"), remote(&app.projects, |list| data(app, list)))
}

fn data<'a>(app: &'a App, list: &'a [Project]) -> El<'a> {
    if list.is_empty() {
        return ui::blank("Проектов пока нет", "Новый проект создаётся в кабинете на сайте");
    }
    let left = column(list.iter().map(|p| item(app, p))).spacing(12).width(FillPortion(2));
    let right = iced::widget::container(remote(&app.project, details)).width(FillPortion(3));
    row![left, right].spacing(20).into()
}

fn color(status: &str) -> Color {
    match status {
        "active" => ui::BLUE,
        "paused" => ui::WARN,
        "done" => Color::WHITE,
        _ => ui::BLUE_TEXT,
    }
}

fn item<'a>(app: &'a App, p: &'a Project) -> El<'a> {
    let current = app.project_id.as_ref() == Some(&p.id);
    let mut body = column![row![ui::head(&p.name).width(Fill), ui::badge(label(&p.status), color(&p.status))].spacing(10)].spacing(12);
    if p.stages_total > 0 {
        let bar = progress_bar(0.0..=p.stages_total as f32, p.stages_done as f32).girth(6).style(|_: &iced::Theme| progress_bar::Style {
            background: Color { a: 0.12, ..Color::WHITE }.into(),
            bar: ui::BLUE_HI.into(),
            border: Border { radius: 9.into(), ..Border::default() },
        });
        let stage = p.current_stage.as_deref().unwrap_or("все этапы сделаны");
        body = body.push(bar).push(ui::small(format!("{} из {} · {stage}", p.stages_done, p.stages_total)));
    }
    if p.activity.iter().any(|n| *n > 0) {
        body = body.push(ui::squares(p.activity.clone(), 7.0, 28.0));
    }
    let inner = button(body).padding(18).width(Fill).style(ui::styled(Kind::Row)).on_press(Message::OpenProject(p.id.clone()));
    ui::card(inner).padding(4).current(current).into()
}

fn details(d: &ProjectDetails) -> El<'_> {
    let p = &d.project;
    let mut about = column![text(&p.name).size(30).font(ui::BOLD).line_height(1.15)].spacing(10);
    if !p.description.is_empty() {
        about = about.push(text(&p.description).size(16).color(ui::INK2).line_height(1.5));
    }
    let mut facts = row![ui::badge(label(&p.status), color(&p.status))].spacing(12).align_y(Alignment::Center);
    if let Some(due) = p.due_at {
        facts = facts.push(ui::small(format!("срок {}", date(due))));
    }
    if let Some(repo) = &p.repo {
        facts = facts.push(ui::btn("GitHub", Kind::Quiet, Message::Link(format!("https://github.com/{repo}"))));
    }
    about = about.push(facts);

    let mut stages = column![ui::head("Этапы"), ui::small("Нажмите на этап, чтобы сменить статус")].spacing(8);
    for s in &d.stages {
        // Впереди → делаю → сделано → снова впереди.
        let (icon, tint, next, word) = match s.status.as_str() {
            "done" => ("check", ui::BLUE_TEXT, "todo", "Сделано"),
            "doing" => ("half", Color::WHITE, "done", "Делаю"),
            _ => ("circle", ui::INK3, "doing", "Впереди"),
        };
        let line = row![ui::icon(icon, 20.0, tint), text(&s.title).size(15).width(Fill), ui::small(word)].spacing(12).align_y(Alignment::Center);
        stages = stages.push(button(line).width(Fill).padding([11, 12]).style(ui::styled(Kind::Row)).on_press(Message::SetStage(s.id.clone(), next)));
    }
    if d.stages.is_empty() {
        stages = stages.push(ui::note("Этапов пока нет", ui::INK2));
    }

    let mut all = column![ui::card(about), ui::card(stages)].spacing(18);
    if !d.commits.is_empty() {
        let mut commits = column![ui::head("Последние изменения"), space().height(4)].spacing(4);
        for c in d.commits.iter().take(12) {
            let first = c.message.lines().next().unwrap_or_default();
            let line = column![text(first).size(15), ui::small(format!("{} · {}", c.author, moment(c.committed_at))).size(13)].spacing(3);
            commits = commits.push(button(line).width(Fill).padding([10, 12]).style(ui::styled(Kind::Row)).on_press(Message::Link(c.url.clone())));
        }
        all = all.push(ui::card(commits));
    }
    all.into()
}
