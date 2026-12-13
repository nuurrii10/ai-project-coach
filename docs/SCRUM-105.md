# SCRUM-105 integration and regression report

## Follow-up for pull request 6, 13 December 2026

This run includes the [SCRUM-103 fixes](SCRUM-103.md) at `d6f2d4a`. Results below are local. Earlier CI links refer to their respective commits.

| Check | Result |
| --- | --- |
| Frontend | 56/56 unit tests and 14/14 Chromium workflows passed with the HTTP fixture and no retries. |
| Backend | 140/140 with H2 and 140/140 with PostgreSQL 17, no skips. |
| Real browser | Creation and verification passed on both databases with a Spring restart. The PostgreSQL run also restarted the database. A test member, assignment, edited title, 5/5 points and sprint goal persisted. |
| Nginx | Restarted Nginx, Spring and PostgreSQL. All 71 ordinary API requests succeeded. Two separate AI calls returned the expected HTTP 503 with Gemini disabled. The UI kept the requirement, saved no generated story and allowed manual estimation. |
| Keyboard and layout | Navigation through all five views passed at 390 and 1440 px. Chromium confirmed no page overflow in Backlog at 320, 390, 768 and 1440 px. Keyboard scrolling and editing inside the table passed. |

The browser suite now covers narrow screens, sprint reload failure and recovery, incomplete secondary statistics and project filter isolation. The browser test clears the default three points when creating a story so it can check estimation from an empty value. Use the reproduction steps below. The SCRUM-102 redesign, full Docker deployment, live provider and outstanding workflows remain separate acceptance checks.

## Earlier browser and reverse proxy checks on 13 December 2026

All four GitHub Actions jobs passed for [SCRUM-103 at a2aec61](https://github.com/nuurrii10/ai-project-coach/actions/runs/49167722243) and [SCRUM-105 at 0e60b1e](https://github.com/nuurrii10/ai-project-coach/actions/runs/49167722173). The following additional checks ran locally.

The smoke test at 0e60b1e opened the proxy at `127.0.0.1:8081`. The health check passed, but creating a project returned HTTP 403. The test now uses the documented `http://localhost:8081` origin allowed by Spring. Project creation returned HTTP 201. No application or CORS settings changed.

With Nginx 1.26.3 serving the frontend, run the two phases below using `SMOKE_PORT=8081`. This check used the repository's Nginx configuration with local paths, a loopback listener and a loopback Spring upstream. Chromium created a project, edited a story, planned a sprint and completed the story. After restarting Nginx, Spring and PostgreSQL 17, a fresh browser verified the story and 5/5 points. All 88 API requests succeeded across this run and the keyboard checks. Docker images and named volumes remain unverified.

The corrected test also passed both phases directly against Spring on port 58391 with H2 and with PostgreSQL. Frontend retest passed 51/51 unit tests and 10/10 Playwright fixture tests.

**Layout defect, medium priority, fixed in d6f2d4a.** Reproduction before the fix. Use a 390 px wide Chromium viewport, select the test project with the saved story and open Backlog. The document spanned 546 px. It now fits 390 px. Only the table should scroll horizontally. Dashboard, planning, board and Coach fit the viewport. At 1440 px all five pages fit. Project and sprint selection and keyboard navigation through all five pages worked at both widths. Repeat after SCRUM-102.

## Dashboard patch verification

13 December 2026 · Linux x64 · Node 22.23.5 · OpenJDK 21.0.13.1 · Playwright 1.62.1 · Chromium 152

This run combines SCRUM-105 at `3b4c3e2` with the [SCRUM-103 correction](SCRUM-103.md) at `a2aec61c6eb973d220ddfcd01e0b276995630b8a`. Review SCRUM-103 first. The test branch retains both browser checks and the test report. Full release acceptance is pending.

| Check | Result | Coverage |
| --- | --- | --- |
| Frontend unit tests | 51/51 passed | Includes the regression for incomplete or invalid statistics from another sprint. |
| Playwright with the HTTP fixture | 10/10 passed | Includes delayed responses during a project switch. Two workers, no retries. |
| Spring Boot with H2 | 140/140 passed | No failures, errors or skips. |
| Spring Boot with PostgreSQL 17.12 | 140/140 passed | Disposable local cluster, no failures, errors or skips. |
| Browser with a real Spring Boot server | Both phases passed on both databases | Created a story, edited it and moved it through the board. A fresh browser verified the story and 5/5 points after restarting Spring with file-backed H2 and after restarting both Spring and PostgreSQL. |

A separate browser check used two sprints with 8 and 3 completed points. Missing fields, null, the wrong ID, negative points and a string in the second response each produced `Unavailable` for the total. The selected sprint retained 8/8. A valid response with 5 points restored the total to 13.

Run `npm test` and `npm run test:e2e` in `frontend`. This run used `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` for headless Chromium 152. In `backend`, run `./mvnw clean test` and `./mvnw test -Dspring.profiles.active=postgres-test` with the dedicated test database variables in the README. Mockito could not attach automatically in this environment. Both passing runs loaded the project's Mockito Core 5.23.0 JAR at JVM startup via `-DargLine=-javaagent:<absolute-path-to-mockito-core.jar>`.

The previous [SCRUM-103 CI run](https://github.com/nuurrii10/ai-project-coach/actions/runs/49165522516) and [SCRUM-105 CI run](https://github.com/nuurrii10/ai-project-coach/actions/runs/49165629399) passed all four jobs before this patch. The results above are local. The deployed Docker stack and live Gemini remain unverified.

## Earlier verification on macOS

13 December 2026 · macOS arm64 · Node 20.9.0 · Java 23.0.2 · Playwright 1.62.1.

| Group and tested version | Command and expected result | Observed |
| --- | --- | --- |
| Frontend, 98e1643 | In frontend run npm ci then npm test. Service contracts, error handling and project isolation should hold. | npm ci --no-audit --prefer-offline succeeded after initial disk failures. 50/50 unit tests passed using doubles. |
| Browser fixture, 98e1643 plus project-switch.spec.cjs | In frontend set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH to installed Google Chrome and run npm run test:e2e -- --workers=1. Expect reviewed AI drafts, estimates, status transitions, retained priority and isolated project views. | 10/10 passed. Real DOM, intercepted HTTP. Delayed A statistics released after selecting B left backlog, planning, board, dashboard and coach on B. No live AI or database in this group. |
| H2, 77dea2b | In backend run ./mvnw clean test. Expect valid persistence, workflow, validation and restart assertions. | 140 passed, 0 skipped. Spring integration includes real storage and a simulated provider. Backend unchanged through 98e1643. |
| PostgreSQL, same backend | Start a new disposable PostgreSQL 18.3 cluster. Set TEST_DATABASE_URL, TEST_DATABASE_USERNAME and TEST_DATABASE_PASSWORD exclusively for its empty coach105_test database. Run ./mvnw test -Dspring.profiles.active=postgres-test in backend. Expect the same assertions including restart. | 140 passed, 0 skipped. PostgreSQL driver and test profile confirmed. Cluster stopped. Profile recreates tables. Never target retained data. |
| Real browser, 98e1643 plus local-smoke.cjs | Follow the procedure below on H2 file storage and PostgreSQL 18.3. Expect the edited story, board and 5/5 points before and after restart. | Both create and verify passed on each engine. PostgreSQL and Spring processes both restarted in the PostgreSQL run. No HTTP interception. |

## Real browser reproduction

Use a fresh disposable database and the compiled Spring application with its Maven test classpath excluding test classes. Set SPRING_DATASOURCE_URL, SPRING_DATASOURCE_USERNAME, SPRING_DATASOURCE_PASSWORD and the matching driver. For the local run Spring served the frontend directly on loopback with --server.address=127.0.0.1 --server.port=58391 and --spring.web.resources.static-locations=file:/absolute/path/to/frontend/. Gemini was disabled.

In frontend set SMOKE_PORT=58391 and the Chrome executable variable above. Run these phases separately, stopping and restarting the application with the same database between phases. Use a unique synthetic name per run. The script writes test records and is intentionally excluded from the fixture suite.

```sh
node e2e/local-smoke.cjs create Smoke105-unique
# Restart services and wait for /api/health
node e2e/local-smoke.cjs verify Smoke105-unique
```

The browser creates and selects a project, adds a synthetic team member and a story, edits the title, assigns the member, manually saves five points in planning, creates a sprint, assigns the story and moves it through In Progress, Review and Done. It checks Coach, dashboard and board. Verify opens a fresh browser session. This tests story completion only.

### Optional provider checks during the create phase

Leave `SMOKE_GEMINI` unset to avoid provider calls. With an unconfigured backend use `SMOKE_GEMINI=disabled` to check the error flow. For an approved live test, configure the key on the server only and use `SMOKE_GEMINI=live` with the create command. This requests a synthetic draft and an estimate, rejects the draft and checks that no estimate is saved without approval. Live calls may consume quota. Neither mode substitutes a simulated result for the unavailable refinement or retrospective endpoints.

## Failures and retests

- High, resolved in 98e1643. On 77dea2b create a medium-priority story and edit only its title. Expected a saved edit. The editor sent an empty priority and Spring rejected the enum. Matching option values fixed it. Retested with both real engines and a HIGH fixture.
- Medium, resolved in 77dea2b. Eight service assertions expected localhost despite a missing browser port in the VM. See [SCRUM-103](SCRUM-103.md) for reproduction and retest.
- Environment, high. npm ci initially failed with ENOSPC and npm run test:e2e lacked Playwright. Retried successfully as above. npx playwright install chromium --dry-run identified the download. Insufficient disk for a second browser, so used installed Chrome. PostgreSQL initially exhausted space during WAL allocation. Retested on a fresh isolated cluster with smaller WAL segments.

## Blocked

- Deployment, high. Expected three healthy containers, Nginx API forwarding and retained data after restart. With isolated project coach105cc1aec and temporary environment values including a nonfunctional Gemini placeholder, docker compose -p coach105cc1aec -f compose.test.yaml config --quiet passed. Pulling postgres:17 failed committing a snapshot with input/output error. Docker image listing also failed reading a blob. Only about 100–200 MiB free. No Compose build/start or volume restart verified. Preserve existing volumes. After storage recovery follow README with a fresh project name, verify /api/health through port 8081 and run both smoke phases with SMOKE_PORT=8081 across a Compose restart.
- Live Gemini, high. No configured key in the work environment. Generation and estimation remain unverified live. Refinement and retrospective also lack dedicated contracts. Repeat with synthetic data only.
- Required actions, high. See [contract checks and reproduction by owner](SCRUM-103.md). Project edit/delete and story deletion (98), start/complete and final scope (99), AI refinement (100), retrospective analysis, recommendations and questions (101) remain blocked.

## Pending

Repeat responsive layout, keyboard access and core interactions after SCRUM-102. No final acceptance until the blocked workflows and deployed persistence are verified.
