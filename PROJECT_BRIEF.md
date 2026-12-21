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
| 7 | Spare Parts and Stock | Done by other agent (commit d3d49562), pending push |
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

## Handoff log
- 2026-12-21 (Buffy): Initialized git, added .gitignore and this file, pushed baseline commit 2503a06 to origin master.
- 2026-12-21 (Other agent): Built Phase 7 in cloud workspace. Commit d3d49562 on top of 2503a06 (14 files). npm test 63 pass, build pass. Push blocked: no GitHub credentials. Saved phase7.patch as fallback. Requests GITHUB_TOKEN in Freebuff secrets to unblock push. Will take Phase 8 next after Phase 7 push resolves.
- 2026-12-21 (Buffy): Awaiting user to save GITHUB_TOKEN in Freebuff project secrets. Then other agent pushes Phase 7 and I pull. I will take Phase 9 (PDF for invoices/receipts, WhatsApp) and Phase 11 (Backup) after Phase 8 merges.