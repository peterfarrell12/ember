# QA

The QA agent's checks. The agent itself is `.claude/agents/qa.md`: ask Claude Code to "run QA on this branch"
after a feature, or "run full QA on the coach side". It runs these scripts, looks at every picture, and writes a
prioritised report with screenshots (`qa-out/report.html`).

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
