# SCRUM-103 frontend verification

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
