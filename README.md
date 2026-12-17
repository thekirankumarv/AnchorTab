# AnchorTab

[![Test](https://github.com/thekirankumarv/AnchorTab/actions/workflows/test.yml/badge.svg)](https://github.com/thekirankumarv/AnchorTab/actions/workflows/test.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A calm new tab for Chrome, built around one thing you want to get done today.

A big clock sits inside a landscape that follows the real time of day: mountain ridges, desert dunes or an open coast, from dawn light to stars at night. The scenery shifts gently as you move the mouse.

![AnchorTab in Work mode with widgets over a lake photo](docs/screenshots/work-mode.jpg)

![The Ridges scene going from midday through sunset to night](docs/screenshots/day-to-night.gif)

| Chill mode | Settings |
| --- | --- |
| ![Chill mode with notes, a reading list and the chill dock](docs/screenshots/chill-mode.jpg) | ![Settings panel with backgrounds and widget options](docs/screenshots/settings.jpg) |

## What's in it

- **Work and Chill.** Each mode has its own dock. Switch modes yourself, or let AnchorTab switch with your work hours and days.
- **Today's one thing.** In Work mode, write the one thing you want done today and click the anchor to mark it done. It clears itself the next day.
- **Dock.** Your sites with icons fetched by Chrome. Icons grow as you hover over them. The + button adds a link, and settings suggest your most visited sites.
- **Search.** Uses your browser's default search engine. Type an address to go straight there, or use a shortcut like `!yt lofi`, `!gh`, `!c` (Claude) or `!gpt`, before or after your search. Add your own shortcuts in settings.
- **Search with.** Pick Google, YouTube, GitHub, Claude, ChatGPT or Gemini from the button in the search bar and press Enter to ask it directly. Gemini doesn't take a question in its link, so AnchorTab copies it for you to paste.
- **Keep watching.** YouTube videos you started show up as a row above the dock with the time left. Click one to resume at the same second. Progress is saved only on this computer.
- **Linear board.** Add issues by ID or link and click to open them. Connect a Linear personal API key (it stays on this computer and is only sent to Linear) to see each issue's real title and status and change the status from the widget.
- **Widgets.** To-do (a receipt printer: tasks print, and you tear done ones off onto a spike), notes (a sticky pad you peel, recolour and erase), world clock (a split-flap board), weather, Linear (paper tickets with status stamps), focus timer and bookmarks. Click the grid button to add, move, size or remove them, and choose whether each one shows in Work, Chill or both. Drag the corner of to-do and notes to resize them.
- **Focus timer.** 15, 25 or 50 minute rounds with a short break after each. It keeps counting across tabs and chimes when a round ends. Show it as an hourglass or a candle.
- **Bookmarks.** Name a list, then add links with your own titles. Show them as a cork pinboard or a bookshelf.
- **Backgrounds.** Ridges, Dunes and Coast follow the clock, with drifting clouds and mist, and shooting stars at night. You can also use your own video (plays muted on a loop and pauses when the tab is hidden), your own photo, or a plain colour.
- **Liquid glass.** Panels bend and blur whatever is behind them.
- **Clock.** 12-hour time by default, with 24-hour and seconds available in settings.
- **Keyboard.** Click the page or press `/` to search, then use the arrow keys to move through suggestions and Esc to clear. Chrome puts the cursor in the address bar first on every new tab, so the page can't take focus on its own.

## Private and light

- Permissions: `search`, `favicon`, `storage`, `unlimitedStorage` (for video wallpapers) and `topSites` (to suggest your most visited sites for the dock). The only site it reads is YouTube, to save where you stopped watching. It talks to `api.linear.app` only if you connect Linear.
- No account and no tracking. Everything is stored in your browser. Network requests go only to Open-Meteo (the city you search and its weather), YouTube (video thumbnails) and Linear (if you connect it).
- No framework and no build step. The fonts are bundled, so it works offline.

Full details are in the [privacy policy](PRIVACY.md).

## Install

1. Download `anchortab-<version>.zip` from the [latest release](https://github.com/thekirankumarv/AnchorTab/releases/latest) and unzip it.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the unzipped folder.
3. Open a new tab, and choose **Keep it** if Chrome asks.

Works in Chrome, Edge, Brave and Arc.

## Presets

Copy `preset.example.json` to `preset.json` to set up widgets and settings in one go. It is applied once on load (tracked by its `id`) and never touches your dock links, to-do items or notes. Change the `id` to apply it again. `preset.json` is git-ignored, so your own setup stays local.

## Develop

```sh
npm test          # run tests
npm run preview   # preview at http://localhost:3260/newtab.html?t=1110
npm run package   # build dist/anchortab-<version>.zip for a release
```

```
manifest.json        extension manifest
newtab.html          the new tab page
src/app.js           page setup: scene, clock, modes, dock, search, settings
src/widgets.js       widgets
src/core.js          pure logic, covered by tests
src/linear.js        Linear API
src/glass.js         liquid glass refraction
src/files.js         stored video and photo wallpapers
src/content/         YouTube progress tracker
src/style.css        styles
scripts/package.sh   release zip
assets/              fonts and icons
test/                tests
```

`?t=` sets the minute of the day for previewing the sky (for example, 1110 is 18:30).

## License

MIT. Instrument Serif is used under the SIL Open Font License. The Peyto Lake photo in the screenshots is from [Unsplash](https://unsplash.com/photos/peyto-lake-surrounded-by-mountains-ILXGzHTuHvk) under the Unsplash License.
