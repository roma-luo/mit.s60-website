---
id: week5-langfuse
label: WEEK 05 LANGFUSE
title: Week 5 Langfuse: dataset, experiments and traces
section: week 5
answer: How the Liminal evaluation is instrumented in Langfuse: a dataset of 40 task and trial items, one experiment run per agent, one trace per episode with every LLM call and decision, and scores for success, wake timing and belief accuracy. Plus the code and an example run.
tags: [week5, langfuse, instrumentation, traces, code]
keywords: [week 5, week five, langfuse, dataset, experiment, experiments, trace, traces, generation, scores, instrumentation, code, run_suite, example run, liminal-eval]
attachments: [langfuse_dataset.jpg, langfuse_experiments.jpg, langfuse_trace.jpg, langfuse_scores.jpg]
---
## 3. Langfuse instrumentation

`eval/run_suite.mjs` uses the Langfuse JS SDK (v6, OpenTelemetry).
- **Dataset** `liminal-tasks`: one item per task × trial (40 items), with the task, trial and seed as input and the objective as expected output.
- **Experiments**: one run per agent (`liminal-silence`, `liminal-rule`, `liminal-llm`) on that dataset, so the three runs can be compared item by item.
- **Traces**: one per episode. Inside it, an `episode` agent span (input: task, seed, objective; output: scores and the event log), one **generation** per LLM call (full prompt, raw reply, tokens, latency), and one **event** per decision every 30 s (what the agent saw, what it did, its reason, and the hidden stage as grader-only metadata).
- **Scores** on each trace: `success`, `wake_timing` (categorical), `wake_in_N1`, `n2_seconds`, `startles`, `asleep_at_end`, `woken_by_sound`, and for the LLM `belief_accuracy` and `false_sleep_claims` from the judge. Run-level scores: `pass@1`, `pass@5` and `pass^5` (mean over tasks) and `pass@1` per task.

![Langfuse dataset](langfuse_dataset.jpg)

*The task suite as the Langfuse dataset `liminal-tasks`: one item per task and trial, with the seed as input and the objective as expected output.*

![Langfuse experiments](langfuse_experiments.jpg)

*The three experiment runs on that dataset. The score columns count each run's 40 episodes: success true 23 (LLM), 27 (rule), 11 (silence); wake in N1 9, 14 and 0.*

![Langfuse trace](langfuse_trace.jpg)

*The trace analysed in Section 5. Left: one generation per LLM call and one event per decision. Right: the final call, where the agent sees drowsiness 86 to 89 with the label `light` and still answers "Woken at 240s, now awake in light sleep. Capture idea now."*

![Langfuse scores](langfuse_scores.jpg)

*The scores attached to that trace: success false, wake timing in N1, belief accuracy 0.80 from the judge.*

## 7. Code and example run

Code: `liminal-eval/` in the course repo (Node 18 or later).
```
liminal-eval/
├── sim/            the Week 4 environment, copied, plus a forced sensor dropout option, a grader-only event log and the verified() layer
├── eval/
│   ├── tasks.mjs       the 8 task instances and seeds
│   ├── scorers.mjs     M1, M2, safety, pass@k and pass^k, and the M3 judge
│   ├── run_suite.mjs   runs one agent over the suite and logs it to Langfuse
│   ├── check_tasks.mjs offline sanity check with many trials, no API
│   └── results/        silence.json, rule.json, llm.json (the Langfuse runs: every episode, decision and score)
│                       rule_k40.json, rule_verify_k40.json (the offline 40-trial runs of Section 6.1)
├── make_w5_figs.py the four figures
├── package.json  .env.example  .gitignore
```
**Run**
```
npm install
# put Langfuse and Parley keys in .env (see .env.example)
node eval/run_suite.mjs --agent silence
node eval/run_suite.mjs --agent rule
node eval/run_suite.mjs --agent llm
# Section 6.1, offline, 40 trials per task
node eval/run_suite.mjs --agent rule --no-langfuse --trials 40
node eval/run_suite.mjs --agent rule --verify --no-langfuse --trials 40
# the same layer on the LLM (not run yet): node eval/run_suite.mjs --agent llm --verify
python make_w5_figs.py eval/results images
```
**Example run** (rule agent, console output, abridged):
```
LIMINAL Week 5 suite: agent rule, 8 tasks x 5 trials, judge off, Langfuse on
task                successes pass@1 pass@5 pass^5 startles wake_in_N1
dive_me             3         0.6    1      0      0.2      0.6
...
guard_w4            5         1      1      1      0        
overall { n: 40, successes: 27, 'pass@1': 0.675, mean_task_pass_at_k: 1, mean_task_pass_pow_k: 0.25 }
Langfuse experiment: https://cloud.langfuse.com/project/.../experiments/results?baseline=deacf889181130ca
```
