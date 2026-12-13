# SCRUM-105 integration and regression report

13 December 2026 · macOS arm64 · Node 20.9.0 · Java 23.0.2 · Playwright 1.62.1.
Depends on SCRUM-103 at 98e1643b3bc5046ad3c5aa173f949468a71fb43b. Review that branch first. The test branch adds browser tests and this report only. No release sign-off.

## Passed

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

The browser creates and selects a project, adds a backlog story with criteria and five manual points, edits its title, creates a sprint, assigns the story, moves it through In Progress, Review and Done, and checks Coach, dashboard and board. Verify opens a fresh browser session. This tests story completion only.

## Failures and retests

- High, resolved in 98e1643. On 77dea2b create a medium-priority story and edit only its title. Expected a saved edit. The editor sent an empty priority and Spring rejected the enum. Matching option values fixed it. Retested with both real engines and a HIGH fixture.
- Medium, resolved in 77dea2b. Eight service assertions expected localhost despite a missing browser port in the VM. See [SCRUM-103](SCRUM-103.md) for reproduction and retest.
- Environment, high. npm ci initially failed with ENOSPC and npm run test:e2e lacked Playwright. Retried successfully as above. npx playwright install chromium --dry-run identified the download. Insufficient disk for a second browser, so used installed Chrome. PostgreSQL initially exhausted space during WAL allocation. Retested on a fresh isolated cluster with smaller WAL segments.

## Blocked

- Deployment, high. Expected three healthy containers, Nginx API forwarding and retained data after restart. With isolated project coach105cc1aec and temporary environment values including a nonfunctional Gemini placeholder, docker compose -p coach105cc1aec -f compose.test.yaml config --quiet passed. Pulling postgres:17 failed committing a snapshot with input/output error. Docker image listing also failed reading a blob. Only about 100–200 MiB free. No Compose build/start or volume restart verified. Preserve existing volumes. After storage recovery follow README with a fresh project name, verify /api/health through port 8081 and run both smoke phases with SMOKE_PORT=8081 across a Compose restart.
- Live Gemini, high. No configured key in the work environment. Generation and estimation remain unverified live. Refinement and retrospective also lack dedicated contracts. Repeat with synthetic data only.
- Required actions, high. See [contract checks and reproduction by owner](SCRUM-103.md). Project edit/delete and story deletion (98), start/complete and final scope (99), AI refinement (100), retrospective analysis, recommendations and questions (101) remain blocked.

## Pending

Repeat on CI versions Node 22, Java 21, bundled Chromium and PostgreSQL 17. Repeat responsive layout, keyboard access and core interactions after SCRUM-102. No final acceptance until the blocked workflows and deployed persistence are verified.
