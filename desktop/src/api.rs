//! Связь с сайтом. Приложение не знает ни адреса базы, ни её пароля: только cookie сессии, как у браузера.
//! Все вызовы блокирующие, интерфейс запускает их в отдельном потоке (`main::call`).

use std::fs;
use std::io::BufReader;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use ureq::http::{Request, Response, Uri};
use ureq::unversioned::multipart::{Form, Part};
use ureq::{Agent, Body};

use crate::model::*;

const JSON_TIMEOUT: Duration = Duration::from_secs(30);
const FILE_TIMEOUT: Duration = Duration::from_secs(300);
const MAX_FILE: u64 = 110 * 1024 * 1024; // звук до 100 МБ (лимит сайта)
pub const MAX_DOC: u64 = 4 * 1024 * 1024; // лимит сайта для документов

#[derive(Debug, Clone, PartialEq)]
pub enum Error {
    BadAddress,
    Network,
    Unauthorized,
    Forbidden,
    TooMany(u64),
    Status(u16),
    Data,
    File(String),
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::BadAddress => write!(f, "Нужен адрес сайта вида https://example.com"),
            Self::Network => write!(f, "Нет связи с сайтом"),
            Self::Unauthorized => write!(f, "Нужно войти заново"),
            Self::Forbidden => write!(f, "Сайт отказал в доступе. Проверьте, что адрес совпадает с основным"),
            Self::TooMany(s) if *s > 120 => write!(f, "Слишком часто. Повторите через {} мин.", s.div_ceil(60)),
            Self::TooMany(s) => write!(f, "Слишком часто. Повторите через {s} с."),
            Self::Status(404) => write!(f, "На сайте этого нет. Возможно, запись удалили или сайт ещё не обновлён"),
            Self::Status(413) => write!(f, "Файл слишком большой"),
            Self::Status(415) => write!(f, "Подходят только PDF, PNG и JPG"),
            Self::Status(s) => write!(f, "Сайт ответил ошибкой {s}"),
            Self::Data => write!(f, "Сайт прислал непонятный ответ"),
            Self::File(e) => write!(f, "Файл: {e}"),
        }
    }
}

pub type Result<T> = std::result::Result<T, Error>;

impl From<ureq::Error> for Error {
    fn from(e: ureq::Error) -> Self {
        match e {
            ureq::Error::Json(_) => Self::Data,
            ureq::Error::BodyExceedsLimit(_) => Self::Status(413),
            _ => Self::Network,
        }
    }
}

/// Что дальше после почты и пароля.
#[derive(Debug, Clone, PartialEq)]
pub enum SignIn {
    NeedCode,
    /// Второй фактор ещё не настроен: это делается в кабинете на сайте.
    NoSecondFactor,
}

/// Оставляет от введённого адреса только «схема://хост[:порт]». Без https пускаем лишь на свой компьютер:
/// иначе пароль и cookie ушли бы по сети открытым текстом.
pub fn normalize(input: &str) -> Result<String> {
    let input = input.trim();
    let full = if input.contains("://") { input.to_owned() } else { format!("https://{input}") };
    let uri: Uri = full.parse().map_err(|_| Error::BadAddress)?;
    let (Some(scheme), Some(authority)) = (uri.scheme_str(), uri.authority()) else { return Err(Error::BadAddress) };
    let host = authority.host();
    if host.is_empty() || authority.as_str().contains('@') {
        return Err(Error::BadAddress);
    }
    let local = matches!(host, "localhost" | "127.0.0.1" | "[::1]");
    match scheme {
        "https" => {}
        "http" if local => {}
        _ => return Err(Error::BadAddress),
    }
    Ok(format!("{scheme}://{authority}").to_lowercase())
}

#[derive(Serialize, Deserialize)]
struct Config {
    site: String,
}

pub fn config_dir() -> PathBuf {
    dirs::config_dir().unwrap_or_else(|| PathBuf::from(".")).join("deploy-dashboard")
}

pub fn saved_site(dir: &Path) -> Option<String> {
    let c: Config = serde_json::from_slice(&fs::read(dir.join("config.json")).ok()?).ok()?;
    normalize(&c.site).ok()
}

/// Запись целиком и с правами 0600: в файле cookie сессии, другим пользователям компьютера её видеть нельзя.
fn write_private(path: &Path, data: &[u8]) -> std::io::Result<()> {
    let tmp = path.with_extension("tmp");
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    std::io::Write::write_all(&mut options.open(&tmp)?, data)?;
    fs::rename(tmp, path)
}

#[derive(Debug, Clone)]
pub struct Client {
    agent: Agent,
    pub site: String,
    dir: PathBuf,
}

impl Client {
    pub fn new(site: &str, dir: PathBuf) -> Result<Self> {
        let site = normalize(site)?;
        let agent: Agent = Agent::config_builder()
            .http_status_as_error(false)
            .timeout_connect(Some(Duration::from_secs(10)))
            .timeout_global(Some(JSON_TIMEOUT))
            // По этой строке сайт узнаёт приложение в списке входов.
            .user_agent(format!("deploy-dashboard/{} ({})", env!("CARGO_PKG_VERSION"), std::env::consts::OS))
            .build()
            .into();
        if let Ok(file) = fs::File::open(dir.join("session.json")) {
            // Испорченный файл равен отсутствию входа.
            let _ = agent.cookie_jar_lock().load_json(BufReader::new(file));
        }
        Ok(Self { agent, site, dir })
    }

    pub fn has_session(&self) -> bool {
        self.agent.cookie_jar_lock().iter().any(|c| c.name().ends_with("session_token"))
    }

    fn save_session(&self) {
        let mut data = Vec::new();
        let saved = self.agent.cookie_jar_lock().save_json(&mut data).is_ok();
        if saved && fs::create_dir_all(&self.dir).is_ok() {
            let _ = write_private(&self.dir.join("session.json"), &data);
        }
    }

    fn url(&self, path: &str) -> String {
        format!("{}{path}", self.site)
    }

    fn check(&self, res: Response<Body>) -> Result<Response<Body>> {
        if res.headers().contains_key("set-cookie") {
            self.save_session();
        }
        match res.status().as_u16() {
            200..=299 => Ok(res),
            401 => Err(Error::Unauthorized),
            403 => Err(Error::Forbidden),
            429 => {
                let after = ["x-retry-after", "retry-after"].iter().find_map(|h| res.headers().get(*h)?.to_str().ok()?.parse().ok());
                Err(Error::TooMany(after.unwrap_or(60)))
            }
            s => Err(Error::Status(s)),
        }
    }

    fn send(&self, method: &str, path: &str, body: Option<Value>) -> Result<Response<Body>> {
        let req = Request::builder().method(method).uri(self.url(path)).header("origin", &self.site);
        let res = match body {
            Some(b) => self.agent.run(req.header("content-type", "application/json").body(b.to_string()).map_err(|_| Error::Data)?),
            None => self.agent.run(req.body(()).map_err(|_| Error::Data)?),
        }?;
        self.check(res)
    }

    fn get<T: DeserializeOwned>(&self, path: &str) -> Result<T> {
        Ok(self.send("GET", path, None)?.body_mut().read_json()?)
    }

    fn download(&self, path: &str) -> Result<Vec<u8>> {
        // Звук на сайте с R2 приходит перенаправлением: cookie привязаны к домену и туда не уходят.
        let res = self.agent.get(self.url(path)).config().timeout_global(Some(FILE_TIMEOUT)).build().call()?;
        Ok(self.check(res)?.body_mut().with_config().limit(MAX_FILE).read_to_vec()?)
    }

    // ----- Вход -----

    pub fn sign_in(&self, email: &str, password: &str) -> Result<SignIn> {
        self.agent.cookie_jar_lock().clear();
        let body = json!({ "email": email.trim(), "password": password });
        let data: Value = self.send("POST", "/api/auth/sign-in/email", Some(body))?.body_mut().read_json()?;
        if data["twoFactorRedirect"] == true {
            return Ok(SignIn::NeedCode);
        }
        let _ = self.sign_out();
        Ok(SignIn::NoSecondFactor)
    }

    /// Шесть цифр — код из приложения, всё остальное — резервный код.
    pub fn verify(&self, code: &str) -> Result<()> {
        let digits: String = code.chars().filter(|c| !c.is_whitespace()).collect();
        let totp = digits.len() == 6 && digits.bytes().all(|b| b.is_ascii_digit());
        let path = if totp { "/api/auth/two-factor/verify-totp" } else { "/api/auth/two-factor/verify-backup-code" };
        self.send("POST", path, Some(json!({ "code": digits })))?;
        let config = serde_json::to_vec(&Config { site: self.site.clone() }).map_err(|_| Error::Data)?;
        write_private(&self.dir.join("config.json"), &config).map_err(|e| Error::File(e.to_string()))
    }

    /// Сессия закрывается на сайте и стирается с диска, даже если связи нет.
    pub fn sign_out(&self) -> Result<()> {
        let res = self.send("POST", "/api/auth/sign-out", Some(json!({})));
        self.agent.cookie_jar_lock().clear();
        self.save_session();
        res.map(|_| ())
    }

    // ----- Разделы -----

    pub fn home(&self) -> Result<Home> {
        self.get("/api/app/home")
    }

    pub fn leads(&self) -> Result<Vec<Lead>> {
        #[derive(Deserialize)]
        struct R {
            leads: Vec<Lead>,
        }
        Ok(self.get::<R>("/api/app/leads")?.leads)
    }

    pub fn set_lead(&self, id: &str, status: &str) -> Result<()> {
        self.send("PATCH", &format!("/api/app/leads/{id}"), Some(json!({ "status": status }))).map(|_| ())
    }

    pub fn delete_lead(&self, id: &str) -> Result<()> {
        self.send("DELETE", &format!("/api/app/leads/{id}"), None).map(|_| ())
    }

    pub fn delete_closed_leads(&self) -> Result<()> {
        self.send("DELETE", "/api/app/leads", None).map(|_| ())
    }

    pub fn docs(&self) -> Result<Vec<Doc>> {
        #[derive(Deserialize)]
        struct R {
            docs: Vec<Doc>,
        }
        Ok(self.get::<R>("/api/documents")?.docs)
    }

    pub fn doc_file(&self, id: &str) -> Result<Vec<u8>> {
        self.download(&format!("/api/documents/{id}?download=1"))
    }

    pub fn rename_doc(&self, id: &str, name: &str) -> Result<()> {
        self.send("PATCH", &format!("/api/app/documents/{id}"), Some(json!({ "name": name }))).map(|_| ())
    }

    pub fn delete_doc(&self, id: &str) -> Result<()> {
        self.send("DELETE", &format!("/api/app/documents/{id}"), None).map(|_| ())
    }

    pub fn upload_doc(&self, path: &Path, category: &str) -> Result<()> {
        let file = |e: std::io::Error| Error::File(e.to_string());
        if fs::metadata(path).map_err(file)?.len() > MAX_DOC {
            return Err(Error::Status(413));
        }
        let mime = match path.extension().and_then(|e| e.to_str()).map(str::to_lowercase).as_deref() {
            Some("pdf") => "application/pdf",
            Some("png") => "image/png",
            Some("jpg" | "jpeg") => "image/jpeg",
            _ => return Err(Error::Status(415)),
        };
        let bytes = fs::read(path).map_err(file)?;
        let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        let form = Form::new().text("category", category).part("file", Part::bytes(&bytes).file_name(&name).mime_str(mime)?);
        let res = self.agent.post(self.url("/api/documents")).header("origin", &self.site).config().timeout_global(Some(FILE_TIMEOUT)).build().send(form)?;
        self.check(res).map(|_| ())
    }

    pub fn pages(&self) -> Result<Vec<Page>> {
        #[derive(Deserialize)]
        struct R {
            pages: Vec<Page>,
        }
        Ok(self.get::<R>("/api/app/kb")?.pages)
    }

    pub fn search(&self, q: &str) -> Result<Vec<Found>> {
        #[derive(Deserialize)]
        struct R {
            found: Vec<Found>,
        }
        let mut res = self.agent.get(self.url("/api/app/kb")).query("q", q).call().map_err(Error::from).and_then(|r| self.check(r))?;
        Ok(res.body_mut().read_json::<R>()?.found)
    }

    pub fn page_markdown(&self, id: &str) -> Result<String> {
        Ok(self.send("GET", &format!("/api/kb/{id}/markdown"), None)?.body_mut().read_to_string()?)
    }

    /// Картинка страницы: `path` начинается с `/api/kb/images/`.
    pub fn image(&self, path: &str) -> Result<Vec<u8>> {
        self.download(path)
    }

    pub fn add_note(&self, text: &str) -> Result<()> {
        self.send("POST", "/api/app/notes", Some(json!({ "text": text }))).map(|_| ())
    }

    pub fn projects(&self) -> Result<Vec<Project>> {
        #[derive(Deserialize)]
        struct R {
            projects: Vec<Project>,
        }
        Ok(self.get::<R>("/api/app/projects")?.projects)
    }

    pub fn project(&self, id: &str) -> Result<ProjectDetails> {
        self.get(&format!("/api/app/projects/{id}"))
    }

    pub fn set_stage(&self, id: &str, status: &str) -> Result<()> {
        self.send("PATCH", &format!("/api/app/stages/{id}"), Some(json!({ "status": status }))).map(|_| ())
    }

    pub fn music(&self) -> Result<Music> {
        self.get("/api/app/music")
    }

    pub fn track_file(&self, id: &str) -> Result<Vec<u8>> {
        self.download(&format!("/api/music/{id}/stream"))
    }

    pub fn track_cover(&self, id: &str) -> Result<Vec<u8>> {
        self.download(&format!("/api/music/{id}/cover"))
    }

    pub fn state(&self) -> Result<Vec<Check>> {
        #[derive(Deserialize)]
        struct R {
            checks: Vec<Check>,
        }
        Ok(self.get::<R>("/api/app/state")?.checks)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::mpsc;

    #[test]
    fn address() {
        assert_eq!(normalize(" My-Site.kz/dashboard?x=1 ").unwrap(), "https://my-site.kz");
        assert_eq!(normalize("http://localhost:8088/").unwrap(), "http://localhost:8088");
        for bad in ["", "http://my-site.kz", "http://localhost.evil.kz", "ftp://a.kz", "https://localhost@evil.kz", "file:///etc/passwd"] {
            assert_eq!(normalize(bad), Err(Error::BadAddress), "{bad}");
        }
    }

    /// Сервер на один ответ за соединение; запросы приходят в канал.
    fn server(answers: Vec<String>) -> (String, mpsc::Receiver<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let site = format!("http://{}", listener.local_addr().unwrap());
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || {
            for answer in answers {
                let (mut s, _) = listener.accept().unwrap();
                s.set_read_timeout(Some(Duration::from_millis(200))).unwrap();
                let (mut req, mut buf) = (Vec::new(), [0; 4096]);
                while let Ok(n @ 1..) = s.read(&mut buf) {
                    req.extend_from_slice(&buf[..n]);
                }
                tx.send(String::from_utf8_lossy(&req).into_owned()).unwrap();
                s.write_all(answer.as_bytes()).unwrap();
            }
        });
        (site, rx)
    }

    fn answer(status: &str, headers: &str, body: &str) -> String {
        format!("HTTP/1.1 {status}\r\nconnection: close\r\ncontent-type: application/json\r\n{headers}content-length: {}\r\n\r\n{body}", body.len())
    }

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("deploy-dashboard-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn login_keeps_session_private_and_sign_out_erases_it() {
        let (site, rx) = server(vec![
            answer("200 OK", "set-cookie: better-auth.two_factor=tf; Max-Age=600; Path=/; HttpOnly\r\n", r#"{"twoFactorRedirect":true}"#),
            answer("200 OK", "set-cookie: better-auth.session_token=secret; Max-Age=600; Path=/; HttpOnly\r\n", "{}"),
            answer("200 OK", "", r#"{"leads":[]}"#),
            answer("500 Error", "", "{}"),
        ]);
        let dir = temp_dir("login");
        let c = Client::new(&site, dir.clone()).unwrap();
        assert_eq!(c.sign_in(" a@b.kz ", "pw"), Ok(SignIn::NeedCode));
        let first = rx.recv().unwrap().to_lowercase();
        assert!(first.contains(&format!("origin: {site}")) && first.contains(r#""email":"a@b.kz""#));
        c.verify("123 456").unwrap();
        let second = rx.recv().unwrap();
        assert!(second.contains("verify-totp") && second.contains("two_factor=tf") && second.contains(r#""code":"123456""#));

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(dir.join("session.json")).unwrap().permissions().mode() & 0o777, 0o600);
        }
        // Новый запуск: адрес и вход на месте.
        assert_eq!(saved_site(&dir), Some(site.clone()));
        let again = Client::new(&site, dir.clone()).unwrap();
        assert!(again.has_session());
        assert!(again.leads().unwrap().is_empty());
        assert!(rx.recv().unwrap().contains("session_token=secret"));
        // Сайт не ответил на выход, но с диска cookie всё равно стёрта.
        assert_eq!(again.sign_out(), Err(Error::Status(500)));
        assert!(!fs::read_to_string(dir.join("session.json")).unwrap().contains("secret"));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn errors() {
        let (site, _rx) = server(vec![answer("401 Unauthorized", "", "{}"), answer("429 Too Many", "x-retry-after: 900\r\n", "{}"), answer("200 OK", "", "<html>")]);
        let c = Client::new(&site, temp_dir("errors")).unwrap();
        assert_eq!(c.leads().unwrap_err(), Error::Unauthorized);
        assert_eq!(c.leads().unwrap_err(), Error::TooMany(900));
        assert_eq!(c.leads().unwrap_err(), Error::Data);
        assert_eq!(c.leads().unwrap_err(), Error::Network);
        assert_eq!(c.upload_doc(Path::new("/dev/null"), "other").unwrap_err(), Error::Status(415));
    }

    /// Все запросы против настоящего сайта. Нужна пробная копия с пустым разделом документов:
    /// `APP_SITE=http://localhost:3100 APP_EMAIL=… APP_PASSWORD=… APP_CODE=… cargo test live -- --ignored`
    #[test]
    #[ignore = "нужен запущенный сайт"]
    fn live() {
        let env = |k: &str| std::env::var(k).unwrap();
        let dir = temp_dir("live");
        let c = Client::new(&env("APP_SITE"), dir.clone()).unwrap();
        assert_eq!(c.home().unwrap_err(), Error::Unauthorized);
        assert_eq!(c.sign_in(&env("APP_EMAIL"), "не тот пароль").unwrap_err(), Error::Unauthorized);
        assert_eq!(c.sign_in(&env("APP_EMAIL"), &env("APP_PASSWORD")), Ok(SignIn::NeedCode));
        c.verify(&env("APP_CODE")).unwrap();

        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("Договор №1.pdf");
        fs::write(&file, b"%PDF-1.7\nhello\n%%EOF\n").unwrap();
        c.upload_doc(&file, "contract").unwrap();
        let doc = c.docs().unwrap().into_iter().find(|d| d.name == "Договор №1.pdf").expect("файл в списке");
        assert_eq!(doc.category, "contract");
        assert_eq!(c.doc_file(&doc.id).unwrap(), fs::read(&file).unwrap());
        c.rename_doc(&doc.id, "Договор 2").unwrap();
        assert!(c.docs().unwrap().iter().any(|d| d.name == "Договор 2"));
        c.delete_doc(&doc.id).unwrap();
        assert!(c.docs().unwrap().iter().all(|d| d.id != doc.id));
        fs::write(dir.join("fake.pdf"), "это не PDF").unwrap();
        assert_eq!(c.upload_doc(&dir.join("fake.pdf"), "other"), Err(Error::Status(415)));

        assert!(!c.home().unwrap().clicks.days.is_empty());
        c.leads().unwrap();
        c.projects().unwrap();
        c.state().unwrap();
        for t in c.music().unwrap().tracks {
            assert!(!c.track_file(&t.id).unwrap().is_empty());
        }
        for p in c.pages().unwrap().iter().filter(|p| p.kind == "page") {
            assert!(c.page_markdown(&p.id).unwrap().starts_with("# "));
        }
        c.sign_out().unwrap();
        assert_eq!(c.leads().unwrap_err(), Error::Unauthorized);
        fs::remove_dir_all(dir).unwrap();
    }
}
