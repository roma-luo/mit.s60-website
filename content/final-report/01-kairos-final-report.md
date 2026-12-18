---
id: final-report-main
label: FINAL REPORT (PP. 1-8)
title: Final Report: Kairos — Content-Aware Delivery of Background Agent Outputs (Pages 1–8)
section: final report
answer: My MAS.S60 final report on Kairos, a read-only floating macOS capsule that places an LLM agent, the Director, between parallel coding agents and the person. In E1, reading content removed all routine cards with zero cards during work at the cost of longer waits; in E2, adding a 30-minute attention record produced zero interruptions across 124 second looks.
tags: [final report, kairos, attention, interruptions, director, e1, e2, neurips, capsule]
keywords: [final report, final project, kairos, director, capsule, attention record, e1, e2, usage log, evaluation, paper, pdf, neurips, slides, trailer]
attachments: [page-01.png, page-02.png, page-03.png, page-04.png, page-05.png, page-06.png, page-07.png, page-08.png]
---
# Kairos: Content-Aware Delivery of Background Agent Outputs to Protect Human Attention

**MIT MAS.S60: AI Agents for Cognitive Augmentation · Final Report (Fall 2026) · Roma Luo**

Click any page window on the right (`page-01` through `page-08`) to enlarge and read the full 8-page NeurIPS paper page by page. References and Appendices A–D (`page-09` through `page-15`) appear in the row below.

## Deliverables & Links

- **Full PDF (15 pages):** `content/final-report/kairos-final-report.pdf` (also in `final_project/Kairos_Final_Report.pdf`)
- **Source Code & Evaluation Repository:** https://github.com/mitmedialab/agents2026-roma/tree/main/final_project/kairos
- **Final Presentation (Slides & Playable Video):** Open **`final presentation`** in the memory bar, or view on [Figma Slides](https://www.figma.com/slides/e88qK9bPGpsP6DiiyIFcoE)
- **30-Second Video Trailer:** Playable directly in the row below (`kairos-trailer`) or in `website/content/final-presentation/kairos-trailer.mp4`

## Abstract

People who run several AI agents alongside their own work are repeatedly called away by unscheduled pop-ups when agents finish. I present Kairos, a read-only floating macOS capsule that stands between Claude Code sessions and the person without installing hooks or modifying other tools. For each finished agent turn, an LLM agent—the Director—reads the last reply and decides whether to show a card now, hold it until a rule detects a 3 s pause without input, or file it in a list without a card.

I evaluate Kairos on made-up agent turns with a simulated person across two evaluations and summarize 300 min of my own recorded use:

- **E1 (30 turns, 3 seed sets):** A timing rule alone reduced cards shown during work from 27.3 to 0.3 per run, and adding the Director removed all routine cards (11.7 to 0 of 12) with 0 cards during work; the cost was a doubled median wait for needed turns (21.9 s to 43.7 s) and 1.3 of 18 never seen, largely from filing a failed task without a question as routine.
- **E2 (30 min attention record + 75 s second look; 3,780 decision calls, 12 real-time runs):** Neither preregistered prediction was supported; across 124 second looks in the capsule, the Director never chose to interrupt.
- **Usage log (300 min recorded work, 811 stretches):** Stretches between pauses were brief (median 13.0 s), yet I tucked 92 outputs away by hand—showing that protecting attention requires more than waiting for hands to stop.
