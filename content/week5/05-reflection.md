---
id: week5-reflection
label: WEEK 05 REFLECTION
title: Week 5 Reflection: Evaluating Liminal
section: week 5
answer: My reflection on evaluating Liminal. The agent can send the wake cue at the right moment and the chime still fails to wake the person; it never checks. It must doubt not only the headband but the effect of its own actions. Next: check every action, then rerun the suite.
tags: [week5, reflection, lessons, ai disclosure]
keywords: [week 5, week five, reflection, what i learned, demo, improve, next step, ai use, disclosure]
attachments: []
---
## 8. Reflection

**What the evaluation showed that a demo would not.** The agent can read the situation correctly and send the wake cue at exactly the right moment, and the chime still does not wake the person. The agent does not check. It assumes "I sent the wake, so they are awake" and goes on to ask for the idea. A demo would never show this, because in the demo that one chime happened to work. It connects to what I found in Week 4: the headband's judgment cannot be trusted, so I had to pick out the data I could not trust. The evaluation shows that the agent has to doubt not only the headband, but also the effect of its own actions.

**What I would improve.** The agent, first. After every action it should check that the action worked before it moves on: after the wake cue, wait until the observations show the person is really awake (drowsiness drops, the label turns `awake`) before asking for the idea, and if they are still asleep, wake them gently once more. In the same spirit, it should only believe the person is asleep when two readings in a row agree, not on one high reading. Then I would rerun the same suite on new seeds and see whether the 7 of 25 captures during sleep go to zero. That is the point of having the evaluation: it shows the problem, and it can show whether the fix worked.

## 9. AI-use disclosure

I chose what to evaluate and approved the task suite. Claude wrote the evaluation code (task suite, scorers, judge, Langfuse runner and figures) and drafted this document from my decisions and answers. I ran every Langfuse experiment on my own machine with my Langfuse and MIT Parley keys. On my instruction, Claude also implemented the fix proposed in my reflection and ran the offline test in Section 6.1. Claude read the results and traces and proposed the failure cases; I reviewed them and chose what to present, and the reflection is my own view. Claude and I reviewed this document before submitting.
