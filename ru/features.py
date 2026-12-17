"""Русская сборка: свои функции поверх свежего кода автора.

python ru/features.py <app_dir>
- копирует ru/features/** в приложение;
- вставляет пару строк-крючков по якорям (если якорь пропал — падаем, чтобы не выпустить сломанную сборку);
- поднимает версию до X.Y.(Z*100+BUILD), чтобы автообновление видело русские пересборки.
"""
import json, pathlib, re, shutil, sys

app = pathlib.Path(sys.argv[1])
here = pathlib.Path(__file__).parent


def edit(rel, old, new, count=1):
    p = app / rel
    s = p.read_text(encoding='utf-8')
    assert s.count(old) == count, f'{rel}: якорь не найден ровно {count} раз: {old[:60]!r}'
    p.write_text(s.replace(old, new), encoding='utf-8')


# 1. новые файлы
for f in (here / 'features').rglob('*'):
    if f.is_file():
        dst = app / f.relative_to(here / 'features')
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(f, dst)

# 2. комнатка
edit('src/main.ts',
     "import { TeaserWandController } from './teaserWandController';",
     "import { TeaserWandController } from './teaserWandController';\nimport { initKuroRoom } from './kuroRoom';")
edit('src/main.ts',
     "let active3d = false;\n",
     "let active3d = false;\n"
     "initKuroRoom({\n"
     "  getCat: () => (active3d ? engine3d : engine),\n"
     "  isBusy: () => fishingSnapshot.active || cafeModeActive || pianoModeActive || activeVisitCoopGame !== null,\n"
     "});\n")
edit('src/menuMain.ts', "import './style.css';", "import './style.css';\nimport './kuroRoomMenu';")
edit('menu.html',
     '                  <button\n                    class="companion-mini-pill companion-worry-pill"',
     '                  <button class="companion-mini-pill" id="btn-kuro-room" type="button" aria-pressed="false"'
     ' title="Комнатка: кот отдыхает на лежанке и играет с шариком">\n'
     '                    <span aria-hidden="true">🏠</span>\n'
     '                    <span>Комнатка</span>\n'
     '                  </button>\n'
     '                  <button\n                    class="companion-mini-pill companion-worry-pill"')

# 3. пианино: mp4/mp3/wav → ноты
edit('piano-menu.html', 'accept=".mid,.midi,.json"', 'accept=".mid,.midi,.json,.mp4,.m4a,.mp3,.wav,.ogg,.webm,.mov,.aac,.flac"')
edit('src/piano/catPianoDesktop.ts', "fileInput.accept = '.mid,.midi,.json';",
     "fileInput.accept = '.mid,.midi,.json,' + AUDIO_FILE_ACCEPT;")
edit('src/piano/catPianoDesktop.ts',
     "      if (lower.endsWith('.mid') || lower.endsWith('.midi')) {\n        const buf = await file.arrayBuffer();\n        imported = parseStandardMidiFile(buf, file.name);",
     "      if (AUDIO_FILE_RE.test(lower)) {\n        imported = parseStandardMidiFile(await audioFileToMidi(file), file.name.replace(/\\.[^.]+$/, '.mid'));\n"
     "      } else if (lower.endsWith('.mid') || lower.endsWith('.midi')) {\n        const buf = await file.arrayBuffer();\n        imported = parseStandardMidiFile(buf, file.name);")
s = (app / 'src/piano/catPianoDesktop.ts').read_text(encoding='utf-8')
(app / 'src/piano/catPianoDesktop.ts').write_text(
    "import { AUDIO_FILE_ACCEPT, AUDIO_FILE_RE, audioFileToMidi } from './audioToMidi';\n" + s, encoding='utf-8')
edit('src/piano/pianoMenuMain.ts',
     "        const isMidi = lower.endsWith('.mid') || lower.endsWith('.midi');\n        let data: string;\n        if (isMidi) {\n          const buf = await file.arrayBuffer();",
     "        const isAudio = AUDIO_FILE_RE.test(lower);\n        const isMidi = isAudio || lower.endsWith('.mid') || lower.endsWith('.midi');\n        let data: string;\n        if (isMidi) {\n"
     "          if (isAudio) setLocalHint('🎧 Слушаю запись и подбираю ноты…', false);\n"
     "          const buf = isAudio ? await audioFileToMidi(file) : await file.arrayBuffer();")
edit('src/piano/pianoMenuMain.ts',
     "          name: file.name,\n          kind: isMidi ? 'midi' : 'json',",
     "          name: isAudio ? file.name.replace(/\\.[^.]+$/, '.mid') : file.name,\n          kind: isMidi ? 'midi' : 'json',")
s = (app / 'src/piano/pianoMenuMain.ts').read_text(encoding='utf-8')
(app / 'src/piano/pianoMenuMain.ts').write_text(
    "import { AUDIO_FILE_RE, audioFileToMidi } from './audioToMidi';\n" + s, encoding='utf-8')

# 4. вязание шапки и шарфа: 15 минут вместо 90
edit('src/knittingState.ts', 'export const KNITTING_TARGET_SECONDS = 90 * 60;', 'export const KNITTING_TARGET_SECONDS = 15 * 60;')
edit('src/knittingState.ts', 'export const KNITTING_SCARF_TARGET_SECONDS = 90 * 60;', 'export const KNITTING_SCARF_TARGET_SECONDS = 15 * 60;')

# 4б. вязаные носочки и подстилка (ru/knitwear.json + ru/knitwear/**, собирает make_knitwear.py).
# Всё или ничего: если у автора поменялся код и якорь пропал — функция пропускается, сборка идёт дальше.
kw_texts, kw_err = {}, None
for h in json.loads((here / 'knitwear.json').read_text(encoding='utf-8')):
    s = kw_texts.get(h['file'])
    if s is None:
        s = (app / h['file']).read_text(encoding='utf-8')
    if s.count(h['old']) != 1:
        kw_err = f"{h['file']}: {h['old'][:60]!r}"
        break
    kw_texts[h['file']] = s.replace(h['old'], h['new'])
if kw_err:
    print('ВНИМАНИЕ: носочки и подстилка пропущены, якорь не найден:', kw_err)
else:
    for rel, s in kw_texts.items():
        (app / rel).write_text(s, encoding='utf-8')
    for f in (here / 'knitwear').rglob('*'):
        if f.is_file():
            dst = app / f.relative_to(here / 'knitwear')
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(f, dst)
    print(f'носочки и подстилка: {len(kw_texts)} файлов')

# 5. версия
build = int((here / 'BUILD').read_text().strip())
pkg = json.loads((app / 'package.json').read_text(encoding='utf-8'))
up = pkg['version']
a, b, c = (int(x) for x in up.split('.')[:3])
ver = f'{a}.{b}.{c * 100 + build}'
for rel, pat in [('package.json', r'("version":\s*")' + re.escape(up) + '"'),
                 ('src-tauri/tauri.conf.json', r'("version":\s*")' + re.escape(up) + '"'),
                 ('src-tauri/Cargo.toml', r'(\nversion = ")' + re.escape(up) + '"'),
                 ('src-tauri/Cargo.lock', r'(name = "kuro-cat-pet"\nversion = ")' + re.escape(up) + '"')]:
    p = app / rel
    s, n = re.subn(pat, lambda m: m.group(1) + ver + '"', p.read_text(encoding='utf-8'), count=1)
    assert n == 1, f'{rel}: версия {up} не найдена'
    p.write_text(s, encoding='utf-8')
print(f'функции добавлены, версия {up} -> {ver}')
