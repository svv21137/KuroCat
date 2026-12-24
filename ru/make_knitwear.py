"""Упаковать правки work/ (носочки и подстилка) в якорные замены для ru/features.py.

python make_knitwear.py <work_repo> <base_commit> <kurocat-ru/ru>
- изменённые файлы -> <ru>/knitwear.json: [{file, old, new}], каждая old встречается ровно 1 раз
  в тексте на момент применения (замены идут сверху вниз);
- новые файлы -> <ru>/knitwear/<path>;
- самопроверка: применяет замены к базе и сравнивает с work.
"""
import difflib, json, pathlib, shutil, subprocess, sys

work, base, ru = pathlib.Path(sys.argv[1]), sys.argv[2], pathlib.Path(sys.argv[3])


def git(*a):
    return subprocess.run(['git', *a], cwd=work, capture_output=True, text=True, check=True).stdout


changed = [l for l in git('diff', '--name-only', base).splitlines() if l]
new_files = [l for l in git('ls-files', '--others', '--exclude-standard').splitlines() if l]
SKIP = ('node_modules', 'dist/', 'src/kuroRoom.ts')
changed = [f for f in changed if not f.startswith(SKIP)]
new_files = [f for f in new_files if not f.startswith(SKIP)]


def lines(s):
    # как читает features.py: \r\n -> \n; режем только по \n (splitlines режет и по \u2028)
    s = s.replace('\r\n', '\n').replace('\r', '\n')
    out = [l + '\n' for l in s.split('\n')]
    out[-1] = out[-1][:-1]
    return out if out[-1] else out[:-1]


def hunks_for(path):
    a = lines(subprocess.run(['git', 'show', f'{base}:{path}'], cwd=work, capture_output=True, check=True).stdout.decode('utf-8'))
    b = lines((work / path).read_bytes().decode('utf-8'))
    groups = []
    for g in difflib.SequenceMatcher(None, a, b, autojunk=False).get_grouped_opcodes(3):
        groups.append([g[0][1], g[-1][2], g[0][3], g[-1][4]])  # i1, i2, j1, j2
    out, text = [], ''.join(a)
    k = 0
    while k < len(groups):
        i1, i2, j1, j2 = groups[k]
        while True:
            old, new = ''.join(a[i1:i2]), ''.join(b[j1:j2])
            if old and text.count(old) == 1:
                break
            lo = groups[k - 1][1] if k else 0
            hi = groups[k + 1][0] if k + 1 < len(groups) else len(a)
            if i1 > lo:
                i1 -= 1; j1 -= 1
            elif i2 < hi:
                i2 += 1; j2 += 1
            elif k + 1 < len(groups):  # упёрлись в соседа: слить
                i2, j2 = groups[k + 1][1], groups[k + 1][3]
                del groups[k + 1]
            else:
                raise SystemExit(f'{path}: не получилось сделать уникальный якорь')
        groups[k] = [i1, i2, j1, j2]
        text = text.replace(old, new)
        out.append({'file': path, 'old': old, 'new': new})
        k += 1
    assert text == ''.join(b), path
    return out


hunks = [h for f in changed for h in hunks_for(f)]
(ru / 'knitwear.json').write_text(json.dumps(hunks, ensure_ascii=False, indent=1), encoding='utf-8')
dst = ru / 'knitwear'
if dst.exists():
    shutil.rmtree(dst)
for f in new_files:
    (dst / f).parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(work / f, dst / f)
print(f'замен: {len(hunks)} в {len(changed)} файлах; новых файлов: {len(new_files)}')
for f in changed:
    print('  ~', f)
for f in new_files:
    print('  +', f)
