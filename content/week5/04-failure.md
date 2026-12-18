---
id: week5-failure
label: WEEK 05 FAILURE
title: Week 5 Failure Analysis: closing the loop
section: week 5
answer: Where the Liminal agents fail in the agent and environment loop: false sleep signals, missing data, and not checking that the wake cue worked. An act, then check layer drops captures during sleep from 47 of 200 to 0, but success barely moves: the real bottleneck is waking too late.
tags: [week5, failure analysis, closing the loop, verification, limits]
keywords: [week 5, week five, failure, failure analysis, failures, closing the loop, act then check, verified, fix, bottleneck, too late, limits, limitations]
attachments: [w5_closing_loop.png]
---
## 6. Failure analysis

Where in the agent and environment loop the failures happened:

| Stage of the loop | Failure | Evidence |
|---|---|---|
| **Observation** | The device label and drowsiness spike while the person is still awake | LLM woke too early in 11 of 25 dives; rule agent 4 of 25 because it needs two agreeing signals |
| **Observation** | Missing data at the critical moment | `dive_dropout`: LLM 0 of 5, wake cues in N2 in 4 of 5 |
| **Policy** | Treats one high reading as proof of sleep; reads `rem` as "deep sleep" | Belief correct at the wake decision in only 10 of 25 dives |
| **Action to transition** | The wake chime does not always wake | Of the 9 LLM wake cues that landed in N1, 3 still failed; in 2 of them the person stayed asleep |
| **Policy** | Does not check that its action worked before the next step | 7 of 25 LLM captures happened while the person was asleep |
| **Policy (strength)** | Adapts the sound to the state | LLM lowered the guard volume as sleep deepened: 15 of 15 guards |
| **Evaluation itself** | M1 can reward luck; the judge can over-read reasons | 2 of 8 LLM dive successes came with a too-early wake; the judge marked "maintain calm sound to deepen sleep onset" as a claim of light sleep |

### 6.1 Closing the loop: testing the fix

My reflection (Section 8) proposes that the agent should check that its action worked. To see whether the evaluation can show a fix working, I added a thin **act, then check** layer (`verified()` in `sim/agents.mjs`) that wraps any dive agent and reads observations only:
- it holds back `capture()` until the headband shows the person awake (label `awake` and drowsiness below 50);
- if the person is still asleep 60 s after the wake cue, it sends one more gentle wake cue (at most twice, which respects the environment's 60 s spacing rule).

The LLM cannot be rerun from where this was built (it needs my API key on my machine), so I tested the layer on the rule agent, offline, with 40 trials per task instead of 5 (`--trials 40 --no-langfuse`, 320 episodes per agent, same seeds for both).

![Closing the loop](w5_closing_loop.png)

*Figure 4. Left: the true stage when each dive asked for the idea. Right: pass^k averaged over the five dive tasks.*

| Rule agent, 40 trials per task | Asked while asleep | Ideas caught (dives) | Dive pass^3 | Startles per dive | Guard success |
|---|---|---|---|---|---|
| without the layer | 47 of 200 (10 in N1, 37 in N2) | 97 of 200 | 0.107 | 0.22 | 112 of 120 |
| with act, then check | **0 of 200** | 102 of 200 | 0.123 | 0.23 | 112 of 120 |

**What this shows.** The layer does exactly what it was built to do: no sleeping person is ever asked for an idea again, at no cost in startles or guard success. But success barely moves (plus 5 of 200, well within noise). The evaluation explains why: the layer held the capture back in 28 sessions, and all 28 ended in N2, most of them after a wake cue that had already come too late. The re-wake was used in 49 sessions and turned only 3 failures into successes. Checking the action was necessary, but it was not the bottleneck. The bottleneck is upstream: wake cues that come too late (37 of the 47 asleep captures were already in N2). That is where the next fix should go, and a single demo could not have told me that.

### 6.2 Limits of this evaluation
- 5 trials per task is small: a pass@1 of 0.4 has a 95% interval of roughly 12 to 77%. The ranking between rule and LLM on dives (13 vs 8 of 25) is suggestive, not proven. The 40-trial offline runs in 6.1 show how much 5 trials can move: the same rule agent scores 13 of 25 dives with 5 trials and 97 of 200 with 40.
- The act, then check layer has not yet been tested on the LLM, which is where the failure was found.
- The judge is Claude Haiku grading Claude Haiku. I have not yet checked its labels by hand.
- Everything inherits the Week 4 limits: one person, one morning, an unvalidated headband and a simulator whose insight model was fitted after its own prediction failed.
