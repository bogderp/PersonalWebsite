---
title: Factory briefing agent
summary: An agent that writes the start of shift briefing for plant supervisors from live machine, quality and schedule data.
order: 1
featured: true
stack: [Python, TypeScript, Postgres, FastAPI, React]
visual: briefing
visual_alt: A page of short briefing lines, each linked by a thin line to its source record.
---

## Problem

Every shift at Northwind Tooling began with a supervisor assembling a briefing by hand. They opened four systems, copied downtime numbers into a spreadsheet, scanned quality holds, and checked the schedule for changes. It took about forty minutes, and the result was stale by the time the shift started.

The data was all there. The work was reading it, deciding what mattered, and writing it down in a form the crew could use in a five minute huddle.

## What I built

A briefing agent that produces a one page summary before each shift: what ran badly last shift, what is on hold, what is scheduled, and what needs a decision. Every claim links to the underlying record, so a supervisor can check any line in a click.

Supervisors can also ask follow up questions in plain language, such as which machine caused the most unplanned stops this week.

## How

The agent uses a small set of typed tools rather than free form database access. Each tool returns rows with record ids, and the model must cite those ids in its output. A post check rejects any sentence that cites an id the tools never returned.

I built an evaluation set from two months of real briefings that supervisors had corrected by hand. Each change to a prompt or tool ran against that set, scored on whether the facts matched and whether the right items were flagged. That caught regressions that spot checking missed, including one where a tool change quietly hid scrap numbers.

Rollout went one line at a time. I sat with supervisors in the first week and cut anything they skipped. The first version had nine sections, and the current one has four.

The web app is a thin FastAPI service and a React page. Briefings are generated ahead of time and cached, so the page loads instantly even when the model is slow.

## Stack

Python and FastAPI for the agent service, Postgres for briefing history and evaluation results, TypeScript and React for the supervisor view. Model calls go through a thin wrapper that logs every tool call for later review.

The result was a briefing that takes about two minutes to read instead of forty to build, and supervisors now correct the agent instead of starting from a blank sheet.
