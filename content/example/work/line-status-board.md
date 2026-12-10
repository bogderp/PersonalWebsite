---
title: Line status board
summary: A shop-floor display that shows each machine's state at a glance and keeps a running history of the shift.
order: 4
featured: false
stack: [TypeScript, Node.js, SQLite, WebSockets]
visual: machine-state
visual_alt: A machine with a status lamp that turns from amber to green, above a strip of state segments on a time axis.
---

## Problem

Supervisors walked the line every hour to learn which machines were running, waiting or stopped. By the time a stop reached someone who could act, it had often lasted twenty minutes. Reports at the end of the shift told the story afterwards, but nobody could use them while it mattered.

The plant already had the data. Each machine reported a state every few seconds, and it sat in a database that few people looked at. What was missing was a view simple enough to read from across the room.

## What I built

A status board for a wall display. Every machine gets one row with its name, a lamp showing the current state, and a strip of the last eight hours. Stops stand out by shape as well as colour, so the board stays readable for people who cannot tell the colours apart.

Tapping a machine opens its history for the shift, with each stop, its length and the reason an operator gave. Supervisors use that view at the start of each shift to see where the last one lost time.

## How

The board is a small Node service that reads machine states, keeps a rolling window in SQLite and pushes changes to every open display over a WebSocket. A display that loses its connection says so on screen and reconnects by itself, so a stale board never looks like a calm one.

States are collapsed into segments on the server, so a machine that flickers between two states for a few seconds does not fill the strip with noise. The rule is a short hold time before a change is shown, tuned with the supervisors on two lines before it went wider.

The front end is plain TypeScript and SVG. Each strip is drawn from the same segment list the history view uses, which keeps the two views from ever disagreeing.

## Stack

TypeScript for the display, Node.js for the service, SQLite for the rolling window, and WebSockets for live updates.

Supervisors now spot a stopped machine within a minute, and the shift history replaced the end of shift report on both pilot lines.
