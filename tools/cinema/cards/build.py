"""Draw the promotion cards that go inside Lauh-Mukut (open, interval, song, end) as 1920x1080 pictures. Needs playwright, Chrome and segno.
   python3 tools/cinema/cards/build.py      Every link is roamwise.co.in/lauhmukut, so one page can change what a viewer is offered later. Only for the RoamWise copy: streaming stores refuse links and promotion. No prices here: they change."""
import base64, pathlib, segno
from playwright.sync_api import sync_playwright
HERE = pathlib.Path(__file__).parent; ROOT = HERE.parents[2]
LINK = 'https://roamwise.co.in/lauhmukut/?via=film'
qr = segno.make(LINK, error='m').svg_inline(border=3, omitsize=True, dark='#0b0908', light='#f3e9df')
pic = lambda n: 'data:image/webp;base64,' + base64.b64encode((ROOT / 'lauhmukut/img' / n).read_bytes()).decode()
CSS = """*{box-sizing:border-box;margin:0}body{width:1920px;height:1080px;overflow:hidden;color:#f3e9df;font:500 40px/1.35 'DM Sans'}
.full{position:absolute;inset:0;background:#0b0908}.full img.bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.34}
.in{position:absolute;left:150px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;gap:26px}
.dn{font:600 62px/1.3 'Noto Sans Devanagari';color:#e2703a}h1{font:800 150px/1 'DM Sans';letter-spacing:-.02em}h2{font:800 76px/1.05 'DM Sans';letter-spacing:-.01em;max-width:1080px;font-size:76px}
.site{font:700 56px/1.2 'DM Sans';color:#e0b169}.small{font-size:30px;color:#cbbbae}.qr{position:absolute;right:150px;top:50%;transform:translateY(-50%);text-align:center;width:440px}.qr svg{width:440px;height:440px;display:block;border-radius:22px;margin-bottom:18px}
ul{list-style:none;padding:0;display:grid;gap:16px;font-size:42px}li b{color:#e0b169}
.tag{position:absolute;right:70px;top:64px;display:flex;align-items:center;gap:22px;background:rgba(11,9,8,.8);border-radius:20px;padding:18px 28px;font-size:30px;line-height:1.3}.tag b{display:block;font:700 34px/1.25 'DM Sans';color:#e0b169}.tag svg{width:250px;height:250px;display:block;border-radius:10px}"""
CARDS = {
 'open': f'<div class="full"><img class="bg" src="{pic("hero.webp")}"><div class="in"><p class="dn" lang="kfy">लौह-मुकुट</p><h1>Lauh-Mukut</h1><p>A Kumaoni film made in Almora by Mohit Pandey</p><p class="site">roamwise.co.in/lauhmukut</p><p class="small">Official home of the film. © 2027 Mohit Pandey. All rights reserved.</p></div></div>',
 'song': '<div class="tag"><p><b>♪ Keep this song</b>Spotify and YouTube Music<br>roamwise.co.in/lauhmukut</p></div>',
 'interval': f'<div class="tag">{qr}<p><b>Wear the film</b>T-shirts, mugs and posters<br>roamwise.co.in/lauhmukut</p></div>',
 'end': f'<div class="full"><img class="bg" src="{pic("crown.webp")}"><div class="in"><h2>Did this film stay with you?</h2><ul><li><b>Get a ticket</b> if you watched a copy</li><li><b>Wear it:</b> T-shirts, mugs and posters</li><li><b>Hear it:</b> the songs, in Kumaoni</li><li><b>Come and see it:</b> plan a trip to Kumaon</li></ul><p class="site">roamwise.co.in/lauhmukut</p><p class="small" style="max-width:1000px">One person in Almora made this. Your support makes the next film. © 2027 Mohit Pandey</p></div><div class="qr">{qr}<p class="small">Scan with your phone camera</p></div></div>'}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg = b.new_page(viewport={'width': 1920, 'height': 1080})
    for name, html in CARDS.items():
        pg.set_content(f'<meta charset="utf-8"><style>{CSS}</style>{html}'); pg.evaluate('document.fonts.ready'); pg.wait_for_timeout(400)
        pg.screenshot(path=str(HERE / f'{name}.png'), omit_background=name in ('song', 'interval'))
    b.close()
