---
title: Self-serve hardware install
summary: A browser install flow that lets a customer bring a machine online over Web Bluetooth, with no technician on site.
order: 3
featured: true
stack: [React, TypeScript, Web Bluetooth, Django, PostgreSQL, PostHog]
visual: pairing
visual_alt: A gateway and a phone joined by a line that turns from red to green as the checks pass.
---

## Problem

Getting a machine online used to need a technician on site. Customers should be able to do it themselves.

## What I built

An installation flow that runs in the browser:

1. Pair the gateway over Web Bluetooth.
2. Put it on the factory network.
3. Connect it to a machine.
4. Confirm the signal is live.

When a step fails, the flow helps troubleshoot it with wiring diagrams, the IT allowlist the plant needs, and a path to request help. On the backend, I changed the data model so one machine can take several data sources.

## How

Every step is instrumented in PostHog, so we can see where installs stall and how long a machine takes to send live data, and fix the slowest step first instead of guessing.

## Stack

React, TypeScript, Web Bluetooth, Django, PostgreSQL and PostHog.
