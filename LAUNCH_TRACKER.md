# LAUNCH TRACKER

_Source of truth for launch state. Updated in the same commit as every completed task (reporting rule C). Last updated: 6 Dec 2026._

Status legend: ✅ done · 🟡 rough/partial · 🔴 broken · ⬜ not started · ⛔ blocked

---

## Nathan's tasks (manual — several are blocking)
- [ ] **ROTATE Supabase `service_role` key + reset DB password** in the Supabase dashboard (blocks 0.1 history purge). Keys are leaked in committed scripts; purging history before rotation is pointless.
- [ ] **Change the admin account password** (currently plaintext in `ADMIN_CREDENTIALS.md`).
- [ ] **Authenticate the Supabase connector** for the working session (`/mcp` → claude.ai Supabase) — blocks Session 45 recovery + verification.
- [ ] **Go-ahead for git-history purge** (force-push, destructive) once rotation is done.
- [ ] **Approve the Session 45 student notes send** (~11 enrolled students) once notes are regenerated and verified.
- [ ] **Sign off section taxonomy** for the Unshakeable Foundations journey view (item 4).
- [ ] **Supply "Nathan Recommends" entries** (creator, title, YouTube URL, topic, why) — first shelf: Quran study (item 5).
- [ ] Keep-or-drop decision on the two ~5-month-stale branches (`feat/international-teacher-payouts`, `feat/teacher-onboarding-agreement`).

## Code queue (in order)
1. **Session 45 notes recovery + 3-part done-condition** ⛔ (blocked on Supabase auth)
   - a) Recent-sessions visibility on student/course view (newest-first, "Study notes available" / "Notes coming soon", never blank).
   - b) Idempotent ready-email at publish (one per student per session; no re-send on edits). `notify-course-insights` currently has no guard.
   - c) 6-hour watchdog: recording exists but no published notes → alert to contact@talbiyah.ai.
   - Harden `transcribe-url` long-recording OOM (root cause); review `fix/long-session-transcription` branch.
   - Verify via test-student login + screenshot.
2. **0.1 git-history purge** ⛔ (blocked on Nathan's rotation) — scrub `ADMIN_CREDENTIALS.md` + key-bearing scripts, purge history, force-push.
3. **0.3 fake stats** — replace hardcoded Home/Features/HomeLandingV2 stats + testimonials with real DB values or remove.
4. **0.4 legal pages** — Terms, Privacy, Refund, Cookie pages + routes; fix dangling footer links.
5. Reconcile the 19 uncommitted files on `feat/welcome-intake` (incl. stripe-webhook, email senders) before any merge.
6. **Items 3–5 (scope → build after blockers):** signup class card; Unshakeable Foundations journey view; Nathan Recommends shelf.

## Gated (waiting on something)
- Session 45 recovery → Supabase connector auth.
- 0.1 history purge → Nathan rotates keys first.
- Student notes send → notes regenerated + verified + Nathan approval.
- Journey view build → taxonomy sign-off.
- Nathan Recommends build → Nathan supplies entries.

## Done log
- 12 Nov 2026 — Full platform breakdown produced (read-only) and emailed to contact@talbiyah.ai.
- 12 Nov 2026 — Session 45 notes failure root-caused: `transcribe-url` OOM on long recording → no transcript/insight/email (upstream of the email step). Confirmed via Resend logs (no notes email) + code trace.
- 12 Nov 2026 — **0.1 prevention (1c) — COMMITTED.** Added `scripts/secret-scan.sh` (JWT/live-key scan), `.githooks/pre-commit`, `.gitleaks.toml`, `.github/workflows/secret-scan.yml`, and `package.json` `prepare`/`secret-scan` scripts. Verified: scanner catches the existing committed `service_role` JWTs and passes clean on non-secret staged changes.
- 12 Nov 2026 — **0.3 fake stats — IMPLEMENTED (not yet committed).** Stripped every fabricated number + all testimonials from Home.tsx, HomeLandingV2.tsx, Features.tsx (2,500+/10,000+/4.9/£2,000+/500+ universities/invented teacher carousel + 6+ testimonials). Typecheck green. Held from commit: these files are part of the 19 WIP — fold into the item-6 reconcile.
- 12 Nov 2026 — **0.4 legal pages — IMPLEMENTED (held for atomic commit).** Added /privacy, /terms, /refunds, /safeguarding, /contact (+ LegalLayout) tailored to the real stack, with `[NATHAN: …]` markers for facts to confirm. Routes (App.tsx) + footer links (Home/V2) live in WIP files, so the whole feature is held and commits atomically during the item-6 reconcile. Pages are DRAFTS pending legal review.
- 12 Nov 2026 — **Branches (item 5) — analysed.** `feat/international-teacher-payouts` and `feat/teacher-onboarding-agreement` are both SUPERSEDED (payout fn + agreement data byte-identical on main). Keep-or-drop is Nathan's call; nothing deleted.
- 30 Nov 2026 — **Landing social proof — PR #11.** Removed fabricated "2,500+ students" across Home/HomeLandingV2/Features; replaced with honest, number-free "growing community of reverts" wording. (Closes 0.3 on the live landing — branch not yet merged.)
- 30 Nov 2026 — **Shahada / revert certificate — PR #12.** Admin-only "Certificate of Embracing Islam" download from the register (pdf-lib overlay, admin-typed Authenticator/Witness names) + migration. Not yet merged.
- 30 Nov 2026 — **Teacher application flow (Job 1, interim) — branch `feat/teacher-application-flow`.** Applicant acknowledgement email ("reviewed within 3 working days"), kind decline email, onboarding-checklist link on approval. Deploy of send-notification-email + Muhibullah's welcome still pending.
- 3 Dec 2026 — **Study-notes pipeline — PR #13 (THIS).** (1a) immediate generation fixed — recording webhook now returns 200 instantly and runs transcription+insights in the background (was synchronous → 100ms timeout → relied on the sweep). (1b) idempotency: `generate-course-insights` skip_if_exists + `notify-course-insights` notifications_sent guard → exactly one email, no double-generate (closes the "no guard" note). Teacher cue sheet now complements the book (no reproduction), adds a "Designated reader" option, opening Bismillah + khutbat al-hajah (explained) and closing kaffarat al-majlis with tashkeel+translation; study-notes email contrast fixed (WCAG AA). Edge functions deployed live; frontend ships on this merge.
- 3 Dec 2026 — **LAUNCH_TRACKER.md brought to `main`** (was stranded on `feat/welcome-intake`, defeating reporting rule C) via PR #13.
- 3 Dec 2026 — **Founder outreach emails sent.** 34 personalised emails via Resend (6 new-Muslim "A personal hello from Nathan", 6 teacher "Thank you — and how can I support you?", 22 student "A quick personal note from Nathan"), deduped new-Muslim > teacher > student, from/reply-to contact@talbiyah.ai. Excluded a placeholder address, an invalid domain, Nathan's own account, one inactive teacher, and Muhibullah (gated).
- 6 Dec 2026 — **Teacher booking hard-gate — branch `feat/teacher-approval-gate`.** Ruling: approve only after the agreement is signed, and an approved-but-unsigned teacher can never be bookable. New column `bookings_gated_until_signed` + `BEFORE INSERT/UPDATE` trigger `enforce_teacher_booking_gate` force `is_accepting_bookings=false` for a teacher gated on the transition into 'approved' while unsigned; the gate lifts on signing. GO-FORWARD ONLY — the 4 established unsigned-but-active teachers (Hajar, Shumaila, Aasiya, Ali) are grandfathered and keep bookability; their signatures are chased separately. Muhibullah flagged (gated). `create-booking-with-room` now rejects any booking for a non-approved / not-accepting teacher (server chokepoint). Booking lists (`Teachers`, `BookSession`) hide not-accepting teachers; both admin approve screens (`TeacherManagement`, `TeacherReview`) disable Approve until signed. Migration applied live + committed; both edge functions deployed.
- 6 Dec 2026 — **Request A: admin "Add new Muslim" form — on `feat/shahada-certificate` (PR #12).** The Shahada register gains an "Add new Muslim" button + modal so admins can manually register a revert who took shahada offline (name, phone, email, DOB, status, shahada-taken toggle + date, notes). Inserts into `shahada_requests`; defaults assume shahada taken. (Code on PR #12; this log line rides PR #14 so the tracker on `main` stays the single source of truth whichever merges first.)
- 6 Dec 2026 — **Teacher application flow (Job 1) — finished on `feat/teacher-approval-gate`.** Cherry-picked the interim commit (applicant acknowledgement + kind decline emails, onboarding-checklist link on approval) onto current main, and completed it: `TeacherReview` now sends the approval email on approval and the decline email on rejection, matching `TeacherManagement`. `send-notification-email` deployed. Muhibullah's real welcome email REMAINS GATED (sends only once his agreement is signed AND Nathan approves).
- 18 Dec 2026 — **0.5 live-notify await fix — DEPLOYED.** `generate-course-insights` fired `notify-course-insights` as an un-awaited fire-and-forget fetch inside `EdgeRuntime.waitUntil`, so it was killed on isolate teardown and the "notes ready" email intermittently never sent (Sessions 40/41/44/45; again **Session 50 on 16 Dec**, watchdog-recovered 17 Dec 03:00 — the "1 recovered" alert). Now **awaited** inside the background job with its own try/catch (a notify failure can't bubble to the `waitUntil` .catch and flip the session back to `transcript_added` — notes are already published). Deployed live: `generate-course-insights` **v21**, `verify_jwt` kept true. The sweep watchdog remains the net, not the mechanism. DONE email sent.

## Parked
- **Quizzes** DB-backing (currently hardcoded ~9 surahs) — post-launch.
- **Madrasa** — separate track on `feat/madrasa` (26 ahead, unmerged); not on the launch line.
- **Marriage / matchmaking** — separate project, not part of Talbiyah.ai.
- Stale payout/onboarding branches pending keep-or-drop.
- Idempotency swallow-on-DB-error in `stripe-webhook` (double-process risk) — low priority, note only.

---
### Security blockers snapshot (0.1–0.5)
| # | Blocker | Status |
|---|---------|--------|
| 0.1 | Credentials (leaked service_role keys + plaintext admin pw) | 🔴 OUTSTANDING (critical) |
| 0.2 | RLS | ✅ DONE |
| 0.3 | Fake stats | 🔴 OUTSTANDING |
| 0.4 | Legal pages | 🔴 OUTSTANDING (missing) |
| 0.5 | Payments / emails | ✅ DONE (live-notify await fix deployed 18 Dec, v21) |
