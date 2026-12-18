---
id: final-presentation-slides-1
label: PRESENTATION SLIDES (1-9)
title: Final Presentation Slides (Part 1: Problem, Related Work & How Kairos Works)
section: final presentation
answer: Slides 1 through 9 of my MAS.S60 final presentation on Kairos: cover, the shift to running parallel AI agents, interruption cost, related work positioning, the read-only capsule solution, how the Director decides, and the E1 evaluation setup and timeline.
tags: [final presentation, slides, deck, kairos, problem, related work, system]
keywords: [presentation, slides, deck, kairos, attention agent, problem, related work, how it works, evaluation]
attachments: [slide-01.jpg, slide-02.jpg, slide-03.jpg, slide-04.jpg, slide-05.jpg, slide-06.jpg, slide-07.jpg, slide-08.jpg, slide-09.jpg]
---
# Final Presentation Slides — Part 1 (Slides 1–9)

Click any slide node on the right (`slide-01` through `slide-09`) to open it full-size on the board:

1. **Cover:** Kairos — Attention Agent
2. **The Shift:** One person running parallel AI agents
3. **The Problem:** Every agent reports the moment it finishes
4. **Why the Moment Matters:** 25 min 26 s resumption lag (Mark et al. 2005), 88.6 s deferral (Iqbal & Bailey 2008), 12.1% disruption (Pu et al. 2025)
5. **Related Work:** Timing or content—no prior system combines both
6. **The Solution:** Kairos lets agents queue and lets them in at a pause
7. **How It Decides:** Read-only observer → Director LLM → Hold / Pause rule → Card (median wait 44 s)
8. **The Test:** E1 comparison (Notify at once vs. Rule only vs. Director)
9. **Cards During Work:** 27 → 1 → 0 across the 30 identical turns (seed set 1)
