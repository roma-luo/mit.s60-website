---
id: week11-reflection
label: WEEK 11 REFLECTION
title: Week 11 Reflection: the reward is the design
section: week 11
answer: What I learned from training an interruption-timing agent with RL. Testing the reward found a real flaw before training did, a four-line rule was almost as good as RL in this environment, and an independent judge disagreed with the reward on digest clutter. Also the limitations, what I would improve, and how I used AI this week.
tags: [week11, reflection, lessons, limitations, reward design, proxy reward, ai disclosure]
keywords: [week 11, week eleven, reflection, lessons learned, what i learned, limitations, future work, improvements, reward design, proxy, goodhart, simulator, llm judge, ai use, disclosure, claude]
attachments: []
---
## What I learned

Going into this week, I expected most of the work to be getting PPO to train cleanly. Instead, the
hardest decisions were all in the reward function. Version 1 looked sensible on paper and passed my
first sanity checks, yet when I tested mixed policies before training, "HOLD everything" scored
about the same as delivering urgent messages immediately (21.46 vs 21.37) while letting 18% of
urgent messages go stale. Without that pre-training check, I would have treated the early PPO
collapse as purely a hyperparameter problem and missed a real flaw in the reward.

I was also surprised by how hard it was to beat a four-line rule. Trained only from session
outcomes, PPO converged to almost the same urgency split I would have written by hand, finishing
just 0.09 reward ahead of the rule. Looking back, that makes sense for how I set up the
environment: when urgency and relevance arrive as clean numbers, the decision is close to a lookup
table. RL makes more sense when good timing depends on patterns a designer cannot write as simple
thresholds, like how a specific person recovers from an interruption or when their next pause is
coming. Even here, the agent had a signal for whether the writer was pausing and barely learned to
use it.

The blind judge results made me rethink how I evaluate policies. The trained policy beat the rule on
total reward, yet Claude Sonnet 5.5 still preferred the rule in 12 of 19 sessions. In 11 of its 19
explanations it pointed to digest clutter, which the reward barely penalizes. Nineteen comparisons
from a single model are thin evidence about what real people would prefer, so I treat this as a
warning flag. For Kairos, it means my offline evaluation needs metrics the Director is never trained
on, and eventually ratings from real writers alongside any model-based check.

## Limitations

- The writer is a model I invented. Focus loss, recovery and pause rates are plausible guesses,
  not fitted to anyone, and the policy is only as good as those guesses.
- The agent is told each message's urgency and relevance. In reality these would be inferred, with
  errors, by a model reading the message.
- The evidence that the outcome, and not only the proxy, improved comes from one LLM judge reading
  text summaries in 19 comparisons. That is weak evidence about real people.
- The improvement over the rule is real but small, so the interesting results here are about the
  method (reward testing and proxy checks) more than about the trained policy.

## What I would improve

1. **Reward v3 with a clutter cost** for each low-value message in the digest, then a check against
   human ratings rather than the same judge, so the judge does not become the new proxy.
2. **Noisy message metadata**: give the agent estimated urgency and relevance, or let a small LLM
   read the message text and make the decision, trained with LoRA and GRPO.
3. **Fit the simulator to real typing logs** from the Kairos pilot, and re-train per writer type to
   see whether the policy learns to use the pause signal.

## AI disclosure

The idea came from my own final project (Kairos). I chose the RL track and approved the plan. I used
Claude Code (Claude Opus 5.5) to propose the environment, reward and evaluation design, implement the
simulator, reward, PPO training loop, unit tests, and evaluation and plotting scripts, run the
experiments, and draft the text of these pages from the measured results; the change from reward v1
to v2 was its proposal, which I accepted. I reviewed all results, rewrote the reflection in my own
words, and edited the pages. Claude Sonnet 5.5 served as the blind LLM judge. I relied on AI because
the deadline was tight and the experiment had many moving parts. I can explain every term of the
reward, the PPO update, and every number reported here.
