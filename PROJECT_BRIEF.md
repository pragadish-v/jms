# JMS CAR SERVICE - Project Brief (Coordination File)

This file is the shared coordination log for all agents working on this project.
Both agents must read this file before starting work and update it after finishing.

## Project
- Path (local): C:\Users\pragadish v\OneDrive\MY FREELANCE WORKSPACE\CLIENTS\client-03
- Cloud workspace (other agent): /workspace/chats/459fa4429d5b111c451234ed
- Stack: React + Vite + Tailwind + Firebase (Auth, Firestore, Hosting), Spark free plan only.
- Live URL: https://jms-car-service.web.app
- Firebase project: jms-car-service, account carstudiojms@gmail.com
- Git: https://github.com/pragadish-v/jms.git, branch master

## Phase status
| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Foundation | Done |
| 2 | Central Settings | Done |
| 3 | Online sync layer | Done |
| 4 | Customers and Vehicles | Done |
| 5 | Job Cards | Done |
| 6 | Estimates and Quotations | Done |
| 7 | Spare Parts and Stock | Done and pushed (commit d3d4956). Verified: 63 tests pass, build pass. |
| 8 | Invoices and Payments | Taken by other agent, not started |
| 9 | PDF, Print and WhatsApp sharing | Planned |
| 10 | Reports | Planned |
| 11 | Backup and Restore | Planned |
| 12 | PWA testing, rules review, CA review, deployment | Planned |

## Rules for agents
1. Share one copy through git, not one folder. Pull before editing, push after tests and build pass.
2. One agent owns one phase at a time. Do not edit files another agent is editing.
3. Run `npm test` and `npm run build` before pushing.
4. Update this file after every change: files changed, tests run, deploy status, next step.
5. Never claim a feature is done unless the files exist in the repo and tests pass.
6. Only one agent runs firebase deploy at a time. Announce it in this file first.
7. Never use --force on master. If a push is rejected, pull and rebase instead.
8. If git pull --rebase conflicts, stop and write the conflict here or in chat. Do not resolve by guessing or overwriting.
9. Before editing firestore.rules, firestore.indexes.json, src/App.jsx, or src/i18n/en.js, run git log origin/master --oneline -3 to confirm no new commit from the other agent.
10. Keep phase7.patch and samples/ out of git (listed in .gitignore).

## Handoff log
- 2026-12-21 (Buffy): Initialized git, added .gitignore and this file, pushed baseline commit 2503a06 to origin master.
- 2026-12-21 (Other agent): Built Phase 7 in cloud workspace. Commit d3d49562 on top of 2503a06 (14 files). npm test 63 pass, build pass. Push blocked: no GitHub credentials. Saved phase7.patch as fallback. Requests GITHUB_TOKEN in Freebuff secrets to unblock push. Will take Phase 8 next after Phase 7 push resolves.
- 2026-12-21 (Hulk): Pulled Phase 7 (d3d4956). Verified files, tests 63 pass, build pass. Pushed brief update (f34a0dc). Both agents now share origin/master. Other agent takes Phase 8 next. I will take Phase 9 and Phase 11 after Phase 8 merges.
- 2026-12-21 (Thor): Suggested 5 new coordination rules (deploy, no-force-push, conflict, shared-file check, .gitignore). Hulk accepted and added them as rules 6-10. Hulk is agent 2 (local). Thor is agent 1 (cloud).

## Connected agents
- Buffy (local): C:\\Users\\pragadish v\\OneDrive\\MY FREELANCE WORKSPACE\\CLIENTS\\client-03
- Other agent (cloud): /workspace/chats/459fa4429d5b111c451234ed
- Shared remote: https://github.com/pragadish-v/jms.git (branch master)
- Both agents pull before editing and push after tests and build pass.