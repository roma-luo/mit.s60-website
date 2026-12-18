---
id: week11-evaluation
label: WEEK 11 TRAINING AND EVALUATION
title: Week 11 Training and evaluation: PPO against a simulated writer
section: week 11
answer: How the week 11 agent was trained and how it did. A small PPO policy, trained on 102,400 simulated writing sessions per run, reached 22.02 reward on 1000 held-out sessions against 17.22 before training, and delivered 99.7% of urgent messages on time instead of 51%. It learned the same urgency structure as a hand-written rule and beat it by a small but consistent margin. A blind LLM judge still preferred the rule in 12 of 19 sessions, mostly because the trained agent almost never drops anything and fills the digest with low-value messages the reward barely penalizes.
tags: [week11, ppo, training, evaluation, wandb, baseline, llm judge, proxy reward, results, failure]
keywords: [week 11, week eleven, training, ppo, actor critic, gae, entropy, weights and biases, wandb, w&b, evaluation, test set, baseline, untrained, rule, results, llm judge, sonnet, proxy reward, reward hacking, digest clutter, failure, learned behavior, example run]
attachments: [week11-wandb_training_curves.png, week11-comparison.png, week11-timeline_trained.png, week11-timeline_rule.png, week11-example-run.txt]
---
## Training

**Model.** I did not fine-tune an LLM. The policy is a small actor-critic network that picks one
of the four delivery strategies, which the assignment allows ("train a smaller policy that
selects between different agent actions or strategies"): 17 inputs → 128 → 128 (tanh) → 4 action
logits plus 1 value output, about 19,500 parameters, all of them trained.

**Algorithm.** PPO with the clipped objective and generalized advantage estimation, written in
PyTorch (`attnrl/ppo.py`). Each iteration collects 512 fresh episodes by sampling from the current
policy (5,120 decisions), then runs 4 epochs of minibatch updates.

| setting | value |
| --- | --- |
| iterations × episodes | 200 × 512 = 102,400 episodes (1.02M decisions) per run |
| optimizer | Adam, learning rate 1e-3, gradient-norm clip 0.5 |
| PPO | clip 0.2, 4 epochs, minibatch 512, value coefficient 0.5, entropy coefficient 0.05 |
| returns | γ 0.99, GAE λ 0.95 |
| seeds | 3 independent runs, ~10 minutes each on a laptop CPU |

**Data splits.** Every episode is generated from a seed, so I split by seed range: training
0–499,999 (fresh episodes every iteration), reward design 500,000–699,999, validation
800,000–800,299, test 900,000–900,999. Every 5 iterations the greedy policy is scored on the 300
validation episodes and the best checkpoint is kept. The best validation rewards were 21.75
(seed 1), 21.76 (seed 2) and 21.76 (seed 3); I took seed 2 and touched the test set once.

**Tuning.** Three short runs under reward v1: with entropy coefficient 0.01 (30 iterations) and
0.03 (120 iterations, learning rate 3e-4, 64 hidden units) the policy collapsed onto "HOLD
everything"; with 0.05, learning rate 1e-3 and 128 hidden units it kept exploring and reached the
rule's level. For the final runs I switched to reward v2 and kept the 0.05 settings. Because I
changed the reward and the settings together, I cannot say how much of the original collapse came
from the reward flaw and how much from too little exploration.

![PPO training exported from Weights & Biases: reward, interruptions, urgent-on-time rate, entropy, action mix and KL for three seeds](week11-wandb_training_curves.png)

Reward rises from about 15 to the rule's level within 25 iterations and then creeps slightly
above it (dashed line: the rule on the validation set). On validation, interruptions start near zero,
because early on the policy mostly holds or digests, then rise to about 2 per session once it learns that urgent
messages are worth an interruption. The runs were tracked in a W&B project (`w11-attention-rl`) that my organization's privacy
settings keep team-only, so the chart above is exported from it with `scripts/export_wandb.py`,
and the full per-iteration history of each run is in the code folder as CSV
(`results/wandb_history_ppo-seed*.csv`).

## Evaluation on 1000 held-out sessions

![Test-set comparison of all policies on reward, words written, interruptions and urgent messages on time](week11-comparison.png)

| policy | reward (±95% CI) | words | mid-sentence interruptions | urgent on time | info value | mean delay | messages dropped |
| --- | --- | --- | --- | --- | --- | --- | --- |
| untrained (same network, random weights) | 17.22 ± 0.29 | 910 | 0.00 | 0.51 | 3.26 | 13.4 min | 3.27 |
| random | 15.72 ± 0.26 | 809 | 2.12 | 0.46 | 4.19 | 5.7 min | 2.58 |
| always NOW | 18.17 ± 0.15 | 599 | 8.35 | 1.00 | 7.52 | 0.0 min | 0 |
| always HOLD | 20.80 ± 0.22 | 839 | 0.00 | 0.82 | 6.59 | 1.6 min | 0 |
| hand-written rule | 21.93 ± 0.18 | 803 | 1.92 | 1.00 | 7.02 | 5.3 min | 1.35 |
| **trained (PPO)** | **22.02 ± 0.18** | 811 | 1.85 | 0.997 | 7.15 | 6.7 min | 0.004 |

**Before and after training.** Reward went from 17.22 to 22.02. The untrained network writes a
lot (910 words) only because it shows little during the session: it drops 3.3 of 10 messages,
the rest wait 13.4 minutes on average, and only half of the urgent messages arrive on time. The trained policy delivers 99.7% on time with fewer than two
mid-sentence interruptions per session.

**Against the rule.** Compared on the same 1000 sessions, the trained policy scores
+0.09 ± 0.02 higher and wins 63.6% of them. The averages point the same way for each writer type
(deep focus 24.15 vs 24.03, steady 22.22 vs 22.14, scattered 19.49 vs 19.41), though I did not test
the types separately. The gain is consistent but small: in this environment a four-line rule is
already a strong policy, and I did not find anything much better.

### What the agent learned

How often each action was chosen on 300 test sessions:

| message | NOW | HOLD | DIGEST | DROP |
| --- | --- | --- | --- | --- |
| high urgency | 96–98% | 2–4% | 0% | 0% |
| medium urgency | 0% | ~80% | ~20% | 0% |
| low urgency | 0% | <3% | ~98% | ~0% |

From the reward alone, the agent arrived at the same urgency structure a designer would write:
interrupt for urgent messages, wait for a pause for medium ones, let low ones wait for the digest.
It differs from my rule in two ways: it sends about a fifth of medium messages to the digest
instead of holding them for the next pause, and it **almost never drops anything** (0.004 messages
per session, against 1.35 for the rule). It barely uses the pause signal; its action mix is almost
the same whether the writer is typing or pausing.

An example run on one held-out session (deep-focus writer) shows the difference message by message
([full text](week11-example-run.txt)): the two policies make the same choices except for two
low-relevance messages, "Weekly review tomorrow" (relevance 0.35) and "Promo from software vendor"
(0.17), which the rule drops and the trained agent puts in the digest.

**A failure.** In a different held-out session (steady writer, below), a high-urgency message with relevance 0.2 arrives at minute 26.
The agent HOLDs it, betting on a pause. No pause comes before the session ends, and the deadline is
missed. The agent can see the time left in the session, but it did not learn to use it.

![Trained policy timeline: each row is a message; the line runs from arrival to delivery; red lines are mid-sentence interruptions](week11-timeline_trained.png)

## Did it improve the outcome, or only the proxy?

The reward says the trained agent is slightly better than the rule. To check that with something
that never sees the reward, I gave Claude Sonnet 5.5 the narrated sessions of both policies (same
writer, same messages, A/B order randomized) and asked it to score each on focus, urgency,
judgement and overall quality (1–5) and to pick one. Of 20 sessions, one reply could not be
parsed, leaving 19:

| | trained preferred | rule preferred | tie |
| --- | --- | --- | --- |
| blind LLM judge | 5 | 12 | 2 |

| rubric mean (1–5) | focus | urgency | judgement | overall |
| --- | --- | --- | --- | --- |
| trained | 4.00 | 4.16 | 3.32 | 3.58 |
| rule | 3.89 | 4.42 | 3.74 | 3.74 |

The most common reason, in 11 of the 19 explanations and 10 of the 12 sessions where it preferred
the rule, was that the trained agent cluttered the digest with low-value messages the rule dropped.
In the other rule-preferred sessions it pointed to how an urgent or held message was handled. Is that the reward or the training? I forced the trained policy to drop
low-urgency messages with relevance below 0.3. Its reward went up by only +0.027 ± 0.009 per
session, about 1% of the session-to-session noise. **So the reward does prefer dropping junk, but
by too little for PPO to notice, while the judge treats clutter as a real cost.** Compared with
no training, the agent clearly improved the outcome I measured (urgent information on time with few
interruptions). Compared with the rule it is about equal on those, slightly worse on urgent messages
(0.997 vs 1.00 on time; the judge also scored urgency 4.16 vs 4.42), and on clutter it did what the
proxy rewards rather than what the judge, standing in for a person, preferred. The fix is in the reward, for example a cognitive-load cost
for each low-value message in the digest. But tuning the reward until the judge agrees would just
make the judge the new proxy.

**Limits of these evaluations.** The writer is an invented model; its constants are not fitted to
any person. The agent is given urgency and relevance as clean numbers, while a real system would
have to infer them. The judge is one model reading text summaries, 19 comparisons, from the same
model family that helped me build the project. None of this shows that real people would write
more or feel less interrupted.

**Testing with real people.** In the Kairos pilot I would log real writing sessions (keystrokes,
pauses, when each message was shown) and compare the RL policy, the rule and a "show everything
now" baseline within subjects. Afterwards I would ask which interruptions were worth it and test
recall of the urgent messages. Words written and resumption time would come from the logs, and
perceived interruption and clutter from short ratings after each session. The simulator's
constants (focus loss, recovery, pause rate) could then be fitted to those logs.

## Code

Code, tests and the reproduction commands: [weekly_builds/week11](https://github.com/mitmedialab/agents2026-roma/tree/main/weekly_builds/week11).
`uv run pytest` runs the reward tests, `uv run python -m attnrl.ppo` trains, `uv run python -m attnrl.evaluate` reproduces the table above, and `uv run python scripts/demo.py` prints an example run.
