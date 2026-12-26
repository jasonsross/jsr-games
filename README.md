# jsr-games

A growing collection of handcrafted browser games hosted on GitHub Pages at **https://jasonsross.github.io/jsr-games/**.

## Adding a New Game

1. Create a new top-level folder (e.g. `space-drift/`) containing an `index.html`.
2. *(Optional)* Add a cover image (`cover.jpg`, `cover.png`, or `cover.webp`) inside the folder.
3. *(Optional)* Add a `game.json` inside the folder to customize how it appears on the landing page:

```json
{
  "title": "Space Drift",
  "tagline": "Dodge asteroids. Chase high scores.",
  "description": "A short summary shown on the game card.",
  "genre": "Arcade",
  "controls": "Keyboard & Touch",
  "accent": "#1c2d3f",
  "featured": false,
  "order": 2
}
```

4. Push or merge to `main`. The GitHub Actions workflow (`.github/workflows/update-games.yml`) automatically runs `scripts/generate-games.mjs` to rebuild `games.json` and commit the update.

If no `game.json` is provided, the generator automatically pulls `<title>`, `<meta name="description">`, and `<meta name="theme-color">` from the game's `index.html`.

## Running the Index Generator Locally

```bash
node scripts/generate-games.mjs
```