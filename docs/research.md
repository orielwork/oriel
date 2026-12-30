# Research behind Oriel's design

A short summary of the evidence that shaped Oriel, gathered 2026-12-18. It explains *why* the product behaves as it does. Check here before changing defaults or user-facing behaviour.

## The core idea

ADHD is better understood as a problem of acting on what you know, at the right moment, than as a problem of knowing what to do. Barkley's model frames it as a deficit in self-regulation across time ("time blindness"). The practical consequence is that help has to arrive **at the point of performance**, as external cues, rather than as information stored somewhere. The same mechanisms help neurotypical people too; they just matter more when self-regulation is weaker.

## What the evidence supports, and how Oriel uses it

| Finding | Strength | How Oriel applies it |
| --- | --- | --- |
| **If-then plans** ("when X, I'll do Y") roughly double follow-through. One meta-analysis in clinical and analogue samples found a large effect (d ≈ 0.99). Another, in children, found stronger effects where self-regulation is weaker, including ADHD. | Strong | A task's **next action** is the first incomplete of its ordered steps, and planning writes an optional **if-then cue** (D29, D91, D102). |
| **Monitoring progress** improves goal attainment across 138 studies. *How often* people monitor is what drives the effect, and the effect is larger when progress is recorded. | Strong | Session event logs, the daily close, the activity log, and a quiet day-progress readout in the shell rather than a screen you must visit (D34, D41, D62, F14). |
| **Making a plan for an unfinished task** stops it intruding on your thoughts (the Zeigarnik effect). Writing it down alone isn't enough; the plan is what brings the relief. | Strong | Processing turns captures into next actions; the daily close re-plans unfinished work. |
| **CBT skills for adult ADHD**, now delivered by apps, reduce symptoms in randomized trials. Results scale with how much people practise. Effects on day-to-day functioning are weaker. | Strong / moderate | The loop itself is the practice: capture, plan, do, review. |
| **Delay aversion:** people with ADHD discount delayed rewards heavily. | Moderate | Sessions give feedback *during* work, not only at completion. |
| **The smallest first step** gets avoided tasks started, as does a short time-box ("just 10 minutes"). | Moderate (clinical consensus) | A session opens on the task's next action. |
| **Habits take longer than 21 days.** In Lally's study the median was 66 days, with a range of 18–254, and missing a single day didn't derail formation. | Moderate | No streaks that reset to zero. |
| **Broken streaks demotivate**; giving people a way to repair a streak reduces the damage. | Moderate | Nothing is ever "overdue"; unfinished tasks quietly return to the backlog (D31). |
| **Body doubling** (working alongside someone) is popular, but no controlled trials exist and one study found no effect. | Weak | Not in v0.1. Possibly an optional feature later. |
| **Gamification** helps engagement early, but novelty fades and the strongest results come from studies at high risk of bias. | Weak | Not in v0.1. Any game elements later should be optional. |
| **No break technique wins.** Preset breaks (24/6 or 12/3) left 87 students in a better mood and finishing about as much work in less time than self-chosen breaks. In a 2025 trial of 94 students, fatigue rose more slowly under Flowtime, where you stop when you like and longer work earns a longer break, than under either Pomodoro's 25/5 or self-chosen breaks; task completion, motivation, productivity and flow came out level across all three. | Moderate / mixed | The focus ring **suggests** a break and never takes one: it drains over the session's own length, then chimes, changes colour and counts up (F53). The break it offers afterwards follows Flowtime's rule, growing with the focus actually worked, overtime included. |

## Design rules that follow

1. Capture must take seconds and involve no decisions.
2. Processing produces a concrete next action, not just a task title.
3. Planning is a separate, deliberate step, and the deadline is never the same thing as the planned day.
4. Feedback is immediate and visible.
5. Never punish a missed day: no overdue counts, no streak resets.
6. Re-entry after a gap must feel easy, which is why old captures age out of the inbox into Older, where they keep every action but stop being counted.
7. Anything with weak evidence is optional, never structural.
8. Where the evidence does not pick a winner, offer the structure and let the person override it. A
   timer that ends the work would be a claim the evidence does not support.

## Sources

- Toli, Webb & Hardy, implementation intentions in mental health problems (meta-analysis): https://eprints.whiterose.ac.uk/id/eprint/94825/3/WRRO_94825.pdf
- Implementation intentions in children (meta-analysis): https://ifp.nyu.edu/2026/meta-analyses-systematic-reviews/bjop-70065-2/
- Wang et al., mental contrasting with implementation intentions (meta-analysis): https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8149892/
- Harkin et al. (2016), monitoring goal progress (meta-analysis): https://eprints.whiterose.ac.uk/91437/
- Masicampo & Baumeister (2011), plan making and unfulfilled goals: https://pubmed.ncbi.nlm.nih.gov/21688924/
- Knouse & Safren, CBT for adult ADHD: https://pmc.ncbi.nlm.nih.gov/articles/PMC2909688
- CBT-informed app RCT for adults with ADHD (N = 154): https://journals.sagepub.com/doi/pdf/10.1177/10870547251384462
- attexis digital CBT RCT (N = 337): https://www.eurekalert.org/news-releases/1119213
- Barkley (1997), ADHD, self-regulation and time: https://pubmed.ncbi.nlm.nih.gov/9276836/
- Delay aversion in ADHD: https://pubmed.ncbi.nlm.nih.gov/17076754/
- Ramsay, the smallest first step: https://psychologytoday.com/us/blog/rethinking-adult-adhd/202007/procrastivity-or-sneaky-avoidance-and-adult-adhd-coping
- Lally et al., habit formation: https://www.ucl.ac.uk/news/2009/aug/how-long-does-it-take-form-habit
- Silverman & Barasch, broken streaks: https://knowledge.insead.edu/marketing/consumer-streaks-are-motivating-key-keeping-them-alive
- Body doubling evidence gap: https://www.popsci.com/health/body-doubling-focus-benefits/ and https://arxiv.org/html/2509.12153v1
- ADHD game interventions, risk of bias: https://www.frontiersin.org/journals/psychiatry/articles/10.3389/fpsyt.2025.1605744/pdf
- Biwer et al., Pomodoro breaks against self-regulated breaks (N = 87): https://doi.org/10.1111/bjep.12593
- Pomodoro, Flowtime and self-regulated breaks compared (N = 94, 2025): https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12292963/
