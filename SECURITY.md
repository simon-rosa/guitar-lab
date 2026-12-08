# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use GitHub's private reporting
("Security" tab → "Report a vulnerability") on this repository. You will get an answer within a few days.

## What is protected

- **Files you open** (`.glab`, Guitar Pro, MusicXML, MIDI, text tabs) are parsed defensively: size is limited
  (64 MB), the structure of a `.glab` song is validated (ranges, sizes, counts) before it is loaded, and corrupted
  MIDI or tab files are rejected with a message instead of freezing the app.
- **Co-editing**: data received from other participants goes through the same validation; an invalid document is
  ignored. The server limits room code format, connections per room, number of rooms, message size and room size.
  Room codes are random and act as the secret: share invitations only with people you trust, and use `wss://` (TLS) on the Internet.
- **Desktop app**: a strict Content-Security-Policy is applied, and file access is limited to the folders you pick in
  the open/save dialogs plus Documents, Downloads and Desktop (no access to the whole home folder).
- **Releases** are built by GitHub Actions from tagged commits and signed through SignPath (see `CODE_SIGNING_POLICY.md`).

## Tests

`npm test` includes validation, fuzzing of the importers (reproducible), co-editing robustness and a real server
process test. `npm run test:rust` covers the native backend.
