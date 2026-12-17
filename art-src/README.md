# Исходники графики

Здесь лежат **мастера**, а не рантайм-ассеты: `.blend`, `.psd`, исходные PNG под
рендер, контактные листы. Эта папка **не попадает в `dist/`** и в архив Яндекс Игр.

Правило:

- `art-src/` — исходники и промежуточные PNG;
- `public/assets/atlas/` — только упакованные WebP-атласы + JSON, которые грузит игра;
- `src/content/visuals.ts` — ключ → кадр/пивот;
- `src/assets/manifest.ts` — список файлов атласов.

Мастера лучше хранить через Git LFS или внешний арт-репозиторий: PNG под 2048×2048
быстро раздувают историю Git.

## Звук

- `art-src/audio/music/source/` — исходные треки радиостанций (не шумят в сборке);
  рантайм-копии лежат в `public/assets/audio/` и стримятся через `<audio>`.
- `art-src/audio/engine/` — WAV-мастера двух слоёв двигателя, их спектрограммы,
  9-секундный монтаж `engine-layers-preview.ogg` и `source/` с рантайм-исходниками
  `user-3layer/`, архивным `user-4layer/` (включая неиспользуемые `mid`/`high`) и набором
  vinish (не шумят в сборке).
- Рантайм-файлы готовятся командой `python tools/prepare-engine-samples.py` из
  `source/user-3layer/` и кладутся в `public/assets/audio/` как WAV 48 кГц:
  кроссфейд хвоста в начало, круговой ресемпл, выравнивание по audible RMS (HP 120 Гц).
- `art-src/audio/sfx/` — мастера и превью свиста шин, сирены, нитро и one-shot
  звуков; рантайм готовится `python tools/prepare-sfx-samples.py` (лупы) и
  `python tools/prepare-oneshot-sfx.py` (удары, доставка, звезда, отсчёт, BUSTED)
  из `source/`.
- `tools/gen-engine-sound.py` — экспериментальный синтетический набор в
  `art-src/audio/engine/synthetic/`; в рантайме не используется, оставлен как
  детерминированный фолбэк.
