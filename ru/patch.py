#!/usr/bin/env python3
"""Накладывает русский перевод на исходники KuroCat.

Запуск: python ru/patch.py <папка_с_исходниками_KuroCat> <владелец/репозиторий_форка>

1. Заменяет китайские фразы, вписанные прямо в код, по словарю ru/dict.json.
2. Перенаправляет автообновление на релизы форка.
3. Пишет ru/missing.json — фразы, которых ещё нет в словаре (их надо перевести).
"""
import json
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parent
app = pathlib.Path(sys.argv[1]).resolve()
fork = sys.argv[2]

SKIP = ('locales/', 'agentCompanionLabel.ts', 'mcp.rs', 'test', 'I18n.ts', 'i18n.ts', 'android', 'src-kylin', 'node_modules', 'dist/', 'target/')
RUN = re.compile(r"[^'\"`<>\n]*[\u4e00-\u9fff][^'\"`<>\n]*")
CJK = re.compile(r'[\u4e00-\u9fff]')
# Строки таблиц, где китайский — это законный вариант для zh-CN/zh-TW: их не трогаем.
ZH_LINE = re.compile(r"'zh-(CN|TW)'\s*:|\bzh(CN|TW|Hant|Hans)?\s*:|zh_?(CN|TW)\s*:")
TS_PH = re.compile(r'\$\{[^}]*\}')
RS_PH = re.compile(r'\{[^{}]*\}')


def files():
    for ext in ('*.ts', '*.html', '*.rs'):
        for p in app.rglob(ext):
            rel = p.relative_to(app).as_posix()
            if not any(s in rel for s in SKIP):
                yield p, rel


def safe(value: str, key: str, ext: str):
    """Перевод нельзя вставлять, если он ломает кавычки или подстановки — тогда None."""
    v = value.replace('\\', '/').replace("'", '’').replace('"', '”').replace('`', '’')
    if ext == '.html':
        v = v.replace('<', '‹').replace('>', '›')
    ph = RS_PH if ext == '.rs' else TS_PH
    if sorted(ph.findall(key)) != sorted(ph.findall(v)):
        return None
    if ext == '.rs' and (v.count('{') != key.count('{') or v.count('}') != key.count('}')):
        return None
    return v


def main():
    d = json.loads((HERE / 'dict.json').read_text(encoding='utf8'))
    missing, done, bad = {}, 0, []
    for p, rel in files():
        text = p.read_text(encoding='utf8', errors='surrogateescape')
        if not CJK.search(text):
            continue
        ext = p.suffix
        out, changed, block = [], False, False
        for line in text.split('\n'):
            st = line.strip()
            if block:
                block = '*/' not in st
                out.append(line); continue
            if st.startswith('/*') and '*/' not in st:
                block = True
            if block or st.startswith(('//', '*', '/*', '<!--', '///')) or ZH_LINE.search(line) or len(line) > 3000:
                out.append(line); continue
            code = re.sub(r'\s//\s.*$', '', line)
            for m in RUN.finditer(code):
                k = m.group(0).strip()
                if not CJK.search(k):
                    continue
                if k in d and d[k]:
                    v = safe(d[k], k, ext)
                    if v is None:
                        bad.append(k); continue
                    line = line.replace(k, v, 1); changed = True; done += 1
                else:
                    missing.setdefault(rel, []).append(k)
            out.append(line)
        if changed:
            p.write_text('\n'.join(out), encoding='utf8', errors='surrogateescape')

    # Автообновление — с релизов форка (все три источника; ответ в формате GitHub Releases API).
    api = f'https://api.github.com/repos/{fork}/releases/latest'
    dl = f'https://github.com/{fork}/releases/download'
    repl = {
        'https://kurocat.org/releases/latest.json': api,
        'https://cnb.cool/kurocat/KuroCat/-/git/raw/main/latest.json': api,
        'https://api.github.com/repos/qianyiai/KuroCat/releases/latest': api,
        'https://cnb.cool/kurocat/KuroCat/-/releases/download': dl,
        'https://github.com/qianyiai/KuroCat/releases': f'https://github.com/{fork}/releases',
        '"https://kurocat.org/releases"': f'"{dl}"',
    }
    for p, rel in files():
        t = p.read_text(encoding='utf8', errors='surrogateescape')
        n = t
        for a, b in repl.items():
            n = n.replace(a, b)
        if n != t:
            p.write_text(n, encoding='utf8', errors='surrogateescape')
    upd = (app / 'src-tauri/src/updater.rs').read_text(encoding='utf8')
    assert api in upd and 'qianyiai' not in upd.split('fn ')[0], 'адреса обновления не подменились'

    (HERE / 'missing.json').write_text(json.dumps(missing, ensure_ascii=False, indent=1), encoding='utf8')
    print(f'переведено {done}, без перевода {sum(map(len, missing.values()))}, отклонено {len(bad)}')
    for k in bad[:20]:
        print('  отклонено (кавычки/подстановки):', k[:80])


main()
