//! Облик кабинета: чёрный, белый, синий #1B34FF, объёмные карточки, графики из квадратиков.
//! Цвета те же, что в src/styles/tokens.css сайта.

use std::sync::atomic::{AtomicBool, Ordering};

use iced::border::Radius;
use iced::gradient::Linear;
use iced::widget::canvas::{self, Path, Stroke};
use iced::widget::{button, column, container, row, scrollable, slider, svg, text, text_input};
use iced::{
    Alignment, Background, Border, Color, Element, Event, Fill, Font, Gradient, Length, Padding, Point, Radians, Rectangle, Renderer, Shadow, Shrink, Size, Theme, Vector, mouse,
};

use crate::Message;

pub type El<'a> = Element<'a, Message>;

pub const BG: Color = Color::from_rgb8(5, 5, 9);
pub const RAISED: Color = Color::from_rgb8(12, 13, 20);
pub const SURFACE: Color = Color::from_rgb8(23, 25, 37);
pub const SURFACE_HI: Color = Color::from_rgb8(35, 38, 58);
pub const INK2: Color = Color::from_rgb8(182, 183, 191);
pub const INK3: Color = Color::from_rgb8(140, 142, 154);
pub const BLUE: Color = Color::from_rgb8(27, 52, 255);
pub const BLUE_HI: Color = Color::from_rgb8(47, 73, 255);
pub const BLUE_TEXT: Color = Color::from_rgb8(122, 143, 255);
pub const DANGER: Color = Color::from_rgb8(255, 90, 82);
pub const WARN: Color = Color::from_rgb8(255, 179, 64);
pub const LINE: Color = Color::from_rgba8(255, 255, 255, 0.12);

pub const REGULAR: &[u8] = include_bytes!("../../assets/fonts/Geologica-Regular.ttf");
pub const SEMIBOLD: &[u8] = include_bytes!("../../assets/fonts/Geologica-SemiBold.ttf");
/// Нужен только жирному тексту в страницах базы знаний.
pub const HEAVY: &[u8] = include_bytes!("../assets/fonts/Geologica-Bold.ttf");
pub const FONT: Font = Font::with_name("Geologica");
pub const BOLD: Font = Font { weight: iced::font::Weight::Semibold, ..FONT };

pub fn theme() -> Theme {
    Theme::custom("DEPLOY", iced::theme::Palette { background: BG, text: Color::WHITE, primary: BLUE, success: BLUE_TEXT, warning: WARN, danger: DANGER })
}

fn down(top: Color, bottom: Color) -> Background {
    Background::Gradient(Gradient::Linear(Linear::new(Radians(std::f32::consts::PI)).add_stop(0.0, top).add_stop(1.0, bottom)))
}

fn border(radius: impl Into<Radius>, color: Color) -> Border {
    Border { color, width: 1.0, radius: radius.into() }
}

/// Окно рисует процессор, а не видеокарта. В iced 0.14 такая отрисовка не обрезает тени по обновляемому куску окна,
/// и они копятся с каждым кадром, поэтому там рисуем без теней. Флаг ставит `Horizon`: он в окне самый нижний.
static SOFTWARE: AtomicBool = AtomicBool::new(false);

fn glow(alpha: f32, y: f32, blur: f32) -> Shadow {
    if SOFTWARE.load(Ordering::Relaxed) { Shadow::default() } else { Shadow { color: Color { a: alpha, ..BLUE }, offset: Vector::new(0.0, y), blur_radius: blur } }
}

// ----- Карточки -----

/// Объёмная карточка из двух слоёв: снизу ровная заливка со свечением, сверху градиент.
/// Одним слоем нельзя: под фигурой с градиентом iced 0.14 тень на видеокарте не рисует.
pub struct Card<'a> {
    content: El<'a>,
    padding: Padding,
    width: Length,
    height: Length,
    max_width: f32,
    radius: f32,
    line: Color,
    fill: (Color, Color),
    glow: f32,
}

pub fn card<'a>(content: impl Into<El<'a>>) -> Card<'a> {
    Card { content: content.into(), padding: 24.into(), width: Fill, height: Shrink, max_width: f32::INFINITY, radius: 28.0, line: LINE, fill: (SURFACE, RAISED), glow: 0.3 }
}

pub fn sidebar<'a>(content: impl Into<El<'a>>) -> Card<'a> {
    Card { width: Shrink, height: Fill, radius: 30.0, fill: (Color::from_rgb8(25, 27, 41), Color::from_rgb8(7, 8, 14)), ..card(content).padding(14) }
}

impl<'a> Card<'a> {
    pub fn padding(self, padding: impl Into<Padding>) -> Self {
        Self { padding: padding.into(), ..self }
    }
    pub fn width(self, width: impl Into<Length>) -> Self {
        Self { width: width.into(), ..self }
    }
    pub fn height(self, height: impl Into<Length>) -> Self {
        Self { height: height.into(), ..self }
    }
    pub fn max_width(self, max_width: f32) -> Self {
        Self { max_width, ..self }
    }
    /// Выбранная карточка светлее, с синим контуром и сильным свечением.
    pub fn current(self, on: bool) -> Self {
        if on { Self { fill: (SURFACE_HI, SURFACE), line: BLUE_TEXT, glow: 0.7, ..self } } else { self }
    }
}

impl<'a> From<Card<'a>> for El<'a> {
    fn from(c: Card<'a>) -> Self {
        let Card { radius, line, fill, .. } = c;
        let inner = |length| if length == Shrink { Shrink } else { Fill };
        let top = container(c.content).padding(c.padding).width(inner(c.width)).height(inner(c.height)).style(move |_| container::Style {
            background: Some(down(fill.0, fill.1)),
            border: border(radius, line),
            ..Default::default()
        });
        lit(top, radius, fill.1, c.glow).width(c.width).height(c.height).max_width(c.max_width).into()
    }
}

fn lit<'a>(content: impl Into<El<'a>>, radius: f32, base: Color, strength: f32) -> container::Container<'a, Message> {
    container(content).style(move |_| container::Style {
        background: Some(base.into()),
        border: border(radius, Color::TRANSPARENT),
        shadow: glow(strength, 12.0, 40.0),
        ..Default::default()
    })
}

/// Тонкая плашка внутри карточки.
pub fn inset<'a>(content: impl Into<El<'a>>) -> container::Container<'a, Message> {
    container(content).padding([12, 16]).width(Fill).style(|_| container::Style {
        background: Some(Color { a: 0.05, ..Color::WHITE }.into()),
        border: border(18, Color::TRANSPARENT),
        ..Default::default()
    })
}

pub fn badge<'a>(label: impl ToString, color: Color) -> El<'a> {
    let ink = if color == BLUE { Color::WHITE } else { color };
    let fill = if color == BLUE { BLUE } else { Color { a: 0.16, ..color } };
    container(text(label.to_string()).size(12).font(BOLD).color(ink))
        .padding([4, 10])
        .style(move |_| container::Style { background: Some(fill.into()), border: border(99, Color::TRANSPARENT), ..Default::default() })
        .into()
}

// ----- Текст -----

pub fn title<'a>(label: &'a str, sub: impl ToString) -> El<'a> {
    column![text(sub.to_string()).size(14).color(INK2), text(label).size(46).font(BOLD).line_height(1.1)].spacing(6).into()
}

pub fn head<'a>(label: impl text::IntoFragment<'a>) -> text::Text<'a> {
    text(label).size(19).font(BOLD)
}

pub fn small<'a>(label: impl text::IntoFragment<'a>) -> text::Text<'a> {
    text(label).size(14).color(INK2)
}

pub fn note<'a>(label: impl text::IntoFragment<'a>, color: Color) -> El<'a> {
    container(text(label).size(15).color(color)).padding([10, 0]).into()
}

// ----- Кнопки -----

#[derive(Clone, Copy, PartialEq)]
pub enum Kind {
    Primary,
    Quiet,
    Danger,
    /// Строка списка: без фона, пока на неё не навели.
    Row,
    /// Выбранная строка или вкладка.
    Current,
}

fn button_style(kind: Kind, status: button::Status) -> button::Style {
    let hover = matches!(status, button::Status::Hovered | button::Status::Pressed);
    let white = |a| Color { a, ..Color::WHITE };
    let (background, ink) = match kind {
        Kind::Primary | Kind::Current => (Some(if hover { BLUE_HI } else { BLUE }.into()), Color::WHITE),
        Kind::Quiet => (Some(white(if hover { 0.15 } else { 0.08 }).into()), Color::WHITE),
        Kind::Danger => (Some(Color { a: if hover { 0.3 } else { 0.16 }, ..DANGER }.into()), DANGER),
        Kind::Row => (hover.then(|| white(0.07).into()), Color::WHITE),
    };
    let shines = matches!(kind, Kind::Primary | Kind::Current) && status != button::Status::Disabled;
    let style = button::Style {
        background,
        text_color: ink,
        border: border(if matches!(kind, Kind::Row | Kind::Current) { 16 } else { 22 }, Color::TRANSPARENT),
        shadow: if shines { glow(0.55, 6.0, 18.0) } else { Shadow::default() },
        ..Default::default()
    };
    if status == button::Status::Disabled { button::Style { text_color: Color { a: 0.4, ..ink }, background: Some(white(0.05).into()), ..style } } else { style }
}

pub fn styled(kind: Kind) -> impl Fn(&Theme, button::Status) -> button::Style {
    move |_, status| button_style(kind, status)
}

/// `None` вместо сообщения выключает кнопку.
pub fn btn<'a>(label: &'a str, kind: Kind, message: impl Into<Option<Message>>) -> button::Button<'a, Message> {
    button(text(label).size(14).font(BOLD)).padding([11, 20]).style(styled(kind)).on_press_maybe(message.into())
}

pub fn icon_btn<'a>(name: &str, kind: Kind, message: impl Into<Option<Message>>) -> button::Button<'a, Message> {
    button(icon(name, 18.0, Color::WHITE)).padding(11).style(styled(kind)).on_press_maybe(message.into())
}

// ----- Поля -----

pub fn field<'a>(placeholder: &str, value: &str) -> text_input::TextInput<'a, Message> {
    text_input(placeholder, value).padding([12, 16]).size(15).style(|_, status| text_input::Style {
        background: Color { a: 0.07, ..Color::WHITE }.into(),
        border: Border {
            width: if matches!(status, text_input::Status::Focused { .. }) { 2.0 } else { 1.0 },
            ..border(18, if matches!(status, text_input::Status::Focused { .. }) { BLUE_TEXT } else { LINE })
        },
        icon: INK2,
        placeholder: INK3,
        value: Color::WHITE,
        selection: Color { a: 0.6, ..BLUE },
    })
}

pub fn scroll<'a>(content: impl Into<El<'a>>) -> scrollable::Scrollable<'a, Message> {
    scrollable(content).style(|theme: &Theme, status| {
        let mut style = scrollable::default(theme, status);
        for rail in [&mut style.vertical_rail, &mut style.horizontal_rail] {
            rail.background = None;
            rail.scroller.background = Color { a: 0.2, ..Color::WHITE }.into();
            rail.scroller.border = border(99, Color::TRANSPARENT);
        }
        style
    })
}

pub fn slider_style(_: &Theme, _: slider::Status) -> slider::Style {
    slider::Style {
        rail: slider::Rail { backgrounds: (BLUE.into(), Color { a: 0.16, ..Color::WHITE }.into()), width: 4.0, border: border(99, Color::TRANSPARENT) },
        handle: slider::Handle { shape: slider::HandleShape::Circle { radius: 7.0 }, background: Color::WHITE.into(), border_width: 0.0, border_color: Color::TRANSPARENT },
    }
}

/// Карточка на месте данных: загрузка, ошибка или пусто.
pub fn blank<'a>(title: impl text::IntoFragment<'a>, hint: impl text::IntoFragment<'a>) -> El<'a> {
    card(column![head(title), small(hint)].spacing(8)).into()
}

// ----- Иконки: те же контуры, что в меню кабинета -----

pub fn icon<'a>(name: &str, size: f32, color: Color) -> svg::Svg<'a> {
    let d = match name {
        "home" => r#"<path d="M3.5 9 10 3.5 16.5 9v7a1 1 0 0 1-1 1h-3.5v-4.5h-4V17H4.5a1 1 0 0 1-1-1z"/>"#,
        "leads" => r#"<path d="M3 11.5 5 4.5h10l2 7V16a.5.5 0 0 1-.5.5h-13A.5.5 0 0 1 3 16z"/><path d="M3 11.5h4l1 2h4l1-2h4"/>"#,
        "docs" => r#"<path d="M5 2.5h6.5L15.5 6.5V17a.5.5 0 0 1-.5.5H5a.5.5 0 0 1-.5-.5V3a.5.5 0 0 1 .5-.5z"/><path d="M11.5 2.5v4h4M7.5 10.5h5M7.5 13.5h5"/>"#,
        "notes" => r#"<path d="M3.5 4.5c2.2-.9 4.4-.9 6.5.6 2.1-1.5 4.3-1.5 6.5-.6v11c-2.2-.9-4.4-.9-6.5.6-2.1-1.5-4.3-1.5-6.5-.6z"/><path d="M10 5.1v11"/>"#,
        "projects" => r#"<path d="M4.5 17.5v-15M4.5 3.5h9l-2 3 2 3h-9"/>"#,
        "music" => r#"<path d="M7.5 14.5v-10l8-1.7v10"/><circle cx="5.5" cy="14.5" r="2"/><circle cx="13.5" cy="12.8" r="2"/>"#,
        "state" => r#"<path d="M2.5 10.5h3.2l2-6 4 11 2.1-5h3.7"/>"#,
        "exit" => r#"<path d="M8 3.5H4.5a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1H8M12.5 6.5 16 10l-3.5 3.5M16 10H7.5"/>"#,
        "refresh" => r#"<path d="M16.5 10A6.5 6.5 0 1 1 14 4.9M14.2 2.2v3h-3"/>"#,
        "play" => r#"<path fill="currentColor" d="M6.5 4.2v11.6L15.5 10z"/>"#,
        "pause" => r#"<path stroke-width="3" d="M7 5v10M13 5v10"/>"#,
        "prev" => r#"<path fill="currentColor" d="M14.5 4.8v10.4L7 10z"/><path d="M5.5 5v10"/>"#,
        "next" => r#"<path fill="currentColor" d="M5.5 4.8v10.4L13 10z"/><path d="M14.5 5v10"/>"#,
        "folder" => r#"<path d="M2.5 5.5a1 1 0 0 1 1-1h4l1.5 2h7.5a1 1 0 0 1 1 1v7.5a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1z"/>"#,
        "secret" => r#"<rect x="4.5" y="8.5" width="11" height="8" rx="1.5"/><path d="M7 8.5V6a3 3 0 0 1 6 0v2.5"/>"#,
        "right" => r#"<path d="m8 5.5 4.5 4.5L8 14.5"/>"#,
        "down" => r#"<path d="M5.5 8 10 12.5 14.5 8"/>"#,
        "check" => r#"<path d="m4.5 10.5 3.5 3.5 7.5-8"/>"#,
        "half" => r#"<circle cx="10" cy="10" r="6.5"/><path d="M10 6.5V10l2.5 1.5"/>"#,
        "circle" => r#"<circle cx="10" cy="10" r="6.5"/>"#,
        _ => "",
    };
    let source = format!(
        r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none" stroke="#fff" color="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">{d}</svg>"##
    );
    svg(svg::Handle::from_memory(source.into_bytes())).width(size).height(size).style(move |_, _| svg::Style { color: Some(color) })
}

pub fn icon_line<'a>(name: &str, label: impl text::IntoFragment<'a>, color: Color) -> El<'a> {
    row![icon(name, 18.0, color), text(label).size(15).color(color)].spacing(12).align_y(Alignment::Center).into()
}

// ----- Рисунки -----

/// Горизонт планеты у нижнего края окна.
pub struct Horizon;

impl canvas::Program<Message> for Horizon {
    type State = canvas::Cache;

    fn draw(&self, cache: &canvas::Cache, renderer: &Renderer, _: &Theme, bounds: Rectangle, _: mouse::Cursor) -> Vec<canvas::Geometry> {
        SOFTWARE.store(matches!(renderer, Renderer::Secondary(_)), Ordering::Relaxed);
        vec![cache.draw(renderer, bounds.size(), |frame| {
            const GLOW: f32 = 150.0;
            let r = (bounds.width * 1.5).max(1100.0);
            let center = Point::new(bounds.width * 0.6, bounds.height - 26.0 + r);
            // Свечение: соседние кольца без перекрытия, яркость плавно падает от края планеты.
            let mut d = 0.0;
            while d < GLOW {
                let k = 1.0 - d / GLOW;
                frame.stroke(&Path::circle(center, r + d + 1.0), Stroke::default().with_width(2.0).with_color(Color { a: 0.5 * k * k * k, ..BLUE_HI }));
                d += 2.0;
            }
            let planet = Path::circle(center, r);
            frame.fill(&planet, BG);
            frame.stroke(&planet, Stroke::default().with_width(5.0).with_color(Color { a: 0.55, ..BLUE_HI }));
            frame.stroke(&planet, Stroke::default().with_width(1.5).with_color(Color { a: 0.85, ..Color::WHITE }));
        })]
    }
}

/// Дюны из квадратиков в шапке главной.
pub struct Dunes;

impl canvas::Program<Message> for Dunes {
    type State = canvas::Cache;

    fn draw(&self, cache: &canvas::Cache, renderer: &Renderer, _: &Theme, bounds: Rectangle, _: mouse::Cursor) -> Vec<canvas::Geometry> {
        const CELL: f32 = 8.0;
        const RADIUS: f32 = 28.0;
        vec![cache.draw(renderer, bounds.size(), |frame| {
            let cols = (bounds.width / CELL).ceil() as i32;
            for x in 0..cols {
                let t = x as f32 * CELL / 1000.0;
                // Слева лежит текст, поэтому рельеф начинается с середины.
                let rise = ((x as f32 / cols as f32 - 0.5) * 1.7).max(0.0);
                if rise == 0.0 {
                    continue;
                }
                for (layer, color) in [(0.0, Color::from_rgb8(35, 60, 255)), (1.7, Color::from_rgb8(88, 110, 255)), (3.1, Color::from_rgb8(6, 12, 90))] {
                    let wave = ((t * 6.0 + layer).sin() + (t * 15.0 + layer * 2.0).sin() * 0.35) * 0.5 + 0.6;
                    let top = bounds.height * (1.0 - rise * wave * (1.0 - layer * 0.2));
                    let mut y = (top / CELL).floor() * CELL;
                    while y < bounds.height {
                        // Шахматный край вместо ровного: так переход читается как рельеф.
                        let edge = y - top < CELL * 3.0;
                        let center = Point::new((x as f32 + 0.5) * CELL, y + CELL / 2.0);
                        if in_round_rect(center, bounds.size(), RADIUS - 3.0) && (!edge || (x + (y / CELL) as i32) % 2 == 0) {
                            frame.fill_rectangle(Point::new(x as f32 * CELL, y), Size::new(CELL - 1.0, CELL - 1.0), color);
                        }
                        y += CELL;
                    }
                }
            }
        })]
    }
}

/// Холст обрезается только прямоугольником, поэтому скруглённые углы шапки обходим сами.
fn in_round_rect(p: Point, size: Size, r: f32) -> bool {
    let dx = (r - p.x).max(p.x - (size.width - r)).max(0.0);
    let dy = (r - p.y).max(p.y - (size.height - r)).max(0.0);
    dx * dx + dy * dy <= r * r
}

/// Столбики из квадратиков. Последний столбик — сегодня.
pub struct Squares {
    pub values: Vec<u32>,
    pub cell: f32,
}

impl canvas::Program<Message> for Squares {
    type State = ();

    fn draw(&self, _: &(), renderer: &Renderer, _: &Theme, bounds: Rectangle, _: mouse::Cursor) -> Vec<canvas::Geometry> {
        let mut frame = canvas::Frame::new(renderer, bounds.size());
        if self.values.is_empty() {
            return vec![frame.into_geometry()];
        }
        let step = bounds.width / self.values.len() as f32;
        let w = (step - 3.0).clamp(1.0, self.cell * 2.5);
        let rows = (bounds.height / self.cell).floor() as u32;
        let max = self.values.iter().copied().max().unwrap_or(0).max(1);
        for (i, v) in self.values.iter().enumerate() {
            let filled = if *v == 0 { 0 } else { (v * rows).div_ceil(max) };
            for r in 0..rows {
                let color = if r >= filled {
                    Color { a: 0.05, ..Color::WHITE }
                } else if i + 1 == self.values.len() {
                    Color::WHITE
                } else {
                    BLUE_HI
                };
                frame.fill_rectangle(Point::new(i as f32 * step, bounds.height - (r + 1) as f32 * self.cell), Size::new(w, self.cell - 3.0), color);
            }
        }
        vec![frame.into_geometry()]
    }
}

pub fn squares<'a>(values: Vec<u32>, cell: f32, height: f32) -> El<'a> {
    canvas::Canvas::new(Squares { values, cell }).width(Fill).height(height).into()
}

/// Строка движения трека: сыгранная часть волной, свечение растёт с громкостью. Щелчок и протяжка перематывают.
pub struct Wave {
    pub played: f32,
    pub level: f32,
    pub phase: f32,
}

impl canvas::Program<Message> for Wave {
    type State = bool; // идёт протяжка

    fn update(&self, dragging: &mut bool, event: &Event, bounds: Rectangle, cursor: mouse::Cursor) -> Option<canvas::Action<Message>> {
        let at = |p: Point| Message::Seek(((p.x - bounds.x) / bounds.width).clamp(0.0, 1.0));
        match event {
            Event::Mouse(mouse::Event::ButtonPressed(mouse::Button::Left)) => {
                let p = cursor.position_over(bounds)?;
                *dragging = true;
                Some(canvas::Action::publish(at(p)).and_capture())
            }
            Event::Mouse(mouse::Event::CursorMoved { position }) if *dragging => Some(canvas::Action::publish(at(*position)).and_capture()),
            Event::Mouse(mouse::Event::ButtonReleased(mouse::Button::Left)) if *dragging => {
                *dragging = false;
                Some(canvas::Action::capture())
            }
            _ => None,
        }
    }

    fn draw(&self, _: &bool, renderer: &Renderer, _: &Theme, bounds: Rectangle, _: mouse::Cursor) -> Vec<canvas::Geometry> {
        let mut frame = canvas::Frame::new(renderer, bounds.size());
        let mid = bounds.height / 2.0;
        let x = self.played.clamp(0.0, 1.0) * bounds.width;
        let rest = Path::line(Point::new(x, mid), Point::new(bounds.width, mid));
        frame.stroke(&rest, Stroke::default().with_width(3.0).with_color(Color { a: 0.18, ..Color::WHITE }).with_line_cap(canvas::LineCap::Round));
        let height = 1.5 + self.level * (mid - 8.0);
        let y = |px: f32| {
            // К краям волна затихает, чтобы сойтись с прямой линией.
            let fade = (px.min(x - px) / 24.0).clamp(0.0, 1.0);
            mid + (px * 0.09 + self.phase).sin() * height * fade
        };
        let wave = Path::new(|p| {
            p.move_to(Point::new(0.0, mid));
            let mut px = 0.0;
            while px < x {
                p.line_to(Point::new(px, y(px)));
                px += 2.0;
            }
            p.line_to(Point::new(x, mid));
        });
        for (width, alpha) in [(16.0, 0.07), (10.0, 0.13), (6.0, 0.25)] {
            frame.stroke(&wave, Stroke::default().with_width(width).with_color(Color { a: alpha * (0.4 + self.level), ..BLUE_HI }));
        }
        frame.stroke(&wave, Stroke::default().with_width(3.0).with_color(Color::from_rgb8(88, 110, 255)));
        frame.fill(&Path::circle(Point::new(x.clamp(6.0, (bounds.width - 6.0).max(6.0)), mid), 6.0), Color::WHITE);
        vec![frame.into_geometry()]
    }

    fn mouse_interaction(&self, _: &bool, bounds: Rectangle, cursor: mouse::Cursor) -> mouse::Interaction {
        if cursor.is_over(bounds) { mouse::Interaction::Pointer } else { mouse::Interaction::default() }
    }
}

pub fn hero<'a>(content: impl Into<El<'a>>) -> El<'a> {
    let back = canvas::Canvas::new(Dunes).width(Fill).height(Fill);
    let bottom = Color::from_rgb8(14, 30, 180);
    let top = container(iced::widget::stack![back, container(content).padding([30, 34]).align_y(Alignment::End).height(Fill)])
        .width(Fill)
        .height(Fill)
        .style(move |_| container::Style { background: Some(down(BLUE, bottom)), border: border(28, LINE), ..Default::default() });
    lit(top, 28.0, bottom, 0.55).width(Fill).height(210).into()
}

pub fn cover(_: &Theme) -> container::Style {
    container::Style { background: Some(down(BLUE_HI, Color::from_rgb8(14, 30, 180))), border: border(14, Color::TRANSPARENT), ..Default::default() }
}

/// Удаление в два нажатия: сначала вопрос, потом само действие.
pub fn confirm<'a>(asked: Option<&str>, key: &str, label: &'a str, message: Message) -> El<'a> {
    if asked == Some(key) {
        row![btn("Точно удалить", Kind::Danger, message), btn("Отмена", Kind::Quiet, Message::Confirm(None))].spacing(8).into()
    } else {
        btn(label, Kind::Quiet, Message::Confirm(Some(key.to_owned()))).into()
    }
}
