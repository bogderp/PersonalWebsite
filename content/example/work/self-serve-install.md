---
title: Self-serve install
summary: A guided install flow that let plant teams commission new monitoring hardware without a field engineer on site.
order: 2
featured: true
stack: [TypeScript, React, Go, Postgres, Terraform]
visual: pairing
visual_alt: A gateway and a phone joined by a line that turns from red to green as the checks pass.
result: Plant teams commissioned new gateways on their own, with no field visit.
---

## Problem

Adding a monitoring gateway to a new machine at a Northwind Tooling customer meant scheduling a field engineer. Visits were booked weeks out, and most of the visit was spent on steps that did not need an expert: confirming network access, naming the machine, and checking that data was flowing.

Plant teams wanted to do it themselves, but the old process lived in a long PDF and a set of terminal commands that nobody outside the company wanted to touch.

## What I built

A self-serve install flow in the web app. A technician scans a code on the gateway, follows five screens, and sees live data arrive from the machine. Each screen checks something specific and says what to do when the check fails, in plain words and with a photo where it helps.

When the flow finishes, the machine appears on the plant dashboard with sensible default alerts already set.

## How

I started by shadowing three installs and timing each step. Two steps caused most of the failures: network rules blocking outbound traffic, and misread port labels. The flow tests the network from the gateway itself and reports exactly which address it could not reach, so the plant's IT team gets a precise request instead of a vague complaint.

The gateway agent is a small Go binary that registers itself with a short lived token and reports its checks over a single outbound connection. That removed the need for inbound firewall changes, which was the largest source of delay.

On the backend, each install is a state machine stored in Postgres, so a technician can leave halfway and resume on another device. Infrastructure for registration and token issuing is defined in Terraform, with the same modules in every environment.

I added a support view that shows where each install is stuck, which turned out to be as valuable as the flow itself. Support could see a failed network check and call the right person the same hour.

## Stack

TypeScript and React for the flow, Go for the gateway agent, Postgres for install state, Terraform for the registration services.

Most installs now finish in under an hour without a visit, and field engineers spend their time on the harder sites.
