# Website notes

How the GameFeel Benchmark website is built. For the benchmark itself, see the [README](README.md).

## Models, head to head and the embeddable top 5

- **Models** (key `9`, `#models`): every model as a card, sortable by overall, RE, price, speed or newest. Click a card for its own page (`#model/<model>` or `#model/<model>/<effort>`): scores against the category leader, the five RE parts, the reasoning-effort ladder and rivals.
- **Head to head** (key `0`, `#compare/<entry>/<entry>`): two entries side by side, with mirrored bars, price and speed, and a one-line verdict. Pick two cards with **+ Compare** on the Models page, or use the selects.
- **Embed the top 5** (`#embed/overall`, or the **Embed top 5** button in the top-right corner of the Explorer's Overall and RE charts): builds a snippet for a small live leaderboard. The widget is this same app in a widget-only mode, so its numbers always match the leaderboard.

**The ☰ menu** is a command sheet in three groups (Explore, Models, Reference). Each row has an outline icon in a quiet tile (the tile takes the azure accent on hover and for the current page) and its shortcut as a plain gray figure (`1`–`9`, `0`; hidden on touch screens). The icons are drawn after [Lucide](https://lucide.dev) (ISC licence). **Embed** is a small button in the bottom-right corner of the sheet, and a search for "embed" still finds it. The **Ledger** lives in More views (in its "Tables" group with the heatmap; its card shows the first three rows; a "← More views" button leads back); key `5`, `#ledger` and a search for "ledger" still open it. Every edge of the sheet sits on one 20px inset. The side panel shows the page preview and the live top 3, on one 16px rhythm, at about the height of the two lists (which centre in whatever is left); the line about the data (entries, fully scored, last update) sits in the footer after the version picker.

**Header.** The logo and the name ("GameFeel Benchmark", with the subtext "Models ranked on game feel") link back to the main page. The name is set in Ubuntu Sans Bold (700). The search box stays a full box down to a 1300px window (the entry count and "(latest)" fold away first to make room); below that it is an icon that keeps its place, and on focus the field opens to the left over the tabs. A search left in place keeps the icon blue with a dot. The header is the only part that stays on screen while scrolling: the toolbar under it (score tabs, Scores/Price/Size, the switches) scrolls away with the page, on every screen size.

**Font.** The site's face, Ubuntu Sans, is bundled in `fonts/`: the variable font's Latin and Latin Extended subsets from Google Fonts (weights 100 to 800, about 85 KB together), declared with `@font-face` at the top of `style.css` and preloaded in `index.html`, so every browser shows the same face whether or not it is installed. `init()` in `app.js` waits for it (at most 2.5 s, alongside the data) so the charts measure their labels in it. Ubuntu Sans is by Dalton Maag, David Jonathan Ross and Dual Type, under the Ubuntu Font Licence 1.0, which travels with it as `fonts/LICENCE-ubuntu-sans.txt`.

**Display names.** `MODEL_RENAME` in `app.js` gives a model a short name on every page while the CSVs keep the full one (`Qwen-4-Flash-Early? (qoHawk)` shows as `qoHawk`). It is applied when the data and the outside scores are read, so links and joins all use the short name.

**Overview hero.** In a landscape window (wider than 7:5, so 16:9, 16:10 and 3:2) with at least 880px of room, the headline takes the left side and the three leaders stand in the right side (1.3 shares of the width to the headline's 1) as three tall cards with long category bars. The cards scale with the room they have (the podium is a container named `ovpod`; the overview's own container is named `ov`, so its queries never ask the podium) and share their rows (subgrid), so logos, names, scores and bars line up. The version line sits under the paragraph, so the headline starts level with the cards. A squarer window keeps the full-width headline with the three full cards under it (`style.css`, the `@media (min-aspect-ratio: 7/5)` block after the overview container queries).

**Motion.** Bars squash up from their baseline when a page opens (the Overview, the model pages, head to head, and the Explorer's score columns), never on a filter click. A NEW! tag or warning mark drops onto its column once that bar has landed. In the Explorer, the Scores / Price / Size switch stays on the same line as the score buttons; on narrower windows the buttons tighten first, then the switch shows only its icons. With the system's reduce-motion setting on (Windows: Settings › Accessibility › Visual effects › Animation effects), the site skips all of it on purpose.

**Header room.** The Models tab makes the header wider, so the entry count and the "(latest)" label drop out below 1660px, the search box folds to its icon below 1300px (`extras.css`), and the tab strip can scroll instead of pushing the theme switch off screen.

**Dropdowns.** Every picker on the site (Add a model on Profiles, the two Head to head models, Compare with on a model page, the embed builder's score and RE score, the Custom page's price limit) is the site's own dropdown (`ddHTML` in `extras.js`), not the browser's select. A model list has a search box (model, effort or lab) and shows each entry with its lab icon, effort and score; the current choice is ticked. It works with the mouse and the keyboard (arrows, Home/End, Enter, Escape), opens upwards when there is no room below, and on a phone stays clear of the bottom tab bar.

**Profiles.** Each picked model is one shape on the radar, in a colour of its own (not its lab's, so two models from one lab can be told apart), with up to 6 models at once. By default each corner of the radar runs from the lowest score any ranked model got there (the dashed inner ring) to the highest (the outer ring), and each corner's range is printed under its name, so the shapes spread out instead of bunching in the middle; the Scale switch goes back to a plain 0 to 100 on every corner. Beside the radar, the picked models are listed with their overall score, rank, strongest and weakest score and a × to remove them. Under the list are an "Add a model" picker (the header search narrows it) and presets: Top 3, Top 5, Best open weights, Clear. Below, a score-by-score table gives the numbers, with the highest picked score in each row in bold. Pointing at a model fades the other shapes. The pick is kept in the link (`#profiles/<entry>,<entry>`), so a set of models can be shared; the default top 3 keeps the plain `#profiles`.

**Blind Hard on the AECI scale** (More views, "Benchmark difficulty" section; `#aeci`, `#aeci/method`, `#aeci/update`): three infographics, an outside estimate of where RE Blind Hard would sit on Anthropic's AECI difficulty scale (about 200.3), how it was estimated, and what changed in the 14 December update. Its three gallery cards open the same page at the estimate, the method or the update; the Estimate, Method and Update buttons jump between them, and each image opens full size. The images are drawn at 1600px and saved at 2x as WebP. They are not part of the data or the scores, and the Overview's More views strip leaves them out so it keeps its twelve chart cards.

The widget lives at `?embed=<score>` and takes these options: `view` (RE only: `combined`, `blind`, `assisted`, `released`, `blind-hard`, `assisted-hard`), `theme` (`light`, `dark`, or leave out to follow the visitor), `n` (3 to 10 rows, default 5), `open=1` (open-weights models only), `unreleased=0` (hide unreleased builds) and `title=0` (no title bar). The page posts its height to the parent (`{gf: 'embed-height', height}`), which the snippet's small script uses to size the frame.

## Preview the site on your computer

The page loads its data from files, so open it through a local server rather than by double-clicking `index.html`:

```
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000) in a browser.

## Files

- `index.html`, `style.css`, `app.js`: the website
- `extras.js`, `extras.css`: the ☰ command sheet, the Models, model and head-to-head pages, the embed widget and builder, and the motion (loading staircase, count-up, squash-and-stretch bars)
- `data/`: the published data (CSV and one small metadata file)
- `lab-icons/`: the lab logos, as SVG
- `assets/`: visual explainer graphics shown on the website's Method page, and the three RE Blind Hard AECI infographics (`aeci-*.webp`) shown under More views
