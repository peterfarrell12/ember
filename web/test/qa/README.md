# QA: Hawkeye's checks

The testing agent is Hawkeye, `.claude/agents/hawkeye.md` (the older `qa` agent points to it): ask Claude Code to
"run Hawkeye on Sales", "run QA on this branch" after a feature, or "run full QA on the coach side". It runs these
scripts, tries each feature, looks at every picture, and writes a report with a verdict for every feature and
screenshots (`qa-out/report.html`).

## A whole module, in depth

```bash
npm run hawkeye -- --module sales             # wiring, depth, its tests, the live pass, its screens, the report
npm run hawkeye -- --module sales --no-live   # without the local Supabase passes
npm run hawkeye -- --seams                    # the joins between areas, flow by flow of the integration map (modules/seams.live.mjs)
npm run hawkeye -- --module sales --only wiring,depth
```

| File                      | What it is                                                                                                                                                                                                       |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `modules/<name>.mjs`      | What an area is: its database functions and files, its seams (which other files must read it), every feature of its approved plan with the evidence for it, its tests and screens. Add a line for a new feature. |
| `modules/<name>.live.mjs` | The area's live pass on a LOCAL Supabase: a seeded account, each figure read everywhere it is shown, what is typed read back after a reload.                                                                     |
| `hawkeye.mjs`             | Runs all of it for one module.                                                                                                                                                                                   |
| `wiring.mjs`              | Read from the code: database functions nothing calls (or only a test), calls with no function, seams not joined, buttons with no action, ids written twice.                                                      |
| `depth.mjs`               | Each feature of the plan against the code and the tests.                                                                                                                                                         |
| `probe.mjs`               | The tools a live pass uses: `asUser` (the app's functions as the signed-in person), `ledger` (one number, many places), `roundTrip` (saved and read back), `twins` (the same id twice on the screen).            |

The rule behind them: a test passing is not a verdict. Seed numbers that cannot agree by accident, follow each
to every place that shows it, and never trust the word Saved without a reload.

## A branch, or every screen

```bash
npm run qa              # what this branch changed against Cabbage, at 390 and 1440, light and dark
npm run qa:full         # every coach screen at 320, 390, 1280 and 1440, light and dark, and every button (about an hour)
npm run qa -- --screens dash,clients --no-buttons --no-e2e
npm run qa -- --side me # the everyday user's side: 102 screens and 35 jobs (add --full for all four widths)
node test/qa/newperson.mjs # the same screens on a brand-new person's account: the empty states
```

The full sweep also runs on GitHub: Actions, "QA", Run workflow, then download `qa-report`.

| File                                              | What it is                                                                                                                      |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `screens.mjs`                                     | Every coach screen, how to reach it and which files draw it. Add a line for a new screen.                                       |
| `screens-me.mjs`, `flows/me.mjs`                  | The same for an everyday user with no coach: every screen from Today to Settings and the first run, and the jobs a person does. |
| `flows/coach.mjs`                                 | Coach workflows the browser tests do not cover. Add one for a new job a coach does.                                             |
| `lint.js`                                         | The layout checks, run inside the page.                                                                                         |
| `walk.mjs`, `buttons.mjs`, `flows.mjs`, `e2e.mjs` | The four kinds of check.                                                                                                        |
| `accounts.mjs`                                    | The two-account pass: a throwaway coach and client on a local Supabase.                                                         |
| `capture.mjs`                                     | Linting and photographing one open screen, shared by the walk and the two-account pass.                                         |
| `changed.mjs`                                     | What a branch touches, and whether a product tour points at it.                                                                 |
| `report.mjs`                                      | The report, from the results and the agent's `agent.json`.                                                                      |

Everything runs on the sample clients in device-only mode, except `accounts.mjs`: it needs a local Supabase
(`cd supabase && npm run start`), makes a throwaway coach and client there, walks what needs real accounts and
deletes both at the end. It refuses any Supabase that is not local, and runs in GitHub Actions as the QA
workflow's "accounts" job (download `qa-accounts`). Nothing here changes the app.
