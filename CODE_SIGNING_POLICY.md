# Code signing policy

Windows installers of Guitar Lab are signed so that Windows SmartScreen and browsers do not warn about an unknown publisher.

Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org).

## What is signed

Only the Windows installer (`Guitar Lab_<version>_x64-setup.exe`) built from this repository by the GitHub Actions workflow [`release.yml`](.github/workflows/release.yml). Nothing built on a personal computer is signed with this certificate. Third-party components bundled in the installer keep their own licence and are not signed as Guitar Lab code.

## Roles

| Role | Person |
| --- | --- |
| Author, reviewer and approver of every signing request | Simon Rosa ([@simon-rosa](https://github.com/simon-rosa)) |

Every signing request must be approved manually by the approver. Maintainer accounts use multi-factor authentication on GitHub and SignPath.

## Privacy

Guitar Lab works locally and does not send any data. Songs, versions, comments and settings stay on the user's device (see the README).

## Setup (maintainer notes)

1. Make the repository public and apply at <https://signpath.org/> (OSI-approved licence: AGPL-3.0-or-later).
2. In SignPath: create the project, the artifact configuration `installer` (content of `.signpath/artifact-configuration.xml`) and the signing policy `release-signing` (manual approval, GitHub-hosted runners only).
3. In GitHub → Settings → Secrets and variables → Actions: secret `SIGNPATH_API_TOKEN`; variables `SIGNPATH_ORGANIZATION_ID` and `SIGNPATH_PROJECT_SLUG`.
4. Push a tag `vX.Y.Z`: the workflow builds, signs and attaches the installer to a draft release.

Until the variables are set, the workflow still builds the installer but attaches it unsigned.
