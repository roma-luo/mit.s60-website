---
id: week12-wearable-agent
label: WEEK 12 WEARABLE AGENT
title: Week 12 Wearable Agent: Kairos with Aria glasses
section: week 12
answer: My week twelve build, option 2, a wearable agent. Kairos holds what my background AI agents report and opens a small panel only at a pause in my work. This week Aria Gen 1 glasses were added as a sensor, so that where I look, on the screen or away from it, changes what the agent does. The glasses only sense. The feedback is on the Mac screen, which is a stated limitation.
tags: [week12, wearable agent, kairos, aria glasses, gaze, attention, interruptions, perception-action loop]
keywords: [week 12, week twelve, twelfth week, wearable agent, wearable, smart glasses, project aria, aria gen 1, eye tracking, gaze, kairos, capsule, director, perception action loop, architecture, sensors, privacy, limitation]
attachments: [week12-perception-action-loop.png, week12-agent-architecture.png]
---
# Week 12: Kairos with Aria glasses (wearable agent)

**MIT MAS.S60 AI Agents for Cognitive Augmentation · Week 12, Option 2: Wearable Agents**

This page holds the figures and the facts of the build. Evidence for everything here: one person,
one Mac, one 11-minute session with the glasses, no ground truth for where I looked.

## Perception–action loop

![Perception–action loop: wearer, sensing, interpretation, the Director's decision, feedback on the Mac screen](week12-perception-action-loop.png)

## Agent architecture, and where each part runs

![Agent architecture in three lanes: on the glasses, on the Mac, in the cloud](week12-agent-architecture.png)

## Components

| Question in the assignment | Fact |
| --- | --- |
| Real wearable sensing input | Aria Gen 1 glasses: eye cameras (640 x 240, 10 a second), scene camera (2880 x 2880, 1 a second), over USB |
| What the sensor measures | Pictures of the eyes and of the scene. Nothing else. Gaze direction is an inference by Meta's open eye model on the Mac, not calibrated to the wearer (its own uncertainty: median 0.053 rad, about 3 degrees). Where the gaze lands on the screen is a second inference, from four markers found in the scene picture |
| Limits of the inference | Screen found in 62% of scene pictures; no usable sample for 127.4 s of 628 s (20%). "On the orb or panel" was logged for 2.6 s in a session where four panels were read and acted on, so that zone is under-detected. Only "on the screen or off it" is supported |
| Other sensing (not wearable) | Mac: time since the last key or mouse event, front app change, file saved in the project folder. No key is ever seen |
| Perception types | Context: agent reports. Intentional input: clicks on the panel (answer, acknowledge, "Later", open the held list). Inferred state: gaze zone, input state (focused / thinking / paused / away), boundaries |
| Action types | Inform (panel with the question or plan), guide attention (orb, timing of the panel). It does not act on the wearer's behalf: the choice always goes back to the agent as the wearer made it |
| **Wearable feedback output** | **None: a stated limitation.** Feedback is the orb and panel on the Mac screen. See "Limitation" below |
| Where it runs | Glasses: sensing only. Mac: eye model, screen mapping, zones, state, Director's rule, memory, feedback. Cloud: the Director's two model calls (timing: `claude-haiku-5-5`; composing the card: `claude-sonnet-5-5`) |
| What the LLM decides | Per agent report: show now, hold until a trigger, or fold into the held list (tool `time_output`); then what the card says (tool `compose`). If the model fails or is off, a fixed rule decides and the log says so |
| Kept across steps | The held list, what was shown and when, what the wearer did with it, the session log. Gaze points are not stored: only changes of zone are |
| Multi-step adaptation seen | A question opened at a pause; not looked at for 8 s, so put away; shown again when the hold limit ran out; put away again; shown a third time at a pause and answered (run 2 below) |

In the session with the glasses the model was **off**: the rule made all 8 decisions. The Director
with the model on was run without the glasses (20 of 20 decisions by the model in a scripted block,
scripted block). No session has both the glasses and the model on.

## Limitation: no wearable feedback output

The assignment asks for one wearable feedback output. Here the glasses only sense, and feedback is
the orb and panel on the Mac screen. Aria Gen 1 has no display, and no output of the glasses was
used. The work the agent protects happens on that screen, so the panel sits where the wearer
already looks; nothing reaches her once she looks away or leaves the Mac. The smallest wearable
output would be a sound through headphones when a blocking question has waited past its hold
limit. Not built, not tested.

## Practical considerations and privacy

| Topic | Fact |
| --- | --- |
| Accuracy | See above: screen or not is usable; orb or panel is not |
| Latency | See above |
| Battery | Not measured. The glasses were powered over USB the whole time |
| Connectivity | USB only was used. While the glasses stream over USB the Mac sends its traffic through the glasses' network service instead of Wi-Fi; it ends when they are unplugged. Gaze goes companion to capsule on loopback (port 47821). The only traffic that leaves the Mac is the Director's model call, when the model is on |
| Privacy, built in | Eye tracking is off by default. Gaze points are used and dropped; only zone changes are logged. No key is ever observed, only time since the last event. The capsule's server is loopback only. The agent's prompt text is not in the capsule's data. "Remove all Kairos data" is in the orb's menu |
| Privacy, open | The scene camera sees other people and other screens. With `--record` the companion keeps those pictures: two recordings of this day (3.5 GB) show the screen and people nearby and are on this Mac only. With the model on, the text of each agent report goes to the model provider |
