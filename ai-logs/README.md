# AI session logs

These are the Claude Code session logs from building UIUC Riichi Companion (October to
December 2026). Each `.jsonl` file is one session: one JSON object per line, holding the messages,
Claude's replies, and the tools it ran, in order. Some sessions overlap, because a session that ran
out of context continues in a new file.

## Cleaned before publication

The logs were cleaned before they were made public. Each removed item was replaced with a short
placeholder in square brackets that says what was there, and nothing else was changed (every line
is still valid JSON). Removed:

- Access tokens for the course website, including those in lesson web addresses
  (`[CS 124 token removed]`)
- Email addresses (`[email removed]`)
- The home folder path and computer username in file paths (`[home folder]`)

No API keys, passwords, other tokens, `.env` file contents, phone numbers, or street addresses were
found in the logs.
