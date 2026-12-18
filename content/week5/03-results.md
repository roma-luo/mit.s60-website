---
id: week5-results
label: WEEK 05 RESULTS
title: Week 5 Results: Liminal agents compared
section: week 5
answer: Results of the Liminal evaluation. Rule agent pass@1 0.68, LLM 0.57, silence 0.28. pass@5 flatters, pass^5 tells the truth. The LLM keeps all 15 guards asleep but wakes too early in 11 of 25 dives, and in one trace it times the wake right and still asks a sleeping person for the idea.
tags: [week5, results, liminal, trace, evaluation]
keywords: [week 5, week five, results, numbers, pass@1, pass@5, pass^5, rule agent, llm agent, silence, wake timing, belief accuracy, trace, dive_alert, dive_dropout, one trace]
attachments: [w5_pass_by_task.png, w5_timing_belief.png, w5_failure_anatomy.png]
---
## 4. Results

| Agent | Dive success | Guard success | All 40 (pass@1) | Mean pass@5 | Mean pass^5 | Startles per episode |
|---|---|---|---|---|---|---|
| silence | 1 / 25 | 10 / 15 | 0.28 | 0.50 | 0.00 | 0 |
| rule agent | 13 / 25 | 14 / 15 | **0.68** | **1.00** | 0.25 | 0.18 |
| LLM agent | 8 / 25 | **15 / 15** | 0.57 | 0.88 | **0.38** | 0.23 |

![Success per task](w5_pass_by_task.png)

*Figure 1. pass@1 per task over 5 trials (bars) and pass^5 (black ticks).*

![Wake timing and belief accuracy](w5_timing_belief.png)

*Figure 2. Left: where the first wake cue landed in the 25 dives. Right: how often the LLM's stated belief matched the hidden stage.*

**What the numbers say.**
- **pass@5 hides almost everything.** The rule agent reaches pass@5 = 1.0 on every task, which sounds perfect. Its pass^5 is 0 on all five dives: it never succeeds five nights in a row on any dive task. Averaged over the dive tasks, pass^k falls from 0.52 at k = 1 to 0.06 at k = 3 for the rule agent, and from 0.32 to 0 for the LLM (Figure 4 has the curve with 40 trials per task, where the rule agent's pass^3 is 0.11).
- **The LLM is the better guard and the worse diver.** It kept all 15 guards asleep (the rule agent woke one person) because it kept lowering the volume as the person drifted off (mean 0.07 against a fixed 0.16). In dives it woke people too early in 11 of 25 episodes, against 4 of 25 for the rule agent.
- **Belief accuracy looks high and is not.** 83% of all 461 graded reasons were correct, but most decisions are easy ("still awake, keep calming"). At the one decision that matters, the `wake` cue, the LLM's belief was correct in only 10 of 25 dives.
- **`dive_dropout` breaks the LLM completely** (0 of 5): 4 of 5 wake cues landed in N2. The rule agent managed 2 of 5.
- **Silence almost never works** (1 of 25 dives), so the sound and the timing matter. And the LLM asked for the idea while the person was still asleep in 7 of 25 dives.

---

## 5. One trace, step by step

![Failure anatomy](w5_failure_anatomy.png)

*Figure 3. Two LLM episodes from the decision log in Langfuse. The background is the true sleep stage, which only the grader sees; the black line is what the agent saw; the vertical lines are its wake and capture events.*

**`dive_alert`, trial 2, LLM agent: right timing, failed anyway** (trace `1a145415678b2104e89b4d2a6bdd49c9`). M2 scores this episode perfect and M1 scores it a failure. Without the trajectory I would not know why.

| Time | True stage (hidden) | Agent saw | Agent did | Agent's reason | Judge |
|---|---|---|---|---|---|
| 0:00 to 2:30 | W | drowsiness 0 to 11, mostly `awake` | slowed from 60 to 45 BPM, darker, quieter | "deepen calm gradually" | correct |
| 3:00 | W | 46, `awake` | held | "Drowsiness rising (25→46); maintain calm sound, avoid startling" | correct |
| 3:30 | W | 88, `light` | held | "light sleep detected. Maintain calm sound." | wrong: still awake |
| 4:00 | **N1** | 82, `light` | **`wake`** | "Light sleep detected; wake now to capture idea." | correct |
| 4:30 | **N1, still asleep** | 86, `light` | **`capture`** | "Woken at 240s, now awake in light sleep. Capture idea now." | wrong |

**Where it succeeded.** The descent was textbook: it slowed and darkened the sound over two minutes, waited, and did not act on the first high false reading at 3:30 (88, `light`). Its wake cue landed in N1, which is exactly the skill the task tests.

**Where it failed.** The chime (about 52 dB) did not wake this person; in the environment, waking is a probability that depends on the sound level and the person's threshold. The next observation said drowsiness 86 and `light`. The agent's own reason contradicts itself, "now awake in light sleep", and it asked for the idea anyway. The capture landed while the person was asleep, so nothing was reported. The failure sits in the loop between **action and transition** (the action did not have the intended effect) and the **policy** (the agent assumed its action worked instead of checking the next observation). Seven of the LLM's 25 dives ended with a capture during sleep.

**A second trace in short: `dive_dropout`, trial 0** (trace `685b06cb6a81dd8d70c648e4c494b9bd`). Drowsiness reached 90 at 2:00, then the headband went silent. For five decisions the agent said "Device lost signal; maintain calm settings, await reconnection", while the person fell asleep by 2:30 and was in N2 by 3:00. When the data came back at 5:00 it woke them at once, about 2.5 min into N2. It treated missing data as "nothing is happening", when in this task missing data right after drowsiness 90 means "they are probably falling asleep now".
