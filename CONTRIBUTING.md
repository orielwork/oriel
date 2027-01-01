# Contributing to Oriel

Thank you for contributing to Oriel! We'd love to have your help making Oriel
better.

- [Getting Started](#getting-started)
- [Issues](#issues)
- [Pull Requests](#pull-requests)
- [Contributors](#contributors)

## Getting Started

To ensure a positive and inclusive environment, please read our
[Code of Conduct](./CODE_OF_CONDUCT.md) before contributing. For help setting
up the repository locally, follow the [DEVELOPERS.md](./DEVELOPERS.md) guide.

## Issues

If you find a bug, please create an issue and we'll triage it.

- Please search [existing issues](https://github.com/orielwork/oriel/issues)
  before creating a new one.
- Please include a clear description of the problem along with steps to
  reproduce it. Exact steps, logs, and API request/response payloads really
  help here.
- For security vulnerabilities, do not open a public issue. Instead follow the
  process in [SECURITY.md](./SECURITY.md).

## Pull Requests

We actively welcome your pull requests! A couple of things to keep in mind
before you submit:

- If you're fixing an issue, make sure someone else hasn't already created a PR
  fixing the same issue. Likewise, make sure to link your PR to the related
  issue(s).
- We will always try to accept the first viable PR that resolves the issue.
- If you're new, we encourage you to take a look at issues tagged with
  [good first issue](https://github.com/orielwork/oriel/labels/good%20first%20issue).
- If you're proposing a new feature or a behavior change, please open an
  [issue](https://github.com/orielwork/oriel/issues/new) first so we can align
  on the design before you put in the work.
- Please use the PR description to provide clear context for review. PRs
  without a clear problem statement may be closed.

Before submitting your PR:

- Base it on `develop`. `main` only receives release pull requests, so CI
  rejects anything else aimed at it.
- Run `pnpm check`, the same lint, typecheck and test gate CI runs. The
  individual commands are in [DEVELOPERS.md](./DEVELOPERS.md).
- Read the [contributor agreement](./CLA.md) and tick its box in the PR. You keep
  your copyright, and you allow your contribution to be used under other
  licences too. In return, everything outside `ee/` stays open source, and
  open-source features are not made proprietary. CI checks the box on pull
  requests from forks.

Running these before you open the PR will reduce back and forth during review.
A pull request into `develop` can merge once CI passes and every CodeRabbit
review finding is fixed or filed as an issue.

## Contributors

Thank you to everyone who has contributed to Oriel!

<a href="https://github.com/orielwork/oriel/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=orielwork/oriel" alt="Oriel contributors" />
</a>
