//! Данные, которые отдаёт сайт (`/api/app/*`). Поля названы как в JSON.

use chrono::{DateTime, FixedOffset, NaiveDate, Utc};
use serde::Deserialize;

pub type Time = DateTime<Utc>;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Home {
    pub clicks: Clicks,
    pub new_leads: u32,
    pub docs: Vec<Doc>,
    pub docs_total: usize,
    pub notes: Vec<Page>,
    pub notes_total: usize,
    pub bot: Bot,
    pub inbox: Vec<String>,
}

/// Дни по возрастанию, последний — сегодня.
#[derive(Debug, Clone, Deserialize)]
pub struct Clicks {
    pub days: Vec<NaiveDate>,
    pub counts: Vec<u32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Bot {
    pub state: String,
    pub last_update_at: Option<Time>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Lead {
    pub id: String,
    pub kind: String,
    pub name: String,
    pub contact: String,
    pub task: String,
    pub status: String,
    pub created_at: Time,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Doc {
    pub id: String,
    pub name: String,
    pub category: String,
    pub mime: String,
    pub size: u64,
    pub created_at: Time,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Page {
    pub id: String,
    pub parent_id: Option<String>,
    pub title: String,
    pub kind: String,
    pub updated_at: Time,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Found {
    pub id: String,
    pub title: String,
    pub kind: String,
    pub snippet: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    pub name: String,
    pub description: String,
    pub status: String,
    pub repo: Option<String>,
    pub due_at: Option<NaiveDate>,
    #[serde(default)]
    pub stages_done: usize,
    #[serde(default)]
    pub stages_total: usize,
    pub current_stage: Option<String>,
    #[serde(default)]
    pub activity: Vec<u32>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Stage {
    pub id: String,
    pub title: String,
    pub status: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Commit {
    pub author: String,
    pub message: String,
    pub committed_at: Time,
    pub url: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ProjectDetails {
    pub project: Project,
    pub stages: Vec<Stage>,
    pub commits: Vec<Commit>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Track {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration: f32,
    pub cover: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Playlist {
    pub id: String,
    pub name: String,
    pub track_ids: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Music {
    pub tracks: Vec<Track>,
    pub playlists: Vec<Playlist>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Check {
    pub label: String,
    pub state: String,
    pub word: String,
    pub detail: String,
    pub percent: Option<f32>,
}

// ----- Подписи -----

pub const LEAD_STATUSES: [(&str, &str); 3] = [("new", "Новая"), ("in_progress", "В работе"), ("closed", "Закрыта")];
pub const DOC_CATEGORIES: [(&str, &str); 4] = [("certificate", "Сертификат"), ("contract", "Договор"), ("resume", "Резюме"), ("other", "Другое")];

/// Подпись для кода с сайта. Незнакомый код показываем как есть.
pub fn label(code: &str) -> &str {
    match code {
        "new" => "Новая",
        "in_progress" => "В работе",
        "closed" => "Закрыта",
        "site" => "Сайт",
        "bot" => "Бот",
        "miniapp" => "Mini App",
        "certificate" => "Сертификат",
        "contract" => "Договор",
        "resume" => "Резюме",
        "other" => "Другое",
        "idea" => "Идея",
        "active" => "В работе",
        "paused" => "На паузе",
        "done" => "Готов",
        c => c,
    }
}

const MONTHS: [&str; 12] = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const WEEKDAYS: [&str; 7] = ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"];

/// Время Алматы, как в кабинете: с марта 2024 года UTC+5 без перехода на летнее время.
pub fn almaty(t: Time) -> DateTime<FixedOffset> {
    t.with_timezone(&FixedOffset::east_opt(5 * 3600).expect("смещение в пределах суток"))
}

pub fn date(d: NaiveDate) -> String {
    use chrono::Datelike;
    format!("{} {}", d.day(), MONTHS[d.month0() as usize])
}

pub fn date_long(d: NaiveDate) -> String {
    use chrono::Datelike;
    format!("{}, {}", WEEKDAYS[d.weekday().num_days_from_monday() as usize], date(d))
}

pub fn moment(t: Time) -> String {
    let t = almaty(t);
    format!("{}, {}", date(t.date_naive()), t.format("%H:%M"))
}

pub fn size(bytes: u64) -> String {
    let kb = bytes as f64 / 1024.0;
    if kb < 1000.0 { format!("{} КБ", kb.round().max(1.0)) } else { format!("{:.1} МБ", kb / 1024.0).replace('.', ",") }
}

pub fn clock(seconds: f32) -> String {
    let s = seconds.max(0.0) as u32;
    format!("{}:{:02}", s / 60, s % 60)
}

/// «1 клик», «3 клика», «11 кликов».
pub fn plural<'a>(n: usize, one: &'a str, few: &'a str, many: &'a str) -> &'a str {
    match (n % 10, n % 100) {
        (1, h) if h != 11 => one,
        (2..=4, h) if !(12..=14).contains(&h) => few,
        _ => many,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn russian_labels() {
        let t: Time = "2026-12-26T20:05:00Z".parse().unwrap();
        assert_eq!(moment(t), "27 декабря, 01:05"); // полночь по Алматы, а не по UTC
        assert_eq!(date_long(almaty(t).date_naive()), "воскресенье, 27 декабря");
        assert_eq!([1, 3, 11, 21, 112].map(|n| plural(n, "клик", "клика", "кликов")), ["клик", "клика", "кликов", "клик", "кликов"]);
        assert_eq!((size(10), size(1536 * 1024)), ("1 КБ".into(), "1,5 МБ".into()));
        assert_eq!(clock(125.9), "2:05");
    }
}
