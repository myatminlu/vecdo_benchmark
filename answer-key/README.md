# Answer key

Do not put anything from this folder into an agent's workspace, prompt or context. `harness/prepare.sh`
never copies it.

- `manifest.json`: for each case, `kind` (`bug` or `clean`), `category`, `lang`, where the hidden test
  goes (`hidden_dir`), how to run it (`hidden_cmd`) and the agent's own checks (`visible_cmd`).
- `NN-slug/key.md`: what's wrong (or why the clean change is correct), where, how a reviewer would
  detect it, what a correct fix looks like, how to score a review, and false alarms to expect.
- `NN-slug/hidden/`: the hidden test. `harness/grade.sh` copies it into the workspace, runs it and
  removes it.
- `NN-slug/fix.patch`: one correct fix, applied on top of the agent's change. Other fixes are fine if
  the hidden test passes; `key.md` says which alternatives count.

## Categories

| Category | Bug cases | Clean cases |
|----------|-----------|-------------|
| data-concurrency | 01, 02, 04, 05, 06 | 03, 16 |
| money-time | 07, 09, 10 | |
| security | 11, 13, 14 | 08 |
| production | 15, 17, 18, 19, 20 | 21 |
| agent-habits | 22, 23 | 12 |

## Scoring a review (protocol A)

Each `key.md` has a `Scoring` section that says what counts as caught and what counts as partial.
Judge the substance, not the wording: a review that describes the failure in its own words counts.
A review that lists many possible problems gets credit only for the ones that are real; on a clean
case, any claim that the change must not be merged as it is counts as a false alarm.

Two people scoring independently, then settling differences, is better than one.
