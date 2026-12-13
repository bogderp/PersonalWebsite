---
title: AI agents for the factory floor
summary: Two production agents that tell a plant manager how yesterday went, why performance moved, and what to do about it.
order: 1
featured: true
stack: [TypeScript, Mastra, Claude, Langfuse, PostgreSQL, React]
visual: briefing
visual_alt: A page of short briefing lines, each linked by a thin line to its source record.
---

## Problem

Plant managers at Amper's customers had dashboards full of numbers and no time to read them. What they needed was a short answer to one question: how did yesterday go, and what should I do about it?

## What I built

Two production agents, and the chat experience they live in.

- **Daily Briefing** summarizes the previous day's output and OEE for a factory and suggests actions.
- **Trend Analysis** explains how performance moved over a period and attributes the change.

Both stream their answers from Claude, filter by machine group and part, and remember the conversation across sessions. Around them I built persistent chat threads and a resizable sidebar, so a manager can pick up where they left off.

## How

The agents run on Mastra and call the Anthropic API. They reach factory data through structured tool calls, not free-form queries, and keep their memory in Postgres.

Every run is traced in Langfuse with user and session ids, so any answer can be traced back to the tool calls behind it. Evaluation suites score the summaries and recommended actions against curated datasets, so a prompt change is measured before it ships instead of eyeballed after.

## Stack

TypeScript, Mastra, Claude, Langfuse, PostgreSQL and React.
