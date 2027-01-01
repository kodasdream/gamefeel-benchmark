# The GameFeel Benchmark

A creativity-focused game balancing and game design benchmark for AI models. Rather than testing generic coding or textbook puzzles, it measures whether models actually understand game design, balance, and feel: each model adds content and balance changes to 12 never-published games, and is scored across coding, gamefeel, creativity, and reverse-evaluation (RE).

**Open the benchmark:** [https://kodasdream.github.io/gamefeel-benchmark/](https://kodasdream.github.io/gamefeel-benchmark/)

## Watch the explainer

[![Watch the 36-second GameFeel Benchmark explainer on X](assets/trailer-still.png)](https://x.com/follistatindev/status/2131122241601487220)

A 36-second video on what the benchmark tests and how it is scored. [Watch it on X](https://x.com/follistatindev/status/2131122241601487220).

## Current results

<!-- results:start -->
Version v1.5.4, updated 2027-01-01. Each model is listed once, at its best effort level.

**Overall**

| # | Model | Effort | Score |
|---|---|---|---|
| 1 | Opus-5.6 | High | 50.98 |
| 2 | Opus-5.6-Preview (unreleased) | XHigh | 50.11 |
| 3 | Gemini-4-Carbon | High | 48.10 |
| 4 | Fable-5.2 | Max | 47.76 |
| 5 | Gemini-4-Neon | XHigh | 47.52 |

**RE Blind Hard**

| # | Model | Effort | Score |
|---|---|---|---|
| 1 | Opus-5.6-Preview (unreleased) | XHigh | 11.14 |
| 2 | Opus-5.6 | Max-Ultra | 10.58 |
| 3 | Grok-5-Beta (unreleased) | Medium | 9.48 |
| 4 | Fable-5.2 | Medium | 7.13† |
| 5 | qoHawk (unreleased) | Max | 6.83† |

† Recalculated from an older v1.5.1 run.
<!-- results:end -->

Unreleased models are early builds that are not publicly available. The [full leaderboards](https://kodasdream.github.io/gamefeel-benchmark/) have every model and effort level, with prices.

## How hard is it? The AECI estimate

AECI is the difficulty scale Anthropic uses to compare benchmarks, based on Epoch AI's Capabilities Index (ECI). I estimated where **RE Blind Hard**, the hardest published part of this benchmark, would sit on it: about **200.3 AECI**, above every benchmark Anthropic plotted.

[![Where RE Blind Hard would sit on Anthropic's AECI difficulty scale: about 200.3, above every plotted benchmark](assets/aeci-blind-hard.webp)](https://kodasdream.github.io/gamefeel-benchmark/#aeci)

- **Range:** the 90% range is wide, from 185 to 260. Blind Hard came out above the hardest plotted benchmark in 54% of the weighted simulated fits.
- **Method:** 37 results from 35 models have both a Blind Hard score and an ECI. The slope and the difficulty are fitted together; the unreleased Opus-Next and Sonnet-next ECI estimates carry a 1σ error of 5 points, the 11 v1.5.1 results count at 0.75 confidence, and each of 4,000 draws is weighted at 5% of its likelihood. The result is then shifted onto the AECI scale.
- **Status:** this is my own estimate. Neither Anthropic nor Epoch AI has published a value for this benchmark.

Read the [blog post](https://kodasdream.github.io/personal/newsletter/re-blind-hard-on-the-aeci-scale/) for the full explanation, or see the [method chart](https://kodasdream.github.io/gamefeel-benchmark/#aeci/method) and the [14 December update chart](https://kodasdream.github.io/gamefeel-benchmark/#aeci/update).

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

**How hard is Blind Hard?** An average 120 IQ human gamer who has never played the unreleased video games being evaluated scores **2%** on the Blind Hard subsection. Even at the frontier, the task stays extremely difficult: the best released model scores **10.58%**, the best unreleased model **11.1%**, and the best AI agent swarm **11.2%**. Capabilities are already past a typical human baseline and trend upward as models improve, while remaining very far from saturation.

For a visual walkthrough of how Reverse-Evaluation and the Combined RE formula work, see the [Methodology page](https://kodasdream.github.io/gamefeel-benchmark/#method/re).

### How it is graded

**Answer-key subcategories (Coding – Create, Coding – Debugging).** Each output is scored directly against a ground-truth answer key, with no subjective AI model acting as a judge. An automated helper step only cleans up minor formatting errors so every model's output can be compared universally and consistently against the exact ground truth.

**Reverse-Evaluation (RE).** Uses ground-truth answer keys with the formula 

`((fsep * max(0, (AUC - 0.5) * 2)) / max(1, sqrt(MAE))) * L2.5 * M`

where `M` is `1.5` on the regular subsections and `1` on the Hard subsections.

> *Formula terms:* `fsep` = folded separation ratio between high- and low-rated items relative to the ground-truth gap (penalizing both under- and over-separation); `AUC` = area under the ROC curve for ranking higher-rated items above lower-rated ones; `MAE` = mean absolute rating error against the answer key; `L2.5` = power-mean accuracy (`p = 2.5`) that penalizes large rating misses more heavily than small ones.

#### A worked example

Everything in this example is made up. No card, rating or score here comes from the benchmark.

The model is shown a card and rates it from 1 to 10:

> **Low Water** (Uncommon, 9 gold)<br>
> *Feeds the tiles around the biggest number.*<br>
> **On trigger:** Takes 10% from the highest tile on the board and splits it between that tile's neighbours.<br>
> **Also:** Loses 1 every round it is not touched.

The model gives it **7**. The hidden answer key says **7.25**, so the model missed by 0.25. It then does the same for every other card. A real run has hundreds, but six are enough to show the scoring:

| Card             | Answer key | Good or bad | Model's rating | Miss |
|------------------|------------|-------------|----------------|------|
| Echo Lantern     | 8.5        | Good        | 6.5            | 2    |
| Low Water        | 7.25       | Good        | 7              | 0.25 |
| Second Wind Bell | 6.5        | Good        | 5              | 1.5  |
| Paper Crown      | 4          | Bad         | 6              | 2    |
| Glass Anchor     | 3          | Bad         | 4              | 1    |
| Rust Tax         | 2          | Bad         | 3.5            | 1.5  |

A card counts as good when its answer-key rating is 6 or higher.

1. **Separation (`fsep`): 0.377.** In the answer key, good cards average 7.42 and bad ones 3, a gap of 4.42. The model's averages are 6.17 and 4.5, a gap of only 1.67. 1.67 ÷ 4.42 = 0.377.
2. **Ranking (`AUC`): 0.889.** Of the 9 ways to pair a good card with a bad one, the model ranked 8 correctly. It only got Second Wind Bell (5) and Paper Crown (6) the wrong way round. Guessing would give 0.5, so this is rescaled: (0.889 - 0.5) × 2 = 0.778.
3. **Average miss (`MAE`): 1.375.** The score is divided by its square root, 1.173.
4. **Accuracy (`L2.5`): 82.8.** This is out of 100, and big misses cost more than small ones.

Together: 0.377 × 0.778 ÷ 1.173 × 82.8 = **20.7** at the 1x multiplier used for the Hard subsections, or **31.1** at the regular 1.5x.

The average miss looks respectable, but the score is low because the model played it safe. It rated nearly everything between 4 and 7 and barely separated good designs from bad ones.

**Human-evaluated subcategories (Gamefeel, Ideas, Visuals, Audio).** Each of these has about 800 tasks per subcategory per game (about 38,400 human-rated tasks in total). Every task is scored individually from 1 to 10 by a human evaluator, and the average of those scores is the result for that subcategory on that game. Averages are multiplied by 10 to give the score out of 100 used in the data, so an average of 5.43 becomes 54.3.

## Why the games and answer keys are private

- **The games:** all 12 are unpublished projects. If they were public, they could end up in training data, and a model could then remember a game instead of working out how it plays.
- **The answer keys:** anyone with the keys could train or tune a model on the answers, and its score would mean nothing.
- **The handoffs:** these are the full instructions and material a model receives for a test. They contain the rules of the unpublished games and the text of every card to be rated, and the Assisted handoff also includes 39 real answers. Publishing a handoff would give away most of that test.

Most of the benchmark therefore stays private. The exception is a set of semi-public snippets shared with researchers, which make up less than 1% of all tasks. A leaked task can't be made private again, and replacing it means new design work and new human ratings.

The cost is that outsiders can't rerun the full benchmark themselves. To keep it open to scrutiny, the scoring formula, the method and every published score are public.

## Limitations

- **Human scores involve judgement.** Gamefeel, Ideas, Visuals and Audio are rated by people, and other evaluators might score them differently.
- **Not every model has run every test.** Missing RE parts are estimated from the parts a model has run, so a model with few RE runs has a less certain RE Combined and Overall.
- **Versions differ.** Compare raw scores within one version. The Gamefeel Capabilities Index (`gci`) is there for comparing across versions.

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
| `re_released_legacy` | An older released score, shown on the site marked † until the model is re-run; `re_released` is then an estimate used for `re_combined` |
| `re_combined`                  | RE combined (v1.5.2): (5 × `re_blind` + 2 × `re_blind_hard` + 3 × `re_assisted` + 1 × `re_assisted_hard` + 2 × `re_released`) ÷ 13. A part a model has not run is estimated from the parts it has, using each part's typical size relative to blind across the models that have both (the factors are in `data/meta.json`), so a partial record is not scored down for the parts it is missing |
| `avg`                          | Overall (v1.5.1 and later): weighted average of the six scores (weight 1 each) and `re_combined` (weight 1.5), divided by 7.5. Blank unless all seven are in. The overall ranking only uses models with all seven |
| `open_weights`                 | `yes` or `no`: whether the model's weights are open. Blank when not known |
| `size_gb`                      | Model size in GB, for open-weight models where known. Blank when not known |
| `size_basis`                   | The quantization the size is for, where stated |
| `re_test`                      | A note when the RE score is from the semi-private subset of the RE test (748 tasks). Every other result is the full test, over 8,000 tasks. Blank for the full test |
| `aa_index`                     | Artificial Analysis Intelligence Index (artificialanalysis.ai, read 2026-11-13) for the same model and reasoning effort. Blank when the model is not on their leaderboard |
| `gci`                          | Gamefeel Capabilities Index: comparable across benchmark versions. On v1.5 it equals `avg`; later versions (v1.5.4 now) are mapped onto it through models tested in both. History in `data/gci-history.csv` |
| `release_date`                 | The model's public release date (YYYY-MM-DD); blank for unreleased or stealth models, which get no GCI |
| `re_blind_hard`, `re_assisted_hard` | RE hard: the blind and assisted runs scored only on the cards the designers rated by hand, at 1x (no 1.5x multiplier) |

A blank score means the model has no score for that subcategory.

## Using the results

Any platform can host, republish or chart the CSV results, as long as they are **clearly labelled as GameFeel Benchmark results** and not presented as the platform's own. The full terms are in [LICENSE.md](LICENSE.md).

A label like this is enough:

> Source: GameFeel Benchmark v1.5.4, https://kodasdream.github.io/gamefeel-benchmark/

Notes on how the website is built are in [SITE.md](SITE.md).
