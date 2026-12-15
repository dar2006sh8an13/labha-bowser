# Labha Browser Maintenance & Release Guide

## Versioning Strategy

| Version | Milestone |
| --- | --- |
| `0.1` | Basic browser prototype |
| `0.2` | Tabs and navigation |
| `0.3` | Bookmarks and downloads |
| `0.4` | Privacy and security |
| `0.5` | Settings and customization |
| `0.8` | Performance and testing |
| `1.0` | Production release |

Going forward, follow Semantic Versioning (`MAJOR.MINOR.PATCH`):
- **PATCH (`1.0.x`)**: Security patches, Electron/Chromium runtime updates, bug fixes.
- **MINOR (`1.x.0`)**: Backward-compatible browser features and UI improvements.
- **MAJOR (`x.0.0`)**: Breaking storage or architecture changes.

## Maintenance Cadence

1. **Runtime & Dependency Updates:** Keep Electron updated for Chromium security advisories (`npm outdated`, `npm audit --omit=dev`), and re-run `npm run qa` after each update.
2. **Filter Lists:** Refresh built-in ad/tracker filter list rules when needed and verify `tests/blocking.test.ts`.
3. **Publishing a Release:**
   - Update `version` in `package.json` and `RELEASE_NOTES.md`.
   - Run `npm run qa` and verify all tests and builds pass.
   - Tag and push (`git tag v1.0.0 && git push origin v1.0.0`) to trigger `.github/workflows/release.yml` across Windows, Linux, and macOS.
