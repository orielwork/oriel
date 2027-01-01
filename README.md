<h1><img src="assets/banner.png" alt="Oriel" style="width:100%; height:auto; display:block;"></h1>

<div>
  <a href="https://github.com/orielwork/oriel/actions/workflows/check.yml?query=branch%3Amain"><img src="https://img.shields.io/github/actions/workflow/status/orielwork/oriel/check.yml?branch=main&style=for-the-badge" alt="CI status"></a>
  <a href="https://github.com/orielwork/oriel/releases"><img src="https://img.shields.io/github/v/release/orielwork/oriel?include_prereleases&style=for-the-badge" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-blue.svg?style=for-the-badge" alt="AGPL-3.0 license"></a>
</div>

<br/>

**Turn intentions into action.**

Oriel is an open-source, self-hostable productivity system. Capture without
interruption, process when you're ready, plan one day at a time, and work in
focused sessions.

[Quick start](https://orielwork.mintlify.site/#get-started) · [Docs](https://orielwork.mintlify.site) · [FAQ](https://orielwork.mintlify.site/faq)

> **Early development**. The first version is built, and its release is being
> prepared. Until then, expect changes.

## Getting started

### Use Oriel

Oriel serves one person, and you host it yourself:

- **[On your own machine or server](https://orielwork.mintlify.site/guides/self-hosting)**, as
  one container with Docker.
- **[On Cloudflare](https://orielwork.mintlify.site/guides/cloudflare)**, in your own account.

Set up [backups](https://orielwork.mintlify.site/guides/backups) once it holds anything you
care about.

### Develop Oriel

With [Bun](https://bun.sh), [Node.js](https://nodejs.org/) 24 or newer and
[pnpm](https://pnpm.io/installation):

```sh
git clone https://github.com/orielwork/oriel.git
cd oriel
pnpm install
cp .env.example .env    # set ORIEL_TOKEN to a random secret
pnpm dev
```

[DEVELOPERS.md](DEVELOPERS.md) has the rest: the Nix shell, the project layout,
testing and pull requests.

## Usage

New to Oriel? [The daily loop](https://orielwork.mintlify.site/daily-loop) shows you how to use
it, from capturing a thought to closing the day.

## Learn more

The [docs site](https://orielwork.mintlify.site) explains the daily loop, running Oriel and using
its API. The [docs folder](docs/README.md) has the specs, decisions and research.
The [FAQ](https://orielwork.mintlify.site/faq) covers a few common questions.

## Contributing

Issues and pull requests are welcome:

- Read [CONTRIBUTING.md](./CONTRIBUTING.md) for guidelines on issues, pull
  requests, and what to do before you open a PR.
- Read [DEVELOPERS.md](./DEVELOPERS.md) to get your local environment set up and
  to understand how each workspace fits together.
- Browse issues tagged [`good first issue`](https://github.com/orielwork/oriel/labels/good%20first%20issue)
  if you're looking for a place to start.

## License

Oriel is open source under the [AGPL-3.0](LICENSE). Closed-source additions may
come later, in an `ee/` folder or a separate repository, under their own licence.
There are none today. Two things will not change:

- Everything outside those additions stays open source.
- A feature that is open source is not made proprietary later.

## Contributors

Thank you to everyone who has contributed to oriel. Every contribution moves
the project forward and is genuinely appreciated.

<a href="https://github.com/orielwork/oriel/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=orielwork/oriel" alt="Oriel contributors" />
</a>
