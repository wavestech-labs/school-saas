# Windows installer report

**Date:** 2026-12-08  
**Status:** INTERNAL BUILD AVAILABLE — not production or school ready.

## Evidence

- A local NSIS installer was built for `https://wavesedu.vercel.app`: `apps/desktop-win/src-tauri/target/release/bundle/nsis/SchoolSaaS_1.0.0_x64-setup.exe` (2,943,388 bytes). It is unsigned and for internal testing only.
- SHA-256: `127DA51027DA9ACC3471F341A7B75DDCB7C4A6C6E8EB55489D175F26F3213291`.
- Authenticode verification reports `NotSigned`.
- On 2026-12-08, installed and launched the installer on this Windows PC after user approval. The app opened and displayed the expected “School system is unavailable” screen with a “Try again” button. Clicking “Try again” kept the connection screen visible. No credentials were entered and no school data was accessed.
- This is a UI-only check. The hosted service was unavailable, so sign-in, school workflows, disconnect/reconnect against a healthy service, session termination, update, uninstall, and reinstall were not tested.
- GitHub Windows package builds passed in runs `48083836329` and `48088875790`; the latest build tested commit `098b32e`.
- Login, school selection, online/offline behavior, update, uninstall, and reinstall remain unverified. The hosted website is not confirmed healthy, so production authentication cannot be verified.
- No Authenticode signing certificate is available or purchased. No unsigned public installer was published.

## Remaining checks

Test the app against an isolated healthy service before functional testing. Keep this unsigned build internal; do not distribute it to schools.
