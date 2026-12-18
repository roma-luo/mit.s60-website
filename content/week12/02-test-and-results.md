---
id: week12-test
label: WEEK 12 TEST
title: Week 12 Test: one work session with the glasses
section: week 12
answer: The week twelve test. I worked for eleven minutes with the glasses on while agents reported twice. No routine result opened the panel, no panel opened while I was typing, and all four questions and plans were dealt with. The failure is in sensing. The glasses could not tell that I looked at the panel, so three panels were put away as not looked at and one agent waited 128 seconds.
tags: [week12, test, results, failure, gaze, latency, setup, ai disclosure]
keywords: [week 12, week twelve, test, scenario, results, success criterion, latency, unnecessary interruptions, failure, limitation, sensing, gaze zone, not looked at, setup, code, ai disclosure, claude code]
attachments: []
---
# Week 12: test scenario and results

## Scenario

The wearer works on her own things on the Mac for about ten minutes with the glasses on. Twice,
three agents report four things within about 15 s: two routine results, one question that blocks
the agent, one plan that needs approval. In this session the model was off and a fixed rule made
every decision; the agent reports came from a script.

Expected behaviour:

1. A routine result never opens the panel by itself.
2. A question or plan opens the panel only at a boundary or a pause, not while she is typing.
3. A panel that is not looked at is put away and comes back later.
4. Every question and plan ends answered or acknowledged; none is lost.

| # | Criterion | Result | Met |
| --- | --- | --- | --- |
| 1 | Routine results that opened the panel unasked | 0 of 4 | yes |
| 2 | Panels opened while the input state was `focused` | 0 of 7 (paused 4, thinking 1, away 2) | yes |
| 2b | Panels opened while she was not there (input state `away`) | 2 of 7, both by the 75 s hold limit | **no** |
| 3 | Panels put away as "not looked at" | 3 of 7, after 8.0 to 9.0 s; all three came back later | ran, but cannot be trusted (see failure) |
| 4 | Questions and plans that ended answered or acknowledged | 4 of 4 | yes |

Additional measures:

| Measure | Value |
| --- | --- |
| Agent blocked on its question | run 1: 3.3 s; run 2: 128.1 s |
| Times one item was shown before it was dealt with | run 1: 1 and 1; run 2: question 3, plan 2 |
| Wait from decision to panel | 0, 23.6, 0, 4.4, 84.0, 87.4, 124.7 s |
| Decision latency, rule (this session) | at most 2 ms, 8 decisions |
| Decision latency, model on (same log, before the glasses were connected, 4 reports) | timing call 2.4 to 3.7 s (median 2.6 s); compose call 2.7 to 7.3 s, 1 of 4 fell back to a plain card |
| Gaze samples | 6687 in 670.5 s (9.97 a second), all accepted |
| Gaze zone time (628 s) | work 448.5 s, none 127.4 s, away 49.6 s, surface 2.6 s |
| Detection accuracy | **not measured**: no ground truth |
| Latency from an eye movement to a change of zone | **not measured**. By construction: a zone must hold 120 ms, away needs 3 s off the screen, and the screen mapping can be up to 1.5 s old |

Panel by panel (seconds from the first gaze sample):

| At | Item | Opened by | Input state | Waited | Then |
| --- | --- | --- | --- | --- | --- |
| 43.7 | question, run 1 | end of a sentence | thinking | 0 s | answered after 3.3 s |
| 73.4 | plan, run 1 | end of a sentence | paused | 23.6 s | acknowledged after 6.6 s |
| 374.3 | question, run 2 | end of a sentence | paused | 0 s | put away: not looked at (9.0 s) |
| 384.8 | plan, run 2 | end of a sentence | paused | 4.4 s | put away: not looked at (8.0 s) |
| 458.3 | question, run 2 again | hold limit | away | 84.0 s | put away: not looked at (8.1 s) |
| 467.8 | plan, run 2 again | hold limit | away | 87.4 s | acknowledged after 2.8 s |
| 499.0 | question, run 2 again | pause | paused | 124.7 s | answered after 3.3 s |

## One failure, and where it comes from

The three "not looked at". The zone `surface` (gaze on the orb or panel) was logged for 2.6 s in
all, while two questions were read and answered and two plans acknowledged. So the panel was very
likely looked at and the zone missed it. Cost in run 2: the question was shown three times and the
agent waited 128.1 s instead of a few seconds.

Stage: **sensing and interpretation**, not timing or action. The eye model is not calibrated to
the wearer (a few degrees of error), the panel is a few degrees wide, and the screen mapping
exists in 62% of the pictures at one picture a second. The action that followed (put away, show
again) did what it was built to do on a wrong reading.

A second, smaller one (timing): the hold limit opened two panels while the input state was `away`.
At that moment the glasses' zone was `work`, so the two signals disagreed about whether she was
there, and the hold limit does not ask either.

## What the test establishes, and what it does not

Establishes: the chain runs end to end on real hardware; the zone changes what the agent does;
routine results stayed out of the way; nothing was lost.

Does not establish: that a zone is right (the test with spoken prompts,
`scripts/capsule-gaze-zone-test.mjs`, was not run with the glasses); any cognitive benefit. For
that it would take: a ground-truth zone test; a comparison with the same agent reports delivered
at once; more than one person; a measure of the work itself (resumption time after a panel, errors,
or self-reported interruption cost). The agent outputs here came from a script, not from real
agent work.

## Code and setup

Code: `weekly_builds/week12/kairos/` in the course repository (a snapshot of the Kairos repository,
branch `capsule/s1-tier0`, commit 645a80b). The session log and the script that makes the numbers
on this page are in `weekly_builds/week12/data/`.

Needs: macOS, Xcode command line tools, Node, pnpm, uv; for the glasses, Aria Gen 1 paired with the
Mac. Branch `capsule/s1-tier0` (commit 645a80b).

```bash
pnpm install
pnpm capsule:build        # builds apps/capsule/target/Kairos Capsule.app
pnpm capsule:start        # the orb appears at the right edge; click it to start a session
pnpm capsule:demo         # two routine results, one question, one plan
```

Model: copy `.env.example` to `.env` and put the key there, or run with `KAIROS_CAPSULE_MODEL=off`
(the rule decides).

Glasses: right-click the orb and switch on "Eye tracking" (four markers appear), then:

```bash
cd companion
uv sync --extra device --extra gen1
export PATH="$PWD/.venv/lib/python3.12/site-packages/aria/tools:$PATH"; adb start-server
uv run aria auth check
uv run kairos-companion --source aria1 --profile profile0 --marker-hold 1.5 --three-markers --port 47821
```

Stop with Ctrl-C, then `adb kill-server`. Without glasses: `node scripts/capsule-checks.mjs gaze`.

## AI assistance

- Code: written with Claude Code (Anthropic) to my design documents; I tested at checkpoints on my
  Mac. This covers the capsule, the companion, the runtime, the checks and the analysis scripts.
- Inside the system: the Director calls Claude models (Haiku for timing, Sonnet for composing the
  card). Gaze comes from Meta's open eye-tracking model (`projectaria_eyetracking`).
- The two figures, the tables on these pages and the script that computes them from the session
  log were made with Claude Code.
- The design and reflection page holds my own answers. I gave them in Chinese; Claude Code
  translated and arranged them. The "mixed-initiative" reading and the caveat about inward eye
  cameras came out of a discussion with it. The bullet lists marked "as built" are facts about the
  system that it added.
