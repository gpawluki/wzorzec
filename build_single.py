#!/usr/bin/env python3
"""Bundle the static Wzorzec app into a single self-contained dist/index.html."""
import os
import re

ROOT = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.join(ROOT, "dist")
os.makedirs(DIST, exist_ok=True)

with open(os.path.join(ROOT, "index.html"), "r", encoding="utf-8") as f:
    html = f.read()

with open(os.path.join(ROOT, "styles.css"), "r", encoding="utf-8") as f:
    css = f.read()

html = html.replace('<link rel="stylesheet" href="styles.css">', f"<style>\n{css}\n</style>")

for script in ("i18n.js", "processor.js", "renderer.js", "app.js"):
    with open(os.path.join(ROOT, script), "r", encoding="utf-8") as f:
        js = f.read()
    # Avoid accidentally closing the inline script tag
    js = js.replace("</script>", "<\\/script>")
    target = f'<script src="{script}"></script>'
    assert target in html, f"Missing {target}"
    html = html.replace(target, f"<script>\n/* {script} */\n{js}\n</script>")

out_path = os.path.join(DIST, "index.html")
with open(out_path, "w", encoding="utf-8") as f:
    f.write(html)

size_kb = os.path.getsize(out_path) / 1024.0
print(f"Built {out_path} ({size_kb:.1f} KB)")
