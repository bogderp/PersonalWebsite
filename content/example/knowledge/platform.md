---
id: platform
title: The logistics platform
---
Sample Logistics runs a platform that routes parcels between depots. Sam's team maintained the routing service, a queue-based system written in Python with a PostgreSQL store.

The team moved the nightly batch job to an event-driven design, which cut the end-of-day backlog from hours to minutes. Sam wrote the migration plan and ran the cut-over over a weekend with a rollback ready.

Tools the team used: Python, PostgreSQL, Docker and a hosted metrics dashboard. The team did not use Kubernetes.
