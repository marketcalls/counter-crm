# Counter

A simple CRM for small businesses: a boutique, a clinic, a grocery store or an
interior design studio. It is a single-user desktop app that works offline and
keeps its data in a local SQLite file on your computer.

## Status

Under active development. The MVP is being built by a team of Claude Code
agents working in parallel, and work-in-progress snapshots are committed here
every few minutes so you can follow along. Snapshot commits may not build;
the milestone commits will.

How the build is organised:

1. Foundation: project scaffold, design tokens and the shared interfaces
   (docs/contracts.md) that every other agent builds against.
2. Build: five agents in parallel, each owning separate files: the Rust
   backend, the app shell with Today and Settings, contacts and the timeline,
   follow-ups and search, and an in-browser mock backend with sample data.
3. Integrate: full build, tests and an end-to-end smoke test.
4. Review: requirements, design, correctness and writing-style reviewers,
   with every finding checked by a separate agent before it is fixed.
5. Final check: all builds and tests green.

## Documents

- [docs/prd.md](docs/prd.md): product requirements for the MVP
- [docs/design.md](docs/design.md): the visual design system
- [docs/blueprint.html](docs/blueprint.html): feature catalogue and business case

## Stack

Tauri 2, Rust, SQLite (rusqlite), React 19, TypeScript, Vite, Tailwind 4 and
shadcn/ui.

The visual style is inspired by Twenty CRM. No Twenty code, name or logo is used.

Instructions for running the app will be added when the first build is complete.
