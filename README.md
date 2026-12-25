<img src="assets/banner.png" alt="Oriel" style="width:100%; height:auto; display:block;">

<div>
  <a href="https://github.com/orielwork/oriel/actions/workflows/check.yml?query=branch%3Amain"><img src="https://img.shields.io/github/actions/workflow/status/orielwork/oriel/check.yml?branch=main&style=for-the-badge" alt="CI status"></a>
  <a href="https://github.com/orielwork/oriel/releases"><img src="https://img.shields.io/github/v/release/orielwork/oriel?include_prereleases&style=for-the-badge" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-blue.svg?style=for-the-badge" alt="AGPL-3.0 license"></a>
</div>

<br/>

Turn intentions into action.

Oriel is an open-source, self-hostable system designed to help you turn
intentions into action. Capture without interruption, process when you're
ready, plan one day at a time, and work in focused sessions.

[Quick start](#quick-start) · [Docs](docs/README.md) · [FAQ](docs/faq.md)


> **Early development.** Oriel is still taking shape. The API and initial client are under development, and the core workflow is being brought in line with the evolving specification. There is no release to run yet.
> **Early.** The API serves the whole v0.1 contract, and the web client's shell and
> inbox work. The capture-to-done flow has since been rebuilt in the spec, so the code
> is being brought back in line with it. There is no release to run yet.

## Quick start

Needs [Bun](https://bun.sh), Node 24 and pnpm. With Nix, `direnv allow` gets you
all three.

```sh
git clone https://github.com/orielwork/oriel.git
cd oriel
pnpm install
cp .env.example .env    # set ORIEL_TOKEN to a random secret
pnpm dev
```

The API is then on `http://127.0.0.1:8787`, with `/v1/openapi.json` describing
it. The web client is part of v0.1, and mobile and shell clients follow. A
container image and a hosted docs site also come
[later](https://github.com/orgs/orielwork/projects/1).

## Contributing

Issues and pull requests are welcome:

- Read [CONTRIBUTING.md](./CONTRIBUTING.md) for guidelines on issues, pull
  requests, and what to do before you open a PR.
- Read [DEVELOPERS.md](./DEVELOPERS.md) to get your local environment set up and
  to understand how each workspace fits together.
- Browse issues tagged [`good first issue`](https://github.com/orielwork/oriel/labels/good%20first%20issue)
  if you're looking for a place to start.

Thank you to everyone who has contributed to Oriel. Every contribution moves
the project forward and is genuinely appreciated.

<a href="https://github.com/orielwork/oriel/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=orielwork/oriel" alt="Oriel contributors" />
</a>
