# FILM.CAM

Brutalist web camera with 8 film stock simulations. Grain baked into each recipe.

WebGL shaders apply Kodak Portra 400, Gold 200, Ektar 100, CineStill 800T, Fuji Velvia 50, Kodak Tri-X 400, Fuji Acros 100, and Ilford Delta 3200 in real time through `getUserMedia`.

## Stack

- Vite + React 18
- Tailwind CSS 3
- WebGL for per-filter shaders
- No backend — everything runs in the browser

## Develop locally

```bash
npm install
npm run dev
```

Opens at `http://localhost:5173`. Click **ENABLE CAMERA**.

**To test on your phone on the same WiFi:** the dev server binds to `0.0.0.0`, so grab the `Network:` URL that Vite prints (e.g. `http://192.168.x.x:5173`) and open it on your phone.

⚠️ `getUserMedia` requires either `localhost` or HTTPS. For LAN testing on phone, some browsers won't allow camera on plain HTTP — the easiest workaround is to deploy a preview to Vercel and test on the live URL (instructions below).

## Build

```bash
npm run build
npm run preview
```

## Deploy to Vercel

### First deploy

1. Initialize the repo and push to GitHub:

   ```bash
   git init
   git add .
   git commit -m "initial"
   git branch -M main
   git remote add origin <your-github-repo-url>
   git push -u origin main
   ```

2. Go to [vercel.com/new](https://vercel.com/new), import the repo.
3. Vercel auto-detects Vite. Defaults are correct. Click **Deploy**.
4. Your live URL: `https://<project>.vercel.app` — camera works because Vercel serves HTTPS.

### Iterate

Every `git push` to `main` ships a new production deploy. Feature branches get preview URLs you can share.

```bash
# make changes in src/FilmCam.jsx
git add .
git commit -m "tune cinestill halation"
git push
# ~30s later the prod URL is updated
```

## Keyboard shortcuts

- `SPACE` — capture
- `G` — toggle grid
- `ESC` — close dropdowns

## Where the interesting code lives

- `src/FilmCam.jsx` — the whole app. WebGL setup, shader source, React state, layout.
- The `FRAG_SRC` constant near the top is the fragment shader with all 8 filter recipes. Tune color/saturation/grain values here to dial in each stock.

## Known limits (v1)

- Motion blur only shows at capture time, not in live preview.
- Zoom is digital (crop in shader). Real optical zoom via `MediaTrackConstraints.zoom` not yet layered on.
- CineStill halation is a single-pass 8-sample ring, not a true multi-pass bloom.
