---
title: ERP integration and entitlements
summary: Syncing jobs, timecards and production between Amper and ECI's ERPs, plus product-package entitlements designed end to end.
order: 4
featured: false
stack: [Node.js, AWS Lambda, SQS, Prismatic, Django, PostgreSQL]
visual: pipeline
visual_alt: Records passing between two systems through one shared pipeline, one at a time.
---

## Problem

A plant that runs its business on an ERP should not have to type its jobs into a second system, or copy production numbers back by hand.

## What I built

The integration between Amper and ECI's ERPs, Deacom and JobBoss². It syncs jobs into Amper as work orders, imports timecards, and writes production back to the ERP.

I also designed product-package entitlements end to end: the database schema, the admin API, and the gates in the product that decide what each customer can use.

## How

The integration runs on Prismatic with AWS Lambda and SQS, so each sync is queued, retried and observable on its own. Entitlements live in Django and PostgreSQL, with one source of truth that both the admin tools and the product read.

## Stack

Node.js, AWS Lambda and SQS, Prismatic, Django and PostgreSQL.
