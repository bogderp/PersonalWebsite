---
title: Machine monitoring inside an ERP
summary: Bringing a machine-monitoring product into ECI's next-generation ERP, from the Bluetooth gateway setup to live shop-floor dashboards.
order: 2
featured: true
stack: [Angular, TypeScript, FastAPI, Python, AWS IoT, OpenAPI]
visual: machine-state
visual_alt: A machine with a status lamp that turns from amber to green, above a strip of state segments on a time axis.
---

## Problem

After Amper joined ECI Solutions, its machine-monitoring product (XTO) needed to live inside ECI's next-generation ERP: a different codebase, on a different framework, used by people who had never seen Amper.

## What I built

I led the machine data area of the new ERP:

- machine records and a machine catalog
- Bluetooth gateway setup, plus machine connection and utilization setup wizards
- live machine state
- the shop-floor dashboards: shop floor overview, job board, hour by hour and timeline

I also worked on the operator kiosk used on the shop floor: badge and PIN sign-in, start of day, and device activation.

## How

The front end is Angular 21 with signals, on a server-driven form system. A FastAPI service on AWS IoT serves the machine data, published as an OpenAPI 3.1 contract and consumed through a generated, typed client, so the two sides can't drift apart silently.

I added reusable pieces to the company design system along the way: a recipes library for multi-step wizards, a stat tile and a state timeline.

## Stack

Angular, TypeScript, FastAPI, Python, AWS IoT and OpenAPI, on a .NET/OData backend in an Nx monorepo.
