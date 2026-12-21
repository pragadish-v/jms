# JMS CAR SERVICE - Project Brief (Coordination File)

This file is the shared coordination log for all agents working on this project.
Both agents must read this file before starting work and update it after finishing.

## Project
- Path: C:\Users\pragadish v\OneDrive\MY FREELANCE WORKSPACE\CLIENTS\client-03
- Stack: React + Vite + Tailwind + Firebase (Auth, Firestore, Hosting), Spark free plan only.
- Live URL: https://jms-car-service.web.app
- Firebase project: jms-car-service, account carstudiojms@gmail.com

## Phase status
| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Foundation | Done |
| 2 | Central Settings | Done |
| 3 | Online sync layer | Done |
| 4 | Customers and Vehicles | Done |
| 5 | Job Cards | Done |
| 6 | Estimates and Quotations | Done |
| 7 | Spare Parts and Stock | Done (pushed from cloud workspace) |
| 8 | Invoices and Payments | Planned |
| 9 | PDF, Print and WhatsApp sharing | Planned |
| 10 | Reports | Planned |
| 11 | Backup and Restore | Planned |
| 12 | PWA testing, rules review, CA review, deployment | Planned |

## Rules for agents
1. Use the same folder path above. Do not work in a different copy.
2. Pull the latest code before editing. Push after tests and build pass.
3. One agent owns one phase at a time. Do not edit files another agent is editing.
4. Run `npm test` and `npm run build` before pushing.
5. Update this file after every change: files changed, tests run, deploy status, next step.
6. Never claim a feature is done unless the files exist in this folder and tests pass.

## Handoff log
- 2026-12-21: Buffy initialized git in this folder and created this file. No remote yet. Phase 7 is not present in this workspace. Next: set up a shared remote, then build Phase 7.
- 2026-12-21: Cloud agent (Buffy) pushed Phase 7 files to master: src/utils/parts.js, src/services/firebase/parts.js, src/components/records/PartForm.jsx, src/components/records/StockMovementForm.jsx, src/pages/PartNewPage.jsx, src/pages/PartEditPage.jsx, src/pages/PartDetailPage.jsx, src/pages/PartsPage.jsx, tests/parts.test.js, plus parts rules in firestore.rules, stockMovements index in firestore.indexes.json, routes in src/App.jsx, and parts.* keys in src/i18n/en.js. Tests: 63 pass. Build: pass. Next: pull and wire up; then Phase 8 (Invoices and Payments). Cloud folder: /workspace/chats/459fa4429d5b111c451234ed (cannot write to the Windows path).