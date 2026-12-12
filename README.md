# AI Project Coach

Team 11 – Software Engineering project at FH Technikum Wien.

Create projects, generate and review user stories with Gemini, plan sprints, and track progress using persisted application data.

## Stack

Java 21 / Spring Boot 4 / JPA / Bean Validation; PostgreSQL 17; Google Gemini; plain HTML/CSS/JavaScript. Tests use JUnit, Mockito, MockMvc, H2, Node's test runner and Playwright.

## Run locally

From the repository root, start PostgreSQL:

```bash
docker compose up -d
```

The database is exposed on port **5433**. Its named volume preserves data across application/container restarts. `docker compose down -v` intentionally deletes that data.

Set the Gemini key in the backend process environment, then start Spring Boot:

```bash
export GEMINI_API_KEY='your-key'
cd backend
./mvnw spring-boot:run
```

In PowerShell, use `$env:GEMINI_API_KEY='your-key'` and `./mvnw.cmd spring-boot:run`. The backend listens on **http://localhost:8080**. Without a key, project/backlog/sprint features still work; AI endpoints return HTTP 503. Keep the key on the backend, outside frontend files and Git history.

In another terminal:

```bash
cd frontend
python -m http.server 8765
```

Open **http://localhost:8765**. CORS allows that exact origin, including POST, PUT, PATCH and DELETE. Another host or port requires an intentional `CorsConfig` change. Opening the HTML as a local file does not use this origin.

## Real AI and sprint workflow

1. Create/select a project, then open **Backlog → Generate with AI**.
2. Enter a requirement of up to 2,000 characters. The frontend calls `POST /api/ai/user-stories`; errors never substitute sample results.
3. Review/edit the title, story, acceptance criteria and priority. AI points and rationale are suggestions: apply them explicitly, choose another Fibonacci value, or leave the story unestimated.
4. **Accept and save to backlog** persists the reviewed story in the selected project. **Reject suggestion** saves nothing. Unsaved drafts clear when changing projects or reloading.
5. In **Sprint Planning**, create a sprint with a name, goal and dates or select an existing sprint. Choose a backlog story, save the team's estimate, and assign it to the selected sprint.
6. **Sprint Board** and **Dashboard** share the selected sprint. Status updates and estimates use real backend records and survive reload.

Existing-story AI estimation uses `POST /api/ai/user-stories/estimate`. It neither rewrites the story nor persists points until the user explicitly saves the final estimate. AI Coach retrospective and study-group join-request examples remain prototype features, separate from this workflow.

## Gemini configuration

| Variable | Default / purpose |
| --- | --- |
| `GEMINI_API_KEY` | Required for AI calls; no default secret |
| `GEMINI_API_MODEL` | `gemini-3.8-flash` |
| `GEMINI_API_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta` |
| `GEMINI_CONNECT_TIMEOUT` | `5s` |
| `GEMINI_READ_TIMEOUT` | `45s` |

Generation preserves `title`, `userStory`, `acceptanceCriteria` and `priority`, adding `suggestedStoryPoints` and `estimationReason`. JSON-schema output is validated again by the application. Invalid/incomplete output returns 502; provider rejection 422; quota/rate limiting 429; unavailable configuration/credentials/model 503; timeout 504. Responses never expose provider bodies or keys.

## Tests

```bash
# From repository root: service, state and race tests
node --test frontend/tests/*.test.js

# From backend/: Java, HTTP integration and application-restart tests
./mvnw test

# From frontend/: Chromium UI tests
npm ci
npx playwright install chromium
npm run test:e2e
```

Browser tests run the real HTML/JavaScript with deterministic HTTP fixtures. Backend integration tests use a local Gemini HTTP stub and real controllers, services and database writes. They cover generation, reviewed persistence, project isolation, explicit estimate acceptance, sprint assignments, status changes and statistics. A separate test closes/reopens Spring/JPA contexts to verify persistence after restart.

GitHub Actions runs frontend unit tests, Chromium tests, backend tests with H2, and backend tests with **PostgreSQL 17**. To use PostgreSQL locally, point the following settings at a **disposable test database** (tests create/drop data):

```bash
export TEST_DATABASE_URL=jdbc:postgresql://localhost:5432/projectcoach_test
export TEST_DATABASE_USERNAME=projectcoach
export TEST_DATABASE_PASSWORD=projectcoach
cd backend
./mvnw test -Dspring.profiles.active=postgres-test
```

Automated AI tests use controlled provider responses. They do not verify a live account's credentials, model access or quota.

## Live acceptance check

With a configured backend, enter a new requirement and verify the generated content relates to it. Edit a criterion, accept it, and reload the backlog. Create/select a sprint, request an AI estimate, explicitly save points, assign the story and change its status. Restart Spring Boot and confirm the story, criteria, points, sprint assignment and status persist. Reject another draft and confirm no extra record is created.

Jira ticket/email mockups remain available at `/jira-mockups/`.

## Docker Deployment

### Requirements

- Docker Desktop
- Docker Compose
- Gemini API key

### Configuration

Create a `.env.test` file in the project root and configure
the environment variables required by `compose.test.yaml`.

Do not commit this file to Git.

### Start the application

```bash
docker compose --env-file .env.test -f compose.test.yaml up -d --build
```

The application is available at http://localhost:8081.

The frontend, backend and PostgreSQL database run in
separate Docker containers.

Database data is stored in a persistent Docker volume.

### Stop the application

```bash
docker compose --env-file .env.test -f compose.test.yaml down
```