#!/usr/bin/env python3
"""WordPressに貼る文面を作る。  python3 site/wp_bun.py <中継係のアドレスのID> <none|video> <出力>

WordPressは空の行を段落（<p>）に変えることがあり、プログラムの中に入ると動かなくなる（2026-12-28 に下書きで発生）。
そのため、空の行・説明の書き込み・行頭の字下げを取り除いて書き出す。
"""
import pathlib, re, sys
gid, mode, out = sys.argv[1:4]
U = 'https://takahamanaoki.com/wp-content/uploads/2026/12/'  # 動画を入れた年月。変わったら直す
s = (pathlib.Path(__file__).parent / 'ai-takahama.html').read_text()
def rep(a, b):
    global s
    assert s.count(a) == 1, a
    s = s.replace(a, b)
rep('ここに中継係のアドレス', gid)
if mode == 'video':
    rep("MODE: 'none'", "MODE: 'video'")
    rep("VIDEO: { idle: '', think: '', talk: '', poster: '' }",
        "VIDEO: { idle: '%sat-idle.mp4', think: '%sat-think.mp4', talk: '%sat-talk.mp4', poster: '%sat-poster.jpg' }" % (U, U, U, U))
s = re.sub(r'<!--.*?-->', '', s, flags=re.S)
s = re.sub(r'/\*.*?\*/', '', s, flags=re.S)
s = re.sub(r'(^|\s)//[^\n]*', r'\1', s)  # 行末の説明（https:// は前が空白でないので残る）
s = '\n'.join(l.strip() for l in s.split('\n') if l.strip()) + '\n'
pathlib.Path(out).write_text(s)
