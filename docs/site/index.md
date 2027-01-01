---
title: "What Oriel is"
description: "An open-source, self-hosted task manager that helps you turn intentions into action. Capture thoughts, plan one day at a time and work in focused sessions."
"og:title": "Oriel: open-source, self-hosted task manager for ADHD and focus"
keywords: ["self-hosted task manager", "open-source task manager", "ADHD task manager", "ADHD planner", "self-hosted productivity app", "daily planner", "personal task management"]
structuredData:
  "@type": SoftwareApplication
  name: "Oriel"
  description: "An open-source, self-hosted task manager for capturing, planning and doing one day's work at a time."
  applicationCategory: "ProductivityApplication"
  operatingSystem: "Linux, Docker, Cloudflare Workers"
  url: "https://orielwork.mintlify.site"
  sameAs: "https://github.com/orielwork/oriel"
  license: "https://www.gnu.org/licenses/agpl-3.0.html"
  isAccessibleForFree: true
  offers:
    "@type": Offer
    price: "0"
    priceCurrency: "USD"
---

Oriel helps you get from "I should do that" to doing it. You capture thoughts the moment you have them, decide later what they mean, plan one day at a time, and work in focused sessions.

It was built first for its author, who has ADHD, and it is for anyone who loses track between intending and starting. Its behaviour follows [published research](https://github.com/orielwork/oriel/blob/develop/docs/research.md) where there is some.

You run it yourself, for one person. There is no Oriel account, and your data stays where you put it: on your own machine, or in your own Cloudflare account.

## Get started

1. **Run it.** Use the [container](/guides/self-hosting) on your own machine, or [Cloudflare](/guides/cloudflare) in your own account.
2. **Learn the loop.** [The daily loop](/daily-loop) explains the five stages in a few minutes.
3. **Set up backups.** Nothing backs Oriel up for you, so do [this](/guides/backups) once it holds anything you care about.

## What to expect

Oriel is at an early version. It has a web client that works on a phone and a computer, and an [HTTP API](/api) for everything the client does. It does not have native apps, reminders, search, projects, tags or priorities.
