---
title: Platform upgrades
summary: A staged upgrade path that moved a dozen services onto a shared runtime and deploy pipeline with no planned downtime.
order: 3
featured: false
stack: [Docker, Terraform, GitHub Actions, Python, Postgres]
visual: pipeline
visual_alt: A row of service boxes passing through one shared deploy pipeline, one box at a time.
---

## Problem

Northwind Tooling had grown a dozen services over six years, each with its own base image, deploy script and idea of how to read configuration. Security patches meant a dozen separate efforts, and two services were pinned to a runtime version that had reached end of life.

Teams were afraid to touch the old services, so features slowed down near them. The risk was real: nobody could say with confidence how long a patch would take.

## What I built

A shared service template and a staged upgrade path. The template provides a base image, a standard health check, structured logging and a single deploy pipeline. Each service moved onto it one at a time, with a checklist and a rollback plan written up front.

I also built a small dashboard that shows which services are on the current template, which runtime versions are in use, and which dependencies have known issues.

## How

I picked the least critical service first and used it to find the rough edges. The second migration took half as long as the first, and by the fifth the owning team ran it themselves from the checklist.

Database changes used the expand and contract pattern. A release first adds the new column or table while old code keeps working, then code switches over, and only a later release removes the old structure. That made every step reversible, so no migration needed a maintenance window.

The deploy pipeline runs in GitHub Actions and builds one image per commit. Promotion between environments reuses the same image, so what passed in staging is exactly what ships. Infrastructure lives in Terraform modules that every service uses, which ended the drift between environments.

I kept the scope narrow on purpose. We did not rewrite services or change their interfaces. The goal was to make them uniform and patchable, and to leave behavior alone.

## Stack

Docker for the shared base image, Terraform for infrastructure modules, GitHub Actions for build and promotion, Python and Postgres in most of the services.

A security patch that once took weeks of coordination now takes an afternoon, and the end of life runtime is gone from production.
