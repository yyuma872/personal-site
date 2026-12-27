//! Воспроизведение: звуковое устройство открывается при первом треке.

use std::io::Cursor;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::time::Duration;

use rodio::source::SeekError;
use rodio::{ChannelCount, Decoder, DeviceSinkBuilder, DeviceSinkError, MixerDeviceSink, Player, SampleRate, Source, cpal};

#[derive(Default)]
pub struct Audio {
    output: Option<(MixerDeviceSink, Player)>,
    level: Arc<AtomicU32>,
    /// Устройство пропало: выдернули наушники, перезапустился звуковой сервер.
    broken: Arc<AtomicBool>,
}

impl Audio {
    /// Открывает устройство по умолчанию. С этими тремя ошибками поток играет дальше, остальные требуют открыть его заново.
    fn open(&self) -> Result<(MixerDeviceSink, Player), DeviceSinkError> {
        self.broken.store(false, Ordering::Relaxed);
        let broken = self.broken.clone();
        let on_error = move |e: cpal::Error| {
            if !matches!(e.kind(), cpal::ErrorKind::Xrun | cpal::ErrorKind::DeviceChanged | cpal::ErrorKind::RealtimeDenied) {
                broken.store(true, Ordering::Relaxed);
            }
        };
        let mut sink = DeviceSinkBuilder::from_default_device()?.with_error_callback(on_error).open_stream()?;
        sink.log_on_drop(false);
        let player = Player::connect_new(sink.mixer());
        Ok((sink, player))
    }

    /// Правда один раз, если устройство пропало. Следующий `play` откроет его заново.
    pub fn take_failure(&mut self) -> bool {
        let failed = self.broken.swap(false, Ordering::Relaxed);
        if failed {
            self.output = None;
        }
        failed
    }

    pub fn play(&mut self, bytes: Vec<u8>, volume: f32) -> Result<(), String> {
        let len = bytes.len() as u64;
        let source = Decoder::builder()
            .with_data(Cursor::new(bytes))
            .with_byte_len(len)
            .with_seekable(true)
            .build()
            .map_err(|_| "Этот формат приложение не играет (подходят MP3, M4A, FLAC, WAV, OGG Vorbis)".to_owned())?;
        if self.output.is_none() || self.broken.load(Ordering::Relaxed) {
            self.output = None;
            self.output = Some(self.open().map_err(|_| "Не нашлось звуковое устройство".to_owned())?);
        }
        if let Some((_, player)) = &self.output {
            player.stop();
            player.set_volume(volume);
            player.append(Meter { inner: source, level: self.level.clone(), sum: 0.0, n: 0 });
            player.play();
        }
        Ok(())
    }

    fn player(&self) -> Option<&Player> {
        self.output.as_ref().map(|(_, p)| p)
    }

    pub fn toggle(&self) {
        if let Some(p) = self.player() {
            if p.is_paused() { p.play() } else { p.pause() }
        }
    }

    pub fn stop(&self) {
        if let Some(p) = self.player() {
            p.stop();
        }
    }

    pub fn playing(&self) -> bool {
        self.player().is_some_and(|p| !p.is_paused() && !p.empty())
    }

    pub fn ended(&self) -> bool {
        self.player().is_some_and(Player::empty)
    }

    pub fn position(&self) -> f32 {
        self.player().map_or(0.0, |p| p.get_pos().as_secs_f32())
    }

    pub fn seek(&self, seconds: f32) {
        if let Some(p) = self.player() {
            let _ = p.try_seek(Duration::from_secs_f32(seconds.max(0.0)));
        }
    }

    pub fn set_volume(&self, volume: f32) {
        if let Some(p) = self.player() {
            p.set_volume(volume);
        }
    }

    /// Громкость звучащего места, 0..1: от неё зависят высота и свечение волны.
    pub fn level(&self) -> f32 {
        if self.playing() { f32::from_bits(self.level.load(Ordering::Relaxed)) } else { 0.0 }
    }
}

/// Пропускает звук без изменений и считает его громкость.
struct Meter<S> {
    inner: S,
    level: Arc<AtomicU32>,
    sum: f32,
    n: u32,
}

const WINDOW: u32 = 4096;

impl<S: Source> Iterator for Meter<S> {
    type Item = rodio::Sample;

    fn next(&mut self) -> Option<Self::Item> {
        let sample = self.inner.next()?;
        self.sum += sample * sample;
        self.n += 1;
        if self.n == WINDOW {
            let rms = (self.sum / WINDOW as f32).sqrt();
            self.level.store((rms * 2.5).min(1.0).to_bits(), Ordering::Relaxed);
            (self.sum, self.n) = (0.0, 0);
        }
        Some(sample)
    }
}

impl<S: Source> Source for Meter<S> {
    fn current_span_len(&self) -> Option<usize> {
        self.inner.current_span_len()
    }
    fn channels(&self) -> ChannelCount {
        self.inner.channels()
    }
    fn sample_rate(&self) -> SampleRate {
        self.inner.sample_rate()
    }
    fn total_duration(&self) -> Option<Duration> {
        self.inner.total_duration()
    }
    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.inner.try_seek(pos)
    }
}
