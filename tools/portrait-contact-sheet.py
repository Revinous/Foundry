from pathlib import Path
from playwright.sync_api import sync_playwright
import sys
p=Path(sys.argv[1]).resolve()
html='<style>body{margin:0;display:grid;grid-template-columns:repeat(3,1fr);gap:3px;background:#222}img{width:100%}</style>'
for name in ['front','three','side','opposite','relight','rear']:
    html+=f'<img src="{name}.png" alt="{name}">'
(p/'review.html').write_text(html)
with sync_playwright() as pw:
 b=pw.chromium.launch(headless=True)
 tab=b.new_page(viewport={'width':1116,'height':743})
 tab.goto((p/'review.html').as_uri())
 tab.screenshot(path=p/'review.png')
 b.close()
