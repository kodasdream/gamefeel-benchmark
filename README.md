# The GameFeel Benchmark

A creativity-focused game balancing and game design benchmark for AI models. Rather than testing generic coding or textbook puzzles, it measures whether models actually understand game design, balance, and feel: each model adds content and balance changes to 12 never-published games, and is scored across coding, gamefeel, creativity, and reverse-evaluation (RE). The site shows each model's scores against its price per task, and the open-weight models with a stated size.

**Open the benchmark:** [https://kodasdream.github.io/gamefeel-benchmark/](https://kodasdream.github.io/gamefeel-benchmark/)

## How the benchmark works

### The games

The benchmark currently uses 12 game projects, three from each of four genres:

| Genre                  | Games |
|------------------------|-------|
| Roguelikes             | 3     |
| MMORPGs                | 3     |
| Single-player RPGs     | 3     |
| Survival and/or sandbox| 3     |

All 12 are real game development projects that were never published, so no model can have seen them in its training data.

### Structure

Every game is tested in all 7 subcategories, which gives **7 × 12 = 84 subcategory-game pairings** and a total of **70,000+ tasks**.

| Group      | Subcategory                               | How it is graded                  |
|------------|-------------------------------------------|-----------------------------------|
| Coding     | Create                                    | Ground-truth answer key           |
| Coding     | Debugging                                 | Ground-truth answer key           |
| Gamefeel   | Gamefeel                                  | Human evaluation                  |
| Creativity | Ideas                                     | Human evaluation                  |
| Creativity | Visuals                                   | Human evaluation                  |
| Creativity | Audio                                     | Human evaluation                  |
| Gamefeel   | Reverse-Evaluation (RE) – Blind           | Ground-truth answer key (formula) |
| Gamefeel   | Reverse-Evaluation (RE) – Assisted        | Ground-truth answer key (formula) |
| Gamefeel   | Reverse-Evaluation (RE) – Blind Hard      | Ground-truth answer key (formula) |
| Gamefeel   | Reverse-Evaluation (RE) – Assisted Hard   | Ground-truth answer key (formula) |
| Gamefeel   | Reverse-Evaluation (RE) – Blind Released  | Ground-truth answer key (formula) |

The five GameFeel RE subsections (**Blind**, **Assisted**, **Blind Hard**, **Assisted Hard**, and **Blind Released**) combine into a single **RE Combined** score (`(5 × Blind + 2 × Blind Hard + 3 × Assisted + 1 × Assisted Hard + 2 × Blind Released) ÷ 13`), which counts at 1.5x weight in Overall. The site also reports **Combined Hard** (`0.66 × Blind Hard + 0.34 × Assisted Hard`) and **Blind Hard vs Human** (comparing AI scores against human baselines).

### What each subcategory measures

**Coding – Create:** how well a model can code a new mechanic into a game when prompted to.

**Coding – Debugging:** how well a model can find bugs that were intentionally planted in the projects.

**Gamefeel:** how well a model can add new content or balance changes to a game without breaking its balance.

For the gamefeel and creativity tests, models are told to add 30 to 100 new items, mechanics and balance changes to each game. They are not told what these changes should be. Instead, they have to base their suggestions on deep-diving into the project, playtesting it themselves, or writing bots that play it for them.

**Creativity – Ideas:** how creative and original the ideas are when models add new content to the games on their own.

**Creativity – Visuals:** how good the visuals are for the content models add on their own. See a visual scoring example on the [Methodology page](https://kodasdream.github.io/gamefeel-benchmark/#method/visuals).

**Creativity – Audio:** how good the sound effects and soundtracks are for the content models add.

**Gamefeel – Reverse-Evaluation (RE):** the model rates the results of other AI models as well as real game development changelogs. It is scored on its mean rating error, ranking accuracy, and score separation between good and bad designs across five subsections:
- **Blind:** rates proposals for the unpublished games cold, with no worked examples.
- **Assisted:** studies 39 designer-rated worked examples first (with designer notes on low-scoring items), then rates the rest.
- **Blind Hard:** the same blind run scored only on items rated by hand by the game's designers (1x multiplier).
- **Assisted Hard:** the same assisted run scored only on designer hand-rated items (1x multiplier).
- **Blind Released:** blind evaluation on proposals for released commercial games (such as Balatro, Slay the Spire, and World of Warcraft), used to measure the gap between seen and unseen games.

**How hard is Blind Hard?** An average 120 IQ human gamer who has never played the unreleased video games being evaluated scores **2%** on the Blind Hard subsection. Even at the frontier, the task stays extremely difficult: the best singular AI model currently scores **7.1%**, and the best AI agent swarm reaches **11.2%**. Capabilities are already past a typical human baseline and trend upward as models improve, while remaining very far from saturation.

For a visual walkthrough of how Reverse-Evaluation and the Combined RE formula work, see the [Methodology page](https://kodasdream.github.io/gamefeel-benchmark/#method/re).

### How it is graded

**Answer-key subcategories (Coding – Create, Coding – Debugging).** Each output is scored directly against a ground-truth answer key, with no subjective AI model acting as a judge. An automated helper step only cleans up minor formatting errors so every model's output can be compared universally and consistently against the exact ground truth.

**Reverse-Evaluation (RE).** Uses ground-truth answer keys with the formula 

`((fsep * max(0, (AUC - 0.5) * 2)) / max(1, sqrt(MAE))) * L2.5 * M`

where `M` is `1.5` on the regular subsections and `1` on the Hard subsection.

> *Formula terms:* `fsep` = folded separation ratio between high- and low-rated items relative to the ground-truth gap (penalizing both under- and over-separation); `AUC` = area under the ROC curve for ranking higher-rated items above lower-rated ones; `MAE` = mean absolute rating error against the answer key; `L2.5` = power-mean accuracy (`p = 2.5`) that penalizes large rating misses more heavily than small ones.

**Human-evaluated subcategories (Gamefeel, Ideas, Visuals, Audio).** Each of these has about 800 tasks per subcategory per game (about 38,400 human-rated tasks in total). Every task is scored individually from 1 to 10 by a human evaluator, and the average of those scores is the result for that subcategory on that game. Averages are multiplied by 10 to give the score out of 100 used in the data, so an average of 5.43 becomes 54.3.

## The data

The results are published as a CSV file: [`data/gamefeelbench.csv`](data/gamefeelbench.csv), one row per model and effort level. [`data/labs.csv`](data/labs.csv) maps each `lab_key` to its lab name, colour and logo.


| Column                         | Meaning |
|--------------------------------|---------|
| `model`, `effort`              | The model and its effort setting |
| `lab_key`, `lab`               | The lab that made the model |
| `price_per_task_usd`           | Price per task in US dollars. `0` means free. Blank when the price is not known |
| `billing`                      | `sub` (subscription), `api` (pay per token) or `free` |
| `context`                      | Context window |
| `minutes_per_task`             | Time spent per task, in minutes. Blank when not known |
| `context_compression_per_task` | How often the model summarises to fit its context window, per task |
| `tokens_per_second`            | Output speed. Blank when not known |
| `create`, `bugfix`             | Coding scores, out of 100 (`bugfix` is the Debugging subcategory; the column keeps its old name) |
| `gamefeel`                     | Gamefeel score, out of 100 |
| `ideas`, `visuals`, `audio`    | Creativity scores, out of 100 |
| `re_blind`, `re_assisted`, `re_released` | Gamefeel Reverse-Evaluation (RE) parts, out of 100: blind, assisted (39 rated examples first), and released-blind (released commercial games such as Balatro, Slay the Spire, World of Warcraft) |
| `re_combined`                  | RE combined (v1.5.2): (5 × `re_blind` + 2 × `re_blind_hard` + 3 × `re_assisted` + 1 × `re_assisted_hard` + 2 × `re_released`) ÷ 13. A part a model has not run is estimated from the parts it has, using each part's typical size relative to blind across the models that have both (the factors are in `data/meta.json`), so a partial record is not scored down for the parts it is missing |
| `avg`                          | Overall (v1.5.1 and later): weighted average of the six scores (weight 1 each) and `re_combined` (weight 1.5), divided by 7.5. Blank unless all seven are in. The overall ranking only uses models with all seven |
| `open_weights`                 | `yes` or `no`: whether the model's weights are open. Blank when not known |
| `size_gb`                      | Model size in GB, for open-weight models where known. Blank when not known |
| `size_basis`                   | The quantization the size is for, where stated |
| `re_test`                      | A note when the RE score is from the semi-private subset of the RE test (748 tasks). Every other result is the full test, over 8,000 tasks. Blank for the full test |
| `aa_index`                     | Artificial Analysis Intelligence Index (artificialanalysis.ai, read 2026-11-13) for the same model and reasoning effort. Blank when the model is not on their leaderboard |
| `gci`                          | Gamefeel Capabilities Index: comparable across benchmark versions. On v1.5 it equals `avg`; later versions (v1.5.2 now) are mapped onto it through models tested in both. History in `data/gci-history.csv` |
| `release_date`                 | The model's public release date (YYYY-MM-DD); blank for unreleased or stealth models, which get no GCI |
| `re_blind_hard`, `re_assisted_hard` | RE hard: the blind and assisted runs scored only on the cards the designers rated by hand, at 1x (no 1.5x multiplier) |

A blank score means the model has no score for that subcategory.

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

**Blind Hard on the AECI scale** (More views, "Benchmark difficulty" section; `#aeci`, `#aeci/method`): two infographics, an outside estimate of where RE Blind Hard would sit on Anthropic's AECI difficulty scale (about 199.75) and how it was estimated. Its two gallery cards open the same page at the estimate or at the method; the Estimate and Method buttons jump between them, and each image opens full size. The images are drawn at 1600px and saved at 2x as lossless WebP. They are not part of the data or the scores, and the Overview's More views strip leaves them out so it keeps its twelve chart cards.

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
- `assets/`: visual explainer graphics shown on the website's Method page, and the two RE Blind Hard AECI infographics (`aeci-*.webp`) shown under More views
