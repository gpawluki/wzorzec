# Wzorzec — Photo-to-Crochet Pattern Studio (PL / EN)

Zero-dependency static web app that converts photos, portraits, pets, and logos into clean tapestry crochet patterns directly in your browser. No server, no API keys, no uploads leaving your device.

## Features
- **Bilingual (PL / EN)** with proper Polish & English crochet terms (`półsłupek`, `półsłupek nawijany`, `słupek`, `C2C`, `PP`/`LP`, `RS`/`WS`) and Polish pluralization.
- **4 Conversion Modes**:
  - **Portrait (tonal)** *(Recommended)* — edge-preserving bilateral smoothing + detail boost + foreground-only contrast stretch into 3–6 shades + separate background yarn.
  - **Photo (color)** — CIELAB weighted k-means++ palette with eye/detail protection and optional Floyd-Steinberg dithering *(experimental)*.
  - **Logo / graphic** — sharp outline-preserving downsampler for crests, text, and icons.
  - **2-color (stencil)** *(Experimental)* — local Sauvola adaptive thresholding blended with DoG edge accents.
- **Smart background handling**: detects alpha transparency (iPhone stickers / cutouts) or uniform borders, drops tiny dust specks, and auto-trims margins.
- **Crop modal** + **Background eraser wand** *(Experimental)*.
- **Stitch aspect ratio** correction (`SC 1:1`, `HDC 1:1.3`, `DC 1:1.6`, `C2C 1:1`).
- **Interactive chart**: adaptive grid lines so dark yarn stays dark, Preview/Chart/Written tabs, Check-off progress (`localStorage`), Paint tool with Undo, Row tracker (`↑`/`↓` keys), Color merge, PNG export, Print layout, `.txt` instructions, and `.json` save/open.

## Run locally
Open `dist/index.html` in any browser (or serve this folder via `python3 -m http.server`).

## Rebuild single-file bundle
```bash
python3 build_single.py
```
Outputs `dist/index.html` — one self-contained file with zero external CDNs.

## Easy free hosting & sharing
- **Send directly**: email / AirDrop / Discord `dist/index.html` — works completely offline.
- **Netlify Drop**: drag the `dist/` folder onto https://app.netlify.com/drop (instant public URL in 5 seconds).
- **Cloudflare Pages / Vercel / GitHub Pages**: upload this folder (or `dist/`). No build command required; output directory is `.` or `dist`.

---

## Po polsku
Prosta aplikacja statyczna bez serwera i bez zewnętrznych zależności. Wszystko dzieje się lokalnie w przeglądarce.

- **Szybkie udostępnianie**: wyślij plik `dist/index.html` — otwiera się offline.
- **Hosting w 5 sekund**: przeciągnij folder `dist/` na https://app.netlify.com/drop albo wrzuć na GitHub Pages / Cloudflare Pages.
- **Tryb eksperymentalny**: szablon 2-kolorowy, dithering oraz gumka tła są wyraźnie oznaczone jako *Eksperymentalne*. Do portretów najlepiej sprawdza się **Portret (tonalny)** lub **Zdjęcie (kolor)** na zdjęciu z czystym tłem lub ciasno wykadrowanym.
