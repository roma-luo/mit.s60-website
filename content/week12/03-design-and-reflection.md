---
id: week12-reflection
label: WEEK 12 REFLECTION
title: Week 12 Design and reflection: timing, the wrong camera, and calibration
section: week 12
answer: My design choices and reflection for week twelve. Kairos is for people who multitask across AI agents, and it supports attention. It is mixed-initiative. Timing and intervention matter most. I think the outward-facing camera is the wrong choice, and what I learned is that the glasses cannot tell a look at the panel from a look elsewhere on the screen without a lot of calibration. Next time I would build the wearable myself.
tags: [week12, reflection, design considerations, mixed-initiative, timing, intervention, privacy, calibration]
keywords: [week 12, week twelve, reflection, what i learned, lessons, design considerations, reactive, proactive, mixed initiative, timing, intervention, privacy, camera, inward camera, eye camera, calibration, improve, next step, video]
attachments: []
---
# Week 12: design choices and reflection

## Application

The wearer is someone who multitasks across several AI agents at work. The capability I want to
support is attention. More and more people now work between agents all day, and our role has
changed: we send instructions instead of carrying them out. We keep sending instructions for long
stretches and micromanage every item, so our attention is easily scattered. I expect this to get
worse.

## Why an agent, and why a wearable

The tasks differ too much from one another for a rule engine or ordinary notifications to judge.
The wearable adds eye tracking, which closes the feedback loop.

## Reactive, proactive or mixed-initiative

Mixed-initiative, leaning proactive. Kairos decides by itself when to interrupt; nobody asks it to.
But it never produces content of its own, it only passes on what the agents report, and the choice
always comes back to me (answer, or "Later"). I can also open the held list myself at any time.

## The considerations that matter most

Timing and intervention.

- Timing, as built: a routine result never opens the panel by itself; a question or plan opens only
  at a boundary or a pause; a blocking question is shown after 75 s at the latest.
- Intervention, as built: a small panel beside the orb that never takes the keyboard, and goes away
  if I type on.

## Privacy

I think the outward-facing camera is the wrong choice. When I first sketched Kairos as a wearable
of my own, the idea was a device that looks inward at the eyes, not outward at the screen. I still
think that is the direction to take. The price is that eye cameras alone give the gaze relative to
the head, so where the head is relative to the screen has to be solved in another way.

## Reflection

The most important thing I learned is that the glasses cannot tell a look at the panel from a look
elsewhere on the screen. Getting that right takes a lot of calibration time.

If I did another round, I would build this wearable myself.

## Not done

No video was recorded. There is no wearable feedback output (see the first page).
