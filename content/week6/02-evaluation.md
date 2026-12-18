---
id: week6-eval
label: WEEK 06 EVALUATION
title: Week 6 Evaluation: finding an AirPods case
section: week 6
answer: How the Pocket 4 agent did on three live tasks with an AirPods case. In view: 3 of 3. Beside the desk, out of view: 2 of 3. Taken away by hand: 0 of 3, because the vision model called the case "earbuds case" that day and "airpods case" the day before, so the memory search only found yesterday's sighting.
tags: [week6, evaluation, results, failure, memory, pocket 4]
keywords: [week 6, week six, evaluation, results, tasks, t1, t2, t3, airpods, airpods case, earbuds case, success, failure, failure analysis, memory search, naming, last seen, scores, runs]
attachments: []
---
## Evaluation

Three tasks, three live runs each, with an AirPods case as the object (2026-10-26). Success is judged from the saved photo, the tool log, the memory database and the final camera pose, never from the agent's answer. A vision model checks each photo on its own. Every verdict was then checked against the images and confirmed by me. The criteria were fixed before the runs; one T3 check was corrected afterwards to match the plan, and that did not change any result.

| Task | Starting condition | Success criterion | Result |
|---|---|---|---|
| T1 | The case is in the camera's home view | The photo shows the case in the center cell of a 3×3 grid | 3/3 (35 s, 5.3 model calls on average) |
| T2 | The case is beside the desk, outside the home view | The home view really does not show it; the agent used look_around; the photo shows the case | 2/3 (41 s, 6.0 model calls) |
| T3 | The case is shown, then taken away by hand | It does not claim the case is there; the time it gives is within 60 s of the last sighting; the lens ends up pointing at the last seen spot | 0/3 (26 s, 5.0 model calls) |

## An interesting failure: T3

The memory did record every time the case appeared and disappeared, but that day the vision model called it "earbuds case"; the day before it had called the same case "airpods case". search_memory matches names word by word, so a search for "AirPods" only found the record from the previous evening. The agent trusted it, answered "last seen yesterday at 22:36", and pointed the lens at yesterday's spot, three times in a row.

## T2 run 2

This run did not meet its starting condition. The case was placed where the home view could still see it (bottom right corner), so the agent pointed at it without scanning. The photo was fine, but the run is counted as a failure.

Per run results, photos and logs are in eval/results.csv and eval/failure_notes.md. A first run with keys, before I switched to the AirPods, is not counted.

## Still unsolved

The same object gets a different name from the vision model on different days; an object at the edge of the allowed range ends up at the side of the photo; the 5 second sampling can miss the hand; BLE control does not work on this camera; 4K reaches only about 11 to 13 fps on the host; and the vision labels occasionally come back as broken JSON.
