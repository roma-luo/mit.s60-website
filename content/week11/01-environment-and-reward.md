---
id: week11-environment
label: WEEK 11 ENVIRONMENT
title: Week 11 Agentic RL: teaching an agent when not to interrupt
section: week 11
answer: My week eleven build. I used reinforcement learning to train an agent that decides when a writer should see messages from three background AI agents: now, at the writer's next natural pause, in an end-of-session digest, or never. The goal is to protect the writer's focus while still getting time-critical information to them before it goes stale. The writer is a simulated person whose hidden focus drops when interrupted mid-sentence.
tags: [week11, reinforcement learning, rl, ppo, attention, interruptions, notifications, simulated user, reward design]
keywords: [week 11, week eleven, eleventh week, agentic rl, reinforcement learning, ppo, reward function, reward design, reward hacking, simulated user, simulated writer, attention, focus, flow, interruptions, notifications, digest, hold, urgent, kairos, director]
attachments: [week11-architecture.png]
---
# Week 11: Teaching an agent when not to interrupt

## Objective

When several AI agents work in the background for one person, the hard question is not what
they produce but **when the person should see it**. A message that arrives mid-sentence costs
more than the few seconds it takes to read: focus drops and takes minutes to come back. But a
system that never interrupts lets time-critical things go stale, like "the call starts in 3 minutes".

This week I trained an agent to make that trade-off. A person writes for 30 minutes while three
background agents (research, email, calendar) produce ten messages. For every message the agent
chooses one of four actions:

| action | meaning |
| --- | --- |
| `NOW` | show it immediately, even mid-sentence |
| `HOLD` | show it at the writer's next natural pause (end of a sentence or paragraph) |
| `DIGEST` | put it in a digest shown at the end of the session |
| `DROP` | never show it |

The human outcome I want to maximize is **uninterrupted writing plus timely, useful information**.
I measure it with four numbers: words written, mid-sentence interruptions, the share of
high-urgency messages delivered before their deadline, and the information value the writer received.

This is the smallest version of the decision the Director makes in my final project (Kairos):
whether, when and how an agent's output reaches the person.

## Environment

![Architecture: the background agents, the trained delivery policy, the simulated writer and the reward](week11-architecture.png)

**The writer (hidden state).** The writer is a programmatic simulation, not an LLM. Time moves in
5-second ticks. The writer has a hidden focus level f between 0 and 1 and writes `wmax × f` words
per tick. While writing, focus recovers toward 1. Natural pauses start at random; they are the
moments when a sentence or paragraph ends. Showing a message mid-sentence multiplies focus by
(1 − drop); showing it at a pause costs only 20% of that. Reading a message takes 10–15 seconds
of no writing.

There are three writer types. In each episode their speed, recovery, focus loss and pause rate are
randomly scaled (by ±15%, ±20%, ±15% and −20%/+25%) so that no two writers are the same:

| writer type | words/tick at full focus | focus recovery/tick | focus lost when interrupted | mean gap between pauses | read time |
| --- | --- | --- | --- | --- | --- |
| deep_focus | 3.6 | 0.018 | 75% | ~200 s | 15 s |
| steady | 3.0 | 0.035 | 55% | ~120 s | 15 s |
| scattered | 2.4 | 0.060 | 35% | ~70 s | 10 s |

**Messages.** Each of the ten messages has an agent, an urgency and a relevance (0–1).
High-urgency messages go stale after 3 minutes (base value 3.0), medium after 10 minutes (1.5),
low after more than 30 minutes (0.6). A message's value is base × relevance, decaying by up to 30%
before its deadline and dropping to 15% once stale.

**Observations.** The agent cannot see the writer's focus. It sees 17 numbers: the message's
urgency, agent and relevance; a noisy recent typing rate (a proxy for focus); whether the writer
is at a pause right now; time since the last pause and since the last interruption; how many
messages are held and in the digest; the clock, the time left and the message's deadline.

**Transitions and episodes.** One episode is one 30-minute session (360 ticks) with ten
decisions, one per arriving message. After each decision the simulator runs tick by tick until the
next message arrives; held messages are shown at the next pause. At minute 30 the digest is shown
and the episode ends. Between episodes, the writer type, its parameters, the arrival times,
agents, urgencies, relevances and the timing of pauses all change.

## Reward

The reward is given after every decision and covers the simulated time until the next message
arrives; the last step also includes the digest:

```
r = 0.02 × words written
  + value of messages shown in this interval (decays with delay)
  − 0.02 × words-equivalent of the time spent reading them (digest included)
  − 4.0 × (0.5 + 0.5 × relevance) for every high-urgency message that misses its deadline
```

Writing is the flow part of the outcome, value is the information part, the reading charge makes
the user's time count, and the deadline penalty makes missing urgent information costly.

### Testing the reward before training

Before training anything, I scored six fixed policies on 500 episodes that are never used for
training or testing:

| fixed policy | reward v1 | reward v2 | urgent on time | mid-sentence interruptions | words |
| --- | --- | --- | --- | --- | --- |
| drop everything | 15.22 | 11.69 | 0.00 | 0.0 | 937 |
| digest everything | 16.67 | 13.29 | 0.04 | 0.0 | 937 |
| random | 17.39 | 15.46 | 0.45 | 2.1 | 805 |
| always NOW | 18.20 | 18.20 | 1.00 | 8.2 | 597 |
| always HOLD | 21.58 | 21.02 | 0.84 | 0.0 | 839 |
| rule: urgent NOW, medium HOLD, low DIGEST (relevance > 0.4) or DROP | 21.90 | 21.90 | 1.00 | 2.0 | 798 |

The ordering looked right at first: dropping or digesting everything loses, and interrupting for
everything costs a third of the writing. But the first version of the reward (v1, deadline penalty
2.0) had a gap. When I tried mixes of the rule on 1000 reward-design episodes, **"HOLD everything"
(21.46) scored the same as "urgent NOW, everything else HOLD" (21.37)**, even though holding
everything missed 18% of urgent messages. v1 barely cared about urgent information. My first PPO
runs under v1 fell into exactly this: after 20 iterations the policy held 93% of messages, and a
longer run settled at 99%.

In v2 I doubled the deadline penalty to 4.0. After that, urgent-NOW beats hold-everything
(21.37 vs 20.85), and the always-drop and always-digest shortcuts fall further behind. All results
below use v2.

### Ways the agent could game the reward

I wrote eight unit tests (`tests/test_reward.py`) for the shortcuts I could think of: dropping
everything and digesting everything must lose to the rule; constant interruption must cost words
and reward; an interruption at a pause must cost less focus than one mid-sentence; value must
decay with delay; an episode must be reproducible from its seed. All eight pass.

Two gaps remain open. First, junk in the digest is charged only as reading time, so putting
low-value messages in the digest is almost free. Second, the reward trusts my simulator's model of
focus completely; if the simulator is wrong, the agent learns the wrong thing very well. The first
gap showed up in the evaluation (see the next page).
