# Wizard chess

![A stone queen shatters a bishop mid-game, with the move record beside the 3D board](docs/screenshot.jpg)

A 3D chess game for the browser. It is plain HTML, CSS and JavaScript: no build step, server code or outside services.

## Put it online

- **Vercel**: Add New > Project, import this repository, leave Framework Preset on Other and the build settings empty, then Deploy. Every push to `main` redeploys it.
- **Netlify Drop**: drag this folder onto https://app.netlify.com/drop.
- **GitHub Pages**: push these files to a repository, then choose Settings > Pages > Deploy from a branch.
- **Any web host**: upload the folder as it is. Use https, which installing, offline play and the microphone all need.

## Try it on your computer

Run `python3 -m http.server` in this folder and open http://localhost:8000.

## Install it

- Chrome or Edge: use the install icon in the address bar.
- iPhone or iPad: Share > Add to Home Screen.

## Files

| File | What it does |
| --- | --- |
| `index.html` | Page and styles |
| `app.js` | Turns, move record, replay, saving |
| `engine.js` | Chess rules and the computer opponent |
| `orders.js` | Reads typed and spoken orders, and PGN |
| `stage.js` | 3D board, pieces and fights |
| `sfx.js` | Sounds |
| `standalone.js`, `sw.js` | Microphone, file download, offline copy |

Games are saved in each player's own browser. The fonts and three.js are bundled, with their licences beside them.
