# Аудио: источники и лицензии

## Музыка радиостанций (рантайм)

Треки предоставлены владельцем проекта:

- `music_station_1_synthwave.ogg` (130 с)
- `music_station_2_latin.ogg` (141 с)
- `music_station_3_rock.ogg` (207 с)

Исходники: `art-src/audio/music/source/`. Лицензия/атрибуция — на стороне
владельца проекта. Файлы не перекодировались; в меню принудительно играет
станция 1, в заезде — сохранённая станция.

## Двигатель (рантайм)

Два лупа предоставлены владельцем проекта; `sfx_engine_low_loop.wav` обновлён
5 декабря 2026:

- `sfx_engine_idle_loop.wav`
- `sfx_engine_low_loop.wav` (2.86 с после обработки)

`sfx_engine_mid_loop.ogg` и `sfx_engine_high_loop.ogg` остаются в архиве
`source/` и в рантайм не входят.

Четвёртый исходник `sfx_engine_high_loop.ogg` остаётся в
`source/user-4layer/` и в сборку не входит.

Исходники рантайма: `art-src/audio/engine/source/user-3layer/`.

Исходники: `art-src/audio/engine/source/user-4layer/`.
Лицензия и требования к атрибуции — на стороне владельца проекта; сторонний
кредит в интерфейсе не показывается, пока источник не подтверждён.

### Что изменено при подготовке

- DC removal и high-pass 35 Гц;
- equal-power кроссфейд хвоста в начало (5 мс `idle`, 40 мс `low`);
- круговой ресемпл в 48 кГц;
- громкость выровнена по RMS после high-pass 120 Гц (то, что реально
  воспроизводит телефонный динамик), пик ≤ −0.7 dBFS;
- повторная упаковка в WAV PCM 16-bit, 48 кГц моно (браузер декодирует без
  ресемплинга; контекст игры фиксируется на 48 кГц).

Скрипт: `tools/prepare-engine-samples.py`.

## Свист шин, сирена, нитро (рантайм)

Файлы предоставлены владельцем проекта 3 декабря 2026:

- `sfx_skid_small_loop.ogg`
- `sfx_skid_big_loop.ogg`
- `sfx_siren_far_loop.ogg`
- `sfx_siren_close_loop.ogg`
- `sfx_nitro_loop.ogg`

Исходники: `art-src/audio/sfx/source/`. Лицензия/атрибуция — на стороне
владельца проекта.

Обработка (`tools/prepare-sfx-samples.py`):

- downmix в моно (каналы коррелированы), DC removal;
- high-pass: шины 180 Гц, сирена/нитро 80 Гц;
- лупы: equal-power кроссфейд хвоста в начало (5 мс шины, 10 мс close,
  300 мс far) и круговой ресемпл 48 кГц;
- громкость лупов выровнена по RMS после high-pass 120 Гц (0.075);
- нитро — one-shot, пик 0.85, обычный ресемпл 48 кГц.

## Удары, реквизит, доставка, звезда, отсчёт, BUSTED (рантайм)

One-shot файлы предоставлены владельцем проекта:

- `sfx_impact_{1,2,3}.ogg`
- `sfx_prop_break.ogg`
- `sfx_prop_palm_break.ogg`
- `sfx_prop_light_break.ogg`
- `sfx_delivery.ogg`, `sfx_delivery_style.ogg`
- `sfx_star_up.ogg`
- `sfx_pickup_star.ogg`, `sfx_pickup_heart.ogg`, `sfx_pickup_nitro.ogg`
- `sfx_radio_switch.ogg`, `sfx_radio_denied.ogg`
- `sfx_ui_click.ogg`, `sfx_ui_confirm.ogg`, `sfx_ui_denied.ogg`, `sfx_purchase.ogg`
- `sfx_countdown.ogg`
- `sfx_finish_busted.ogg`

Исходники: `art-src/audio/sfx/source/`; лицензия — на стороне владельца.

Обработка (`tools/prepare-oneshot-sfx.py`): downmix в моно для коррелированных
каналов (доставка и `sfx_pickup_star` остаются стерео), DC/high-pass 30 Гц,
ресемпл 48 кГц, нормализация пика −1.4 dBFS, фейды 1/10 мс.

## AAC-фолбэки для iOS (рантайм)

Рядом с каждым `.ogg` лежит `.m4a` (AAC, 64 кбит/с, 48 кГц) — Safari на iOS
не всегда умеет Ogg Vorbis. Файлы собираются командой
`python tools/prepare-audio-fallbacks.py` (PyAV/FFmpeg). Ogg остаётся основным
форматом для Chrome/Firefox/Яндекс Браузера.

## Архив: vinish.dev (CC BY 4.0)

Предыдущий набор был собран из бесплатных лупов
https://vinish.dev/free-sound-effects/car-engine-loops
(`Car Engine - Idle / Cruising / High Revs`), лицензия **CC BY 4.0**.
В текущем рантайме не используется; исходники лежат в
`art-src/audio/engine/source/vinish/`, обработчик — `prepare-vinish.py`.

Если этот набор снова попадёт в игру, обязателен кредит:

> Engine SFX: vinish.dev — Car Engine Loops, CC BY 4.0.
> https://vinish.dev/free-sound-effects/car-engine-loops

## Референсы, предоставленные владельцем проекта

`art-src/audio/engine/source/*.ogg` — файлы, которые присылал заказчик для
сравнения. В сборку не попадают.

## Синтетический экспериментальный набор

`art-src/audio/engine/synthetic/` — процедурный движок из
`tools/gen-engine-sound.py`. В рантайме не используется, оставлен как
детерминированный фолбэк и референс. Права — у проекта.
