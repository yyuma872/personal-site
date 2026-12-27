//! Кабинет DEPLOY на компьютере. Интерфейс целиком на Rust (iced), данные — через API сайта.
#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod api;
mod audio;
mod model;
mod screens;
mod ui;

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::time::Duration;

use iced::widget::{canvas::Canvas, column, container, image, markdown, row, space, stack, text};
use iced::{Alignment, Fill, Size, Subscription, Task, Theme, keyboard, window};

use api::{Client, Error, SignIn};
use model::*;
use ui::{El, Kind};

/// Данные раздела. При обновлении прежние остаются на экране.
pub struct Remote<T> {
    pub data: Option<T>,
    pub error: Option<String>,
}

impl<T> Default for Remote<T> {
    fn default() -> Self {
        Self { data: None, error: None }
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Tab {
    Home,
    Leads,
    Docs,
    Kb,
    Projects,
    Music,
    State,
}

const TABS: [(Tab, &str, &str); 7] = [
    (Tab::Home, "home", "Главная"),
    (Tab::Leads, "leads", "Заявки"),
    (Tab::Docs, "docs", "Документы"),
    (Tab::Kb, "notes", "База знаний"),
    (Tab::Projects, "projects", "Проекты"),
    (Tab::Music, "music", "Музыка"),
    (Tab::State, "state", "Состояние"),
];

#[derive(Default)]
pub struct Login {
    pub site: String,
    pub email: String,
    pub password: String,
    pub code: String,
    /// Пароль принят, ждём код.
    pub need_code: bool,
    pub busy: bool,
    pub error: Option<String>,
}

pub struct OpenPage {
    pub id: String,
    pub title: String,
    pub kind: String,
    pub body: Remote<markdown::Content>,
}

#[derive(Default)]
pub struct NowPlaying {
    pub track: Option<Track>,
    /// Очередь: список, из которого включили трек.
    pub queue: Vec<String>,
    pub loading: bool,
    pub error: Option<String>,
    pub cover: Option<(String, image::Handle)>,
    pub phase: f32,
}

pub struct App {
    client: Option<Client>,
    dir: PathBuf,
    login: Login,
    signed_in: bool,
    tab: Tab,
    /// Последняя неудача действия (не загрузки): строка над разделом.
    notice: Option<String>,
    /// Что удаляем: первое нажатие спрашивает, второе удаляет.
    confirm: Option<String>,

    home: Remote<Home>,
    note: String,
    note_sent: bool,
    leads: Remote<Vec<Lead>>,
    lead_filter: Option<&'static str>,
    docs: Remote<Vec<Doc>>,
    doc_query: String,
    doc_category: &'static str,
    renaming: Option<(String, String)>,
    pages: Remote<Vec<Page>>,
    expanded: HashSet<String>,
    kb_query: String,
    found: Option<Vec<Found>>,
    open_page: Option<OpenPage>,
    images: HashMap<String, image::Handle>,
    projects: Remote<Vec<Project>>,
    project: Remote<ProjectDetails>,
    project_id: Option<String>,
    music: Remote<Music>,
    music_query: String,
    playlist: Option<String>,
    now: NowPlaying,
    audio: audio::Audio,
    volume: f32,
    checks: Remote<Vec<Check>>,
}

type Answer<T> = api::Result<T>;

#[derive(Debug, Clone)]
pub enum Message {
    // Вход
    Site(String),
    Email(String),
    Password(String),
    Code(String),
    SubmitPassword,
    SubmitCode,
    BackToPassword,
    SignedIn(Answer<SignIn>),
    Verified(Answer<()>),
    SignOut,
    SignedOut,
    // Общее
    Open(Tab),
    Refresh,
    Key(keyboard::Event),
    Confirm(Option<String>),
    CloseNotice,
    Link(String),
    Copy(String),
    /// Действие закончилось: показать ошибку или перечитать раздел.
    Done(Tab, Answer<()>),
    // Главная
    GotHome(Answer<Home>),
    Note(String),
    SendNote,
    NoteSent(Answer<()>),
    // Заявки
    GotLeads(Answer<Vec<Lead>>),
    LeadFilter(Option<&'static str>),
    LeadStatus(String, &'static str),
    DeleteLead(String),
    DeleteClosed,
    // Документы
    GotDocs(Answer<Vec<Doc>>),
    DocQuery(String),
    DocCategory(&'static str),
    Upload,
    SaveDoc(Doc),
    StartRename(String, String),
    RenameTo(String),
    Rename,
    CancelRename,
    DeleteDoc(String),
    // База знаний
    GotPages(Answer<Vec<Page>>),
    Toggle(String),
    KbQuery(String),
    Search,
    GotFound(Answer<Vec<Found>>),
    OpenPage(String, String, String),
    GotPage(String, Answer<String>),
    GotImage(String, Answer<Vec<u8>>),
    // Проекты
    GotProjects(Answer<Vec<Project>>),
    OpenProject(String),
    GotProject(String, Answer<ProjectDetails>),
    SetStage(String, &'static str),
    StageSet(Answer<()>),
    // Музыка
    GotMusic(Answer<Music>),
    MusicQuery(String),
    Playlist(Option<String>),
    Play(String, Vec<String>),
    GotTrack(String, Answer<Vec<u8>>),
    GotCover(String, Answer<Vec<u8>>),
    PlayPause,
    Skip(i32),
    Seek(f32),
    Volume(f32),
    Tick,
    // Состояние
    GotState(Answer<Vec<Check>>),
}

impl App {
    fn new() -> (Self, Task<Message>) {
        Self::with_dir(api::config_dir())
    }

    fn with_dir(dir: PathBuf) -> (Self, Task<Message>) {
        let site = api::saved_site(&dir);
        let client = site.as_deref().and_then(|s| Client::new(s, dir.clone()).ok()).filter(Client::has_session);
        let app = App {
            signed_in: client.is_some(),
            client,
            dir,
            login: Login { site: site.unwrap_or_default(), ..Login::default() },
            tab: Tab::Home,
            notice: None,
            confirm: None,
            home: Remote::default(),
            note: String::new(),
            note_sent: false,
            leads: Remote::default(),
            lead_filter: None,
            docs: Remote::default(),
            doc_query: String::new(),
            doc_category: "other",
            renaming: None,
            pages: Remote::default(),
            expanded: HashSet::new(),
            kb_query: String::new(),
            found: None,
            open_page: None,
            images: HashMap::new(),
            projects: Remote::default(),
            project: Remote::default(),
            project_id: None,
            music: Remote::default(),
            music_query: String::new(),
            playlist: None,
            now: NowPlaying::default(),
            audio: audio::Audio::default(),
            volume: 0.8,
            checks: Remote::default(),
        };
        let task = if app.signed_in { app.load(Tab::Home) } else { Task::none() };
        (app, task)
    }

    /// Запрос к сайту в отдельном потоке: окно не замирает, пока сайт отвечает.
    fn call<T: Send + 'static>(&self, work: impl FnOnce(&Client) -> Answer<T> + Send + 'static, done: impl Fn(Answer<T>) -> Message + Send + 'static) -> Task<Message> {
        let Some(client) = self.client.clone() else { return Task::none() };
        Task::perform(async move { tokio::task::spawn_blocking(move || work(&client)).await.unwrap_or(Err(Error::Data)) }, done)
    }

    // shortcut: опроса по таймеру нет, данные берутся при открытии раздела и по F5. Постоянный опрос не давал бы
    // бесплатной базе Neon засыпать; уведомления о новых заявках и так присылает бот.
    fn load(&self, tab: Tab) -> Task<Message> {
        match tab {
            Tab::Home => self.call(Client::home, Message::GotHome),
            Tab::Leads => self.call(Client::leads, Message::GotLeads),
            Tab::Docs => self.call(Client::docs, Message::GotDocs),
            Tab::Kb => {
                let page = self.open_page.as_ref().filter(|p| p.kind == "page").map_or(Task::none(), |p| self.load_page(p.id.clone()));
                Task::batch([self.call(Client::pages, Message::GotPages), page])
            }
            Tab::Projects => {
                let details = self.project_id.clone().map_or(Task::none(), |id| self.load_project(id));
                Task::batch([self.call(Client::projects, Message::GotProjects), details])
            }
            Tab::Music => self.call(Client::music, Message::GotMusic),
            Tab::State => self.call(Client::state, Message::GotState),
        }
    }

    fn load_page(&self, id: String) -> Task<Message> {
        let key = id.clone();
        self.call(move |c| c.page_markdown(&id), move |r| Message::GotPage(key.clone(), r))
    }

    fn load_project(&self, id: String) -> Task<Message> {
        let key = id.clone();
        self.call(move |c| c.project(&id), move |r| Message::GotProject(key.clone(), r))
    }

    /// Действие и потом обновление раздела.
    fn act(&mut self, tab: Tab, work: impl FnOnce(&Client) -> Answer<()> + Send + 'static) -> Task<Message> {
        self.confirm = None;
        self.notice = None;
        self.call(work, move |r| Message::Done(tab, r))
    }

    /// Сессия кончилась или её закрыли с другого устройства: на экран входа, адрес и почта остаются.
    fn expired(&mut self) {
        self.audio.stop();
        let login = Login { site: self.client.as_ref().map(|c| c.site.clone()).unwrap_or_default(), email: std::mem::take(&mut self.login.email), ..Login::default() };
        // Чужие данные не должны мелькнуть у следующего вошедшего: собираем приложение заново.
        *self = App { login, client: None, signed_in: false, volume: self.volume, ..Self::with_dir(self.dir.clone()).0 };
    }

    fn put<T>(&mut self, slot: fn(&mut Self) -> &mut Remote<T>, answer: Answer<T>) {
        match answer {
            Ok(data) => *slot(self) = Remote { data: Some(data), error: None },
            Err(Error::Unauthorized) => {
                self.expired();
                self.login.error = Some("Вход закончился. Войдите ещё раз".into());
            }
            Err(e) => slot(self).error = Some(e.to_string()),
        }
    }

    fn play(&mut self, id: String, queue: Vec<String>) -> Task<Message> {
        let Some(track) = self.music.data.as_ref().and_then(|m| m.tracks.iter().find(|t| t.id == id)).cloned() else { return Task::none() };
        self.audio.stop();
        let cover = track.cover && self.now.cover.as_ref().is_none_or(|(c, _)| *c != id);
        self.now = NowPlaying { track: Some(track), queue, loading: true, cover: self.now.cover.take().filter(|(c, _)| *c == id), ..NowPlaying::default() };
        let (a, b, c, d) = (id.clone(), id.clone(), id.clone(), id);
        let sound = self.call(move |x| x.track_file(&a), move |r| Message::GotTrack(b.clone(), r));
        let picture = if cover { self.call(move |x| x.track_cover(&c), move |r| Message::GotCover(d.clone(), r)) } else { Task::none() };
        Task::batch([sound, picture])
    }

    fn skip(&mut self, step: i32) -> Task<Message> {
        let Some(track) = &self.now.track else { return Task::none() };
        let next = self.now.queue.iter().position(|id| *id == track.id).and_then(|i| self.now.queue.get(i.checked_add_signed(step as isize)?));
        match next.cloned() {
            Some(id) => {
                let queue = std::mem::take(&mut self.now.queue);
                self.play(id, queue)
            }
            None => Task::none(),
        }
    }

    fn update(&mut self, message: Message) -> Task<Message> {
        match message {
            Message::Site(v) => self.login.site = v,
            Message::Email(v) => self.login.email = v,
            Message::Password(v) => self.login.password = v,
            Message::Code(v) => self.login.code = v,
            Message::SubmitPassword => {
                if self.login.busy {
                    return Task::none();
                }
                match Client::new(&self.login.site, self.dir.clone()) {
                    Err(e) => self.login.error = Some(e.to_string()),
                    Ok(_) if self.login.email.trim().is_empty() || self.login.password.is_empty() => self.login.error = Some("Введите почту и пароль".into()),
                    Ok(client) => {
                        self.client = Some(client);
                        self.login.busy = true;
                        self.login.error = None;
                        let (email, password) = (self.login.email.clone(), self.login.password.clone());
                        return self.call(move |c| c.sign_in(&email, &password), Message::SignedIn);
                    }
                }
            }
            Message::SignedIn(answer) => {
                self.login.busy = false;
                match answer {
                    Ok(SignIn::NeedCode) => {
                        self.login.need_code = true;
                        self.login.password.clear();
                        return iced::widget::operation::focus(screens::login::CODE);
                    }
                    Ok(SignIn::NoSecondFactor) => self.login.error = Some("Сначала войдите в кабинет на сайте и настройте вход по коду".into()),
                    Err(Error::Unauthorized | Error::Status(400)) => self.login.error = Some("Неверная почта или пароль".into()),
                    Err(e) => self.login.error = Some(e.to_string()),
                }
            }
            Message::SubmitCode => {
                if self.login.busy || self.login.code.trim().is_empty() {
                    return Task::none();
                }
                self.login.busy = true;
                self.login.error = None;
                let code = self.login.code.clone();
                return self.call(move |c| c.verify(&code), Message::Verified);
            }
            Message::Verified(answer) => {
                self.login.busy = false;
                self.login.code.clear();
                match answer {
                    Ok(()) => {
                        self.login = Login { site: std::mem::take(&mut self.login.site), email: std::mem::take(&mut self.login.email), ..Login::default() };
                        self.signed_in = true;
                        self.tab = Tab::Home;
                        return self.load(Tab::Home);
                    }
                    Err(Error::Unauthorized | Error::Status(400)) => self.login.error = Some("Код не подошёл. Дождитесь нового и повторите".into()),
                    Err(e) => self.login.error = Some(e.to_string()),
                }
            }
            Message::BackToPassword => {
                self.login.need_code = false;
                self.login.code.clear();
                self.login.error = None;
            }
            Message::SignOut => {
                let task = self.call(Client::sign_out, |_| Message::SignedOut);
                self.expired();
                return task;
            }
            Message::SignedOut => {}

            Message::Open(tab) => {
                self.tab = tab;
                self.notice = None;
                self.confirm = None;
                // Прокрутка у разделов общая: новый открываем с начала.
                let top = iced::widget::operation::snap_to(PAGE, iced::widget::scrollable::RelativeOffset::START);
                return Task::batch([top, self.load(tab)]);
            }
            Message::Refresh => {
                self.notice = None;
                return self.load(self.tab);
            }
            Message::Key(keyboard::Event::KeyPressed { key, modifiers, .. }) if self.signed_in => {
                let refresh = match key.as_ref() {
                    keyboard::Key::Named(keyboard::key::Named::F5) => true,
                    keyboard::Key::Character("r" | "к") => modifiers.command(),
                    _ => false,
                };
                if refresh {
                    return self.load(self.tab);
                }
            }
            Message::Key(_) => {}
            Message::Confirm(what) => self.confirm = what,
            Message::CloseNotice => self.notice = None,
            Message::Link(url) => {
                // Ссылки внутри базы знаний бывают относительными: открываем их на сайте, в браузере.
                let url = if url.starts_with('/') && !url.starts_with("//") { self.client.as_ref().map(|c| format!("{}{url}", c.site)).unwrap_or_default() } else { url };
                if url.starts_with("https://") || url.starts_with("http://") {
                    let _ = open::that_detached(url);
                }
            }
            Message::Copy(value) => return iced::clipboard::write(value),
            Message::Done(tab, answer) => {
                match answer {
                    Err(Error::Unauthorized) => {
                        self.expired();
                        return Task::none();
                    }
                    Err(e) => self.notice = Some(e.to_string()),
                    Ok(()) => {}
                }
                return self.load(tab);
            }

            Message::GotHome(r) => self.put(|a| &mut a.home, r),
            Message::Note(v) => {
                self.note = v;
                self.note_sent = false;
            }
            Message::SendNote => {
                let text = self.note.trim().to_owned();
                if !text.is_empty() {
                    self.notice = None;
                    return self.call(move |c| c.add_note(&text), Message::NoteSent);
                }
            }
            Message::NoteSent(Ok(())) => {
                self.note.clear();
                self.note_sent = true;
                return self.load(Tab::Home);
            }
            // Текст остаётся в поле: его можно отправить ещё раз.
            Message::NoteSent(Err(e)) => self.notice = Some(e.to_string()),

            Message::GotLeads(r) => {
                if let (Ok(leads), Some(home)) = (&r, &mut self.home.data) {
                    home.new_leads = leads.iter().filter(|l| l.status == "new").count() as u32;
                }
                self.put(|a| &mut a.leads, r);
            }
            Message::LeadFilter(f) => self.lead_filter = f,
            Message::LeadStatus(id, status) => return self.act(Tab::Leads, move |c| c.set_lead(&id, status)),
            Message::DeleteLead(id) => return self.act(Tab::Leads, move |c| c.delete_lead(&id)),
            Message::DeleteClosed => return self.act(Tab::Leads, Client::delete_closed_leads),

            Message::GotDocs(r) => self.put(|a| &mut a.docs, r),
            Message::DocQuery(v) => self.doc_query = v,
            Message::DocCategory(c) => self.doc_category = c,
            Message::Upload => {
                let category = self.doc_category;
                let Some(client) = self.client.clone() else { return Task::none() };
                self.notice = None;
                return Task::perform(
                    async move {
                        let file = rfd::AsyncFileDialog::new().set_title("Загрузить документ").add_filter("PDF, PNG, JPG", &["pdf", "png", "jpg", "jpeg"]).pick_file().await?;
                        tokio::task::spawn_blocking(move || client.upload_doc(file.path(), category)).await.ok()
                    },
                    |r| Message::Done(Tab::Docs, r.unwrap_or(Ok(()))),
                );
            }
            Message::SaveDoc(doc) => {
                let Some(client) = self.client.clone() else { return Task::none() };
                self.notice = None;
                return Task::perform(
                    async move {
                        let file = rfd::AsyncFileDialog::new().set_title("Сохранить документ").set_file_name(screens::docs::file_name(&doc)).save_file().await?;
                        tokio::task::spawn_blocking(move || std::fs::write(file.path(), client.doc_file(&doc.id)?).map_err(|e| Error::File(e.to_string()))).await.ok()
                    },
                    |r| Message::Done(Tab::Docs, r.unwrap_or(Ok(()))),
                );
            }
            Message::StartRename(id, name) => self.renaming = Some((id, name)),
            Message::RenameTo(v) => {
                if let Some((_, name)) = &mut self.renaming {
                    *name = v;
                }
            }
            Message::CancelRename => self.renaming = None,
            Message::Rename => {
                if let Some((id, name)) = self.renaming.take_if(|(_, n)| !n.trim().is_empty()) {
                    return self.act(Tab::Docs, move |c| c.rename_doc(&id, name.trim()));
                }
            }
            Message::DeleteDoc(id) => return self.act(Tab::Docs, move |c| c.delete_doc(&id)),

            Message::GotPages(r) => self.put(|a| &mut a.pages, r),
            Message::Toggle(id) => {
                if !self.expanded.remove(&id) {
                    self.expanded.insert(id);
                }
            }
            Message::KbQuery(v) => {
                self.kb_query = v;
                if self.kb_query.trim().is_empty() {
                    self.found = None;
                }
            }
            Message::Search => {
                let q = self.kb_query.trim().to_owned();
                if !q.is_empty() {
                    return self.call(move |c| c.search(&q), Message::GotFound);
                }
            }
            Message::GotFound(Ok(found)) => self.found = Some(found),
            Message::GotFound(Err(e)) => self.notice = Some(e.to_string()),
            Message::OpenPage(id, title, kind) => {
                let readable = kind == "page";
                self.open_page = Some(OpenPage { id: id.clone(), title, kind, body: Remote::default() });
                if self.tab != Tab::Kb {
                    self.tab = Tab::Kb;
                    return self.load(Tab::Kb);
                }
                if readable {
                    return self.load_page(id);
                }
            }
            Message::GotPage(_, Err(Error::Unauthorized)) => self.expired(),
            Message::GotPage(id, answer) => {
                let Some(page) = self.open_page.as_mut().filter(|p| p.id == id) else { return Task::none() };
                match answer {
                    Err(e) => page.body.error = Some(e.to_string()),
                    Ok(source) => {
                        // Первая строка — заголовок, его приложение рисует само.
                        let body = source.split_once("\n").map_or("", |(_, rest)| rest);
                        let content = markdown::Content::parse(&screens::kb::figures(body));
                        // Картинки только свои: чужой сервер не должен узнать, что страницу открыли.
                        let own: Vec<String> = content.images().iter().filter(|u| u.starts_with("/api/kb/images/") && !self.images.contains_key(*u)).cloned().collect();
                        page.body = Remote { data: Some(content), error: None };
                        return Task::batch(own.into_iter().map(|url| {
                            let key = url.clone();
                            self.call(move |c| c.image(&url), move |r| Message::GotImage(key.clone(), r))
                        }));
                    }
                }
            }
            Message::GotImage(url, Ok(bytes)) => {
                self.images.insert(url, image::Handle::from_bytes(bytes));
            }
            Message::GotImage(_, Err(_)) => {}

            Message::GotProjects(r) => {
                let first = r.as_ref().ok().and_then(|list| list.first()).map(|p| p.id.clone());
                self.put(|a| &mut a.projects, r);
                if let (None, Some(id)) = (&self.project_id, first) {
                    self.project_id = Some(id.clone());
                    return self.load_project(id);
                }
            }
            Message::OpenProject(id) => {
                self.project_id = Some(id.clone());
                self.project = Remote::default();
                return self.load_project(id);
            }
            Message::GotProject(id, r) if self.project_id.as_ref() == Some(&id) => self.put(|a| &mut a.project, r),
            Message::GotProject(..) => {}
            Message::SetStage(id, status) => {
                self.notice = None;
                return self.call(move |c| c.set_stage(&id, status), Message::StageSet);
            }
            Message::StageSet(r) => return self.update(Message::Done(Tab::Projects, r)),

            Message::GotMusic(r) => self.put(|a| &mut a.music, r),
            Message::MusicQuery(v) => self.music_query = v,
            Message::Playlist(p) => self.playlist = p,
            Message::Play(id, queue) => return self.play(id, queue),
            // Пока трек скачивался, могли выбрать другой.
            Message::GotTrack(id, answer) if self.now.track.as_ref().is_some_and(|t| t.id == id) => {
                self.now.loading = false;
                let played = answer.map_err(|e| e.to_string()).and_then(|bytes| self.audio.play(bytes, self.volume));
                self.now.error = played.err();
            }
            Message::GotTrack(..) => {}
            Message::GotCover(id, Ok(bytes)) => self.now.cover = Some((id, image::Handle::from_bytes(bytes))),
            Message::GotCover(..) => {}
            Message::PlayPause => {
                if self.audio.ended()
                    && let Some(id) = self.now.track.as_ref().map(|t| t.id.clone())
                {
                    let queue = std::mem::take(&mut self.now.queue);
                    return self.play(id, queue);
                }
                self.audio.toggle();
            }
            Message::Skip(step) => return self.skip(step),
            Message::Seek(part) => {
                if let Some(track) = &self.now.track {
                    self.audio.seek(part * track.duration);
                }
            }
            Message::Volume(v) => {
                self.volume = v;
                self.audio.set_volume(v);
            }
            Message::Tick => {
                if self.audio.take_failure() {
                    self.now.error = Some("Звук прервался. Нажмите на трек ещё раз".into());
                    return Task::none();
                }
                self.now.phase = (self.now.phase + 0.11) % std::f32::consts::TAU;
                if self.audio.ended() && !self.now.loading {
                    return self.skip(1);
                }
            }

            Message::GotState(r) => self.put(|a| &mut a.checks, r),
        }
        Task::none()
    }

    fn view(&self) -> El<'_> {
        let content: El<'_> = if self.signed_in { self.shell() } else { screens::login::view(&self.login) };
        stack![Canvas::new(ui::Horizon).width(Fill).height(Fill), content].into()
    }

    fn shell(&self) -> El<'_> {
        let mut nav = column![container(column![text("DEPLOY").size(22).font(ui::BOLD), ui::small("Кабинет")].spacing(2)).padding([6, 12])].spacing(4).width(212);
        nav = nav.push(space().height(12));
        for (tab, icon, label) in TABS {
            let current = tab == self.tab;
            let mut line = row![ui::icon_line(icon, label, if current { iced::Color::WHITE } else { ui::INK2 }), space::horizontal()].align_y(Alignment::Center);
            if let (Tab::Leads, Some(n @ 1..)) = (tab, self.home.data.as_ref().map(|h| h.new_leads)) {
                line = line.push(ui::badge(n, if current { iced::Color::WHITE } else { ui::BLUE }));
            }
            nav =
                nav.push(iced::widget::button(line).width(Fill).padding([12, 14]).style(ui::styled(if current { Kind::Current } else { Kind::Row })).on_press(Message::Open(tab)));
        }
        nav = nav.push(space::vertical());
        nav = nav.push(iced::widget::button(ui::icon_line("refresh", "Обновить", ui::INK2)).width(Fill).padding([12, 14]).style(ui::styled(Kind::Row)).on_press(Message::Refresh));
        nav = nav.push(iced::widget::button(ui::icon_line("exit", "Выйти", ui::INK2)).width(Fill).padding([12, 14]).style(ui::styled(Kind::Row)).on_press(Message::SignOut));

        let page = match self.tab {
            Tab::Home => screens::home::view(self),
            Tab::Leads => screens::leads::view(self),
            Tab::Docs => screens::docs::view(self),
            Tab::Kb => screens::kb::view(self),
            Tab::Projects => screens::projects::view(self),
            Tab::Music => screens::music::view(self),
            Tab::State => screens::state::view(self),
        };
        let mut main = column![].spacing(14).width(Fill).height(Fill);
        if let Some(notice) = &self.notice {
            main = main.push(
                row![text(notice).size(15).color(ui::DANGER).width(Fill), ui::btn("Понятно", Kind::Quiet, Message::CloseNotice)]
                    .align_y(Alignment::Center)
                    .spacing(12)
                    .padding(iced::Padding::ZERO.left(EDGE).right(22)),
            );
        }
        main = main.push(page);
        if self.now.track.is_some() {
            main = main.push(screens::music::player(self));
        }
        row![ui::sidebar(nav), main].padding(18).into()
    }

    fn subscription(&self) -> Subscription<Message> {
        let mut all = vec![keyboard::listen().map(Message::Key)];
        // Последний кадр после конца трека нужен, чтобы включить следующий.
        if self.audio.playing() || (self.now.track.is_some() && self.audio.ended() && !self.now.loading && self.now.error.is_none() && self.has_next()) {
            all.push(iced::time::every(Duration::from_millis(33)).map(|_| Message::Tick));
        }
        Subscription::batch(all)
    }

    fn has_next(&self) -> bool {
        self.now.track.as_ref().is_some_and(|t| self.now.queue.last().is_some_and(|last| *last != t.id))
    }
}

/// Отступ от меню. Он внутри прокрутки, иначе её край обрезал бы свечение карточек.
pub const EDGE: f32 = 26.0;
const PAGE: &str = "page";

/// Раздел: заголовок и содержимое, которое прокручивается.
pub fn page<'a>(title: El<'a>, body: impl Into<El<'a>>) -> El<'a> {
    // Поля справа и снизу: тени карточек не обрезаются, полоса прокрутки не ложится на текст.
    ui::scroll(column![title, body.into()].spacing(26).padding(iced::Padding { top: 14.0, right: 22.0, bottom: 60.0, left: EDGE })).id(PAGE).height(Fill).width(Fill).into()
}

/// Показывает данные раздела или карточку «загрузка / ошибка».
pub fn remote<'a, T>(r: &'a Remote<T>, show: impl FnOnce(&'a T) -> El<'a>) -> El<'a> {
    match (&r.data, &r.error) {
        (Some(data), None) => show(data),
        (Some(data), Some(e)) => column![ui::note(format!("{e}. Показаны прежние данные."), ui::DANGER), show(data)].into(),
        (None, Some(e)) => ui::blank("Не получилось загрузить", e.as_str()),
        (None, None) => ui::blank("Загружаю…", "Спрашиваю сайт"),
    }
}

fn main() -> iced::Result {
    let window = window::Settings {
        size: Size::new(1240.0, 820.0),
        min_size: Some(Size::new(1060.0, 640.0)),
        icon: window::icon::from_file_data(include_bytes!("../assets/icon.png"), None).ok(),
        #[cfg(target_os = "linux")]
        platform_specific: window::settings::PlatformSpecific { application_id: "deploy-dashboard".into(), ..Default::default() },
        ..window::Settings::default()
    };
    iced::application(App::new, App::update, App::view)
        .title(|app: &App| match TABS.iter().find(|t| t.0 == app.tab) {
            Some((_, _, label)) if app.signed_in => format!("{label} · DEPLOY"),
            _ => "DEPLOY".to_owned(),
        })
        .theme(|_: &App| -> Theme { ui::theme() })
        .subscription(App::subscription)
        .font(ui::REGULAR)
        .font(ui::SEMIBOLD)
        .font(ui::HEAVY)
        .default_font(ui::FONT)
        .antialiasing(true)
        .window(window)
        .run()
}
