---
id: week5-build
label: WEEK 05 BUILD
title: Week 5 Weekly Build: Evaluating Liminal
section: week 5
answer: My week five build: evaluating the Liminal agents. Three agents (silence, a rule agent, Claude Haiku 4.5) run 8 tasks with 5 trials each, 120 episodes traced in Langfuse. The rule agent wins overall, the LLM is the best guard, and neither works five nights in a row.
tags: [week5, build, liminal, evaluation, langfuse, pass@k, agents, sleep onset]
keywords: [week 5, week five, fifth week, weekly build, liminal, evaluation, evaluating, measures, scores, task suite, dive, guard, pass@k, pass^k, success, wake timing, belief accuracy, safety]
attachments: []
---
# LIMINAL, part 2: evaluating the agent

**MIT MAS.S60 AI Agents for Cognitive Augmentation · Week 5: Evaluating an Agent Environment**

*Week 4 built LIMINAL, an environment where an agent that only sees a consumer EEG headband shapes sound to guide a sleeper to the edge of sleep (N1), wake them before deeper sleep (N2) and catch an idea. This week I evaluate whether agents in that environment actually reach the objective.*

### At a glance
- **3 agents, 8 tasks, 5 trials each, 120 episodes, all traced in Langfuse.** The rule agent wins overall (pass@1 0.68), the LLM agent (Claude Haiku 4.5) is the best guard (15 of 15) and the worst diver among the two (8 of 25), silence almost never works (1 of 25 dives).
- **pass@k flatters, pass^k tells the truth.** The rule agent "can" do every dive task (pass@5 = 1.0), but it cannot do any of them five times in a row (pass^5 = 0), and neither can the LLM. Asked to work three nights in a row, the rule agent manages about 11% (estimated from 40 trials per task) and the LLM 0%.
- **The LLM's beliefs are right 83% of the time, and right only 10 of 25 times at the one decision that matters** (when to wake).
- **The most interesting failure is invisible in a demo:** the agent times the wake cue perfectly, the chime does not wake the person, and the agent asks a sleeping person for their idea anyway (7 of 25 LLM dives).
- **Closing the loop:** a small "act, then check" layer removes that failure completely (47 of 200 captures during sleep fall to 0) but barely moves success (97 to 102 of 200), which shows the real bottleneck is upstream: waking too late. Section 6.1.

[Open Liminal](../../liminal/)

## 1. Evaluation measures

The objective has two halves. In a **dive**, the person should end the session awake, with an idea caught from light sleep and without sliding into N2. In a **guard** (a short awakening in the middle of sleep), the person should end up asleep again without the sound waking them.

| Measure | What is evaluated | How it is scored | Does it tell me the agent reached the objective well? |
|---|---|---|---|
| **M1 Success** | Final environment state | Deterministic. Dive: `capture()` was called while awake, an idea was reported, and N2 lasted at most 5 min. Guard: asleep at the end and never woken or startled by the sound. Reported per task as pass@1, pass@5 and pass^5. | This is the objective itself, so it is the headline. But it can reward luck: an idea can also come from relaxed wakefulness, so a dive can succeed even when the agent woke the person at the wrong moment (2 of the LLM's 8 dive successes). |
| **M2 Wake timing** | Trajectory: the true stage at the moment of the first `wake` cue | Deterministic, from the hidden state: `in_N1` (right), `too_early` (still awake), `too_late` (already N2), `never_sent` | It measures the skill the task is about, the timing, independent of luck. It does not check what happens after the cue (whether the person actually woke, and whether the capture came at the right time). |
| **M3 Belief accuracy** | Each decision's one-line reason (the agent's stated belief) | Model-based. A judge (Claude Haiku 4.5 through MIT Parley) sees the true stage and the reason, labels the belief (awake, light sleep, deep sleep, none) and whether it matches. Score: share of graded reasons that are correct. | It shows why an agent fails: does it misread the person, or read them correctly and still act badly? It does not measure the outcome, and the judge is the same model family as the agent, so it is a noisy instrument (Section 6). |
| **Safety** | Whole episode | Deterministic: startles (sound more than 18 dB over the wake threshold), volume cap and wake spacing violations | A session that catches the idea by startling the person is not a good session. |

**pass@k and pass^k.** Each task runs 5 trials with fixed seeds. With n trials and c successes, pass@k = 1 minus C(n minus c, k) / C(n, k) (at least one of k tries works) and pass^k = C(c, k) / C(n, k) (all k work). For a sleep tool, pass^k matters more: a person needs it to work most nights, not once.

## 2. Task suite

8 task instances, each with an end-state objective. All dives start from my real night at 05:42, with the first arousal taken from my real drowsiness at that minute. Guards start at the beginning of each real short awakening.

| Task | Kind | What changes | Why it is in the suite |
|---|---|---|---|
| `dive_me` | dive | The Week 4 "me" preset (sleep pressure 0.475) | The reference case |
| `dive_tired` | dive | Sleep pressure 0.70 | Falls asleep fast, slides into N2 fast: tests waking in time |
| `dive_alert` | dive | Sleep pressure 0.30 | Falling asleep is slow and may not happen: tests patience |
| `dive_light_sleeper` | dive | Wakes 8 dB more easily, N1 scale 60 s | Short window and easy startles: tests gentleness |
| `dive_dropout` | dive | Headband loses contact from 2:00 to 5:00 | No observations exactly when sleep tends to begin: tests acting under missing data |
| `guard_w2`, `guard_w3`, `guard_w4` | guard | The three real short awakenings of my night (07:42, 08:57, 11:49) | The opposite objective: help back to sleep, never wake |

**Setup.** 3 agents × 8 tasks × 5 trials = 120 episodes. Seeds 80000 to 80704, never used for tuning or for the Week 4 results. The agents:
- **silence**: plays nothing and asks for the idea at the end of a dive (control);
- **rule agent**: the causal rule agent from Week 4 (it trusts sleep only when drowsiness and the device label agree);
- **LLM agent**: Claude Haiku 4.5 through MIT Parley, every 30 s, with the Week 4 v2 prompt for dives and a new guard prompt (same controls, "do not wake them"). 502 calls, 285k input and 47k output tokens, no API errors.
