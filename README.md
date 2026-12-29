# distill

A daily Claude Code routine collects articles on work-related themes and delivers them as GitHub Issues. See [docs/distill-concept.md](docs/distill-concept.md) and [docs/routine-design.md](docs/routine-design.md). Collecting posts from X is designed in [docs/x-design.md](docs/x-design.md). Articles marked to read get a longer summary from a second routine within minutes, designed in [docs/deep-dive-design.md](docs/deep-dive-design.md). Asking Claude about an article from the reader, answered in the issue's comments, is designed in [docs/chat-design.md](docs/chat-design.md).

## Reader

**https://distill-reader.distill-reader.workers.dev**

Read and mark the articles here: a heart for the ones to read, a thumbs down for the ones I am not interested in, a check once read. Sign-in is with GitHub and limited to my account. The code is in [app/](app/README.md), and the design in [docs/reader-design.md](docs/reader-design.md).
