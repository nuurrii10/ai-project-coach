# SCRUM-103 frontend verification

## Follow-up for pull request 5, 13 December 2026

Board, dashboard and Coach now share a single read of the selected sprint during a joint refresh. The Coach shows the saved goal. Inconsistent counts, impossible point totals and stories from another sprint or project trigger a retry message. A failed sprint list refresh clears stale cards and prevents assignment. Refresh from the dashboard, Coach or board to reselect the previous sprint if it still exists.

Switching projects resets filters. Planning preserves unsaved selections across reloads until the saved estimate changes. Manual estimation and the AI suggestion review remain available. The local voting toggle and simulated vote results have been removed. The backlog table now keeps horizontal scrolling within its keyboard-accessible region.

Five new unit regressions failed before the fixes and passed afterwards. The branch passed 56 frontend tests, 9 Playwright workflows and 140 backend tests on each of H2 and PostgreSQL. Separate Chromium checks verified recovery from invalid statistics and the backlog at 320, 390, 768 and 1440 px. See SCRUM-105 for the browser integration checks and remaining release requirements.

## Dashboard regression check

13 December 2026 · Linux · Node 22.23.5 · Playwright 1.62.1 · Chromium 152

On `98e1643`, a second sprint with missing statistics could turn the project total into `NaN pts`. A null response could also clear the valid sprint shown in Coach. The dashboard now checks the statistics for each sprint before summing the points. If any response is invalid, only the project total shows `Unavailable`. A refresh restores it when valid data returns.

To reproduce, select a sprint with 8 completed points and a second sprint with 3. Keep the first selected and refresh with the second response missing fields, null, carrying a different sprint ID, or returning a negative or string point count. Confirm that Coach and the dashboard still show 8 of 8. Restore the second sprint with 5 completed points and expect 13 in total.

- `npm test` in `frontend` passed 51/51. The new regression failed on the original code and passed after the fix.
- `npm run test:e2e` passed 9/9 with the HTTP fixture. A separate Chromium check covered the five invalid responses and recovery above.
- The unchanged backend passed 140/140 with H2 and 140/140 with isolated PostgreSQL 17.12 on JDK 21. No tests were skipped.

## Earlier verification

2026-12-13 · macOS · Node 20.9.0 · ticket branch based on cc1aec1.
PR 2 (489e47c) also changes planning, HTML and sprint services. Retained the integrated main workspace without importing the separate planning module.

In frontend, run npm test. Expected project and sprint isolation, safe empty/error states and the existing API contracts. Initial run 41/49. Eight URL assertions failed because the VM lacked the local development port (medium, reproducible by running the service tests on main). Explicitly simulate port 8765 and cover the team lookup in the HTTP fixture. Retest 50/50 with simulated responses, including delayed project responses, timeout, malformed statistics and empty sprint. Browser and deployment checks are tracked in SCRUM-105.

## Contract review and remaining acceptance checks

- SCRUM-98 (high). Create, list, select and read projects, manage members, create and edit stories using existing controls. Open Projects or Backlog. Project update/delete and story deletion lack controller actions.
- SCRUM-99 (high). Create a sprint and assign a story. Start and complete actions, lifecycle state, frozen scope and carry-over data are missing. Story DONE does not close a sprint. No activity history with actor and timestamp. Dashboard shows current statuses.
- SCRUM-100 (high). Generate and estimate routes exist. Review allows manual edits. No dedicated refinement contract for an existing draft and feedback.
- SCRUM-101 (high). Select a sprint in Coach. Statistics and assigned stories supply the current snapshot. No analysis, recommendations or retrospective questions contract. Generic text generation cannot establish a retrospective result.
- SCRUM-102 (pending). Existing panels, toolbar and navigation retained. Repeat keyboard, narrow viewport and workflow checks once the redesign lands.

No release acceptance while these required workflows remain unverified.

## Follow-up from SCRUM-105

High severity, reproduced on 77dea2b in Chrome with Spring and PostgreSQL. Create a medium-priority story, edit only the title and save. Expected the new title with unchanged priority. The dropdown lost its selection and sent an empty enum. Spring rejected the update. Explicit LOW, MEDIUM and HIGH values now match the DTO. The new Playwright regression passes with HIGH. A real Spring/H2 browser retest saved the medium-priority edit, completed the story and retained results after restart. Unit retest 50/50.
