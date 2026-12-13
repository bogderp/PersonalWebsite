---
title: Platform upgrades
summary: Database and framework major upgrades, a clean security report, and faster first loads, without stopping product work.
order: 5
featured: false
stack: [PostgreSQL, Django, Python, Node.js, React, Terraform]
visual: pipeline
visual_alt: A row of service boxes passing through one shared deploy pipeline, one box at a time.
---

## What I did

- **PostgreSQL 18.** Staging refresh and replica tooling, CI on both the old and the new version, and the infrastructure as code to match.
- **Django 4.0 to 5.2 LTS** with psycopg3; services moved to Python 3.12 and 3.13 and Node 24, and every CVE finding cleared.
- **Faster first load.** Halved first-load JavaScript with route and vendor code splitting, and migrated to React Router v6 and Storybook 10.
- **Database hot spots.** Targeted indexes and query rewrites, with root-cause write-ups for incidents.
