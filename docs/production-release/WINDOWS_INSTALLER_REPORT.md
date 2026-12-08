# Windows installer report

**Date:** 2026-12-08  
**Status:** INTERNAL BUILD AVAILABLE — not production or school ready.

## Evidence

- A local NSIS installer was built for `https://wavesedu.vercel.app`: `apps/desktop-win/src-tauri/target/release/bundle/nsis/SchoolSaaS_1.0.0_x64-setup.exe` (2,943,388 bytes). It is unsigned and for internal testing only.
- SHA-256: `127DA51027DA9ACC3471F341A7B75DDCB7C4A6C6E8EB55489D175F26F3213291`.
- Authenticode verification reports `NotSigned`.
- The full local verification built the desktop frontend and passed secure-storage tests. The installer has not been installed or launched yet.
- GitHub Windows package builds passed in runs `48083836329` and `48088875790`; the latest build tested commit `098b32e`.
- Login, school selection, online/offline behavior, update, uninstall, and reinstall remain unverified. The hosted website is not confirmed healthy, so production authentication cannot be verified.
- No Authenticode signing certificate is available or purchased. No unsigned public installer was published.

## Required

Calculate its SHA-256 checksum, install and exercise it against an isolated test environment, and keep the unsigned build internal. Do not distribute it to schools.
