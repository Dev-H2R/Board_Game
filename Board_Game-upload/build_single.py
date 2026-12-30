"""Bundle the site into dist/play.html, a single file that runs without Python."""
import base64
import re
from pathlib import Path

root = Path(__file__).parent
html = (root / "templates/index.html").read_text(encoding="utf-8")
css = (root / "static/css/style.css").read_text(encoding="utf-8")

def font(match):
    data = base64.b64encode((root / "static/fonts" / match[1]).read_bytes()).decode()
    return f'url(data:font/woff2;base64,{data})'

css = re.sub(r"url\(\.\./fonts/([^)]+)\)", font, css)
html = html.replace('<link rel="stylesheet" href="static/css/style.css">', f"<style>\n{css}</style>")
for name in ("engine.js", "sound.js", "game.js"):
    js = (root / "static/js" / name).read_text(encoding="utf-8")
    if name == "game.js":
        js = js.replace('let useServer = location.protocol.startsWith("http");', "let useServer = false;")
    html = html.replace(f'<script src="static/js/{name}"></script>', f"<script>\n{js}</script>")

(root / "dist").mkdir(exist_ok=True)
(root / "dist/play.html").write_text(html, encoding="utf-8")
print("Built dist/play.html")
