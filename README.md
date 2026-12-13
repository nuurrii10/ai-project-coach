
# AI Project Coach

Software Engineering project by Team 11 at FH Technikum Wien.

AI Project Coach supports software development teams throughout the agile project management process. The application combines AI-assisted user story generation, backlog management, sprint planning, story point estimation, project team management and sprint progress tracking.

## Features

- Project creation and management
- AI-assisted user story generation with Google Gemini
- User story review, editing and persistence
- Manual and AI-assisted story point estimation
- Backlog management
- Sprint creation and sprint goal management
- Sprint assignments and status transitions
- Live sprint statistics and dashboard
- Project-specific team member management
- User story assignment to team members
- Assignee display in the Backlog and Sprint Board
- Persistent PostgreSQL storage
- Docker-based application deployment

## Technical Stack

| Component | Technology |
| --- | --- |
| Frontend | HTML, CSS, JavaScript |
| Backend | Java 21, Spring Boot 4.1.1 |
| Persistence | Spring Data JPA, Hibernate |
| Database | PostgreSQL 17 |
| AI Integration | Google Gemini API |
| Web Server | Nginx |
| Deployment | Docker and Docker Compose |
| Backend Testing | JUnit, Mockito, MockMvc, H2 |
| Frontend Testing | Node.js test runner, Playwright |
| Continuous Integration | GitHub Actions |

## Technical Architecture

The application follows a three-tier architecture consisting of the presentation layer, the application layer and the persistence layer. The backend additionally communicates with Google Gemini to support AI-assisted functionality.

```mermaid
flowchart TD
    A[User Browser] -->|HTTP - Port 8081| B[Nginx Frontend]
    B -->|REST API - Port 8080| C[Spring Boot Backend]
    C -->|JPA / JDBC - Port 5432| D[(PostgreSQL)]
    C -->|HTTPS REST API| E[Google Gemini API]
    D --> F[Persistent Docker Volume]
```

### Frontend

The frontend provides the user interface for project management, the backlog, sprint planning, the sprint board and AI-assisted workflows.

In the Docker deployment, Nginx serves the static frontend and forwards requests starting with `/api/` to the Spring Boot backend.

### Backend

The Spring Boot backend provides REST endpoints, business logic, input validation, error handling and database access.

The backend is organized into the following layers:

- Controllers: REST API endpoints
- Services: application and business logic
- Repositories: database access
- Entities: persistent domain models
- DTOs: request and response data

### Database

PostgreSQL stores application data, including projects, user stories, sprints, story point estimates, project members and story assignments.

### Gemini Integration

The backend communicates directly with the Google Gemini API. AI-generated user stories and estimates are suggestions that must be reviewed or accepted by the user.

The Gemini API key is managed exclusively on the backend and must never be included in frontend source code.

## Repository Structure

```text
ai-project-coach/
├── backend/
│   ├── src/
│   ├── Dockerfile
│   ├── pom.xml
│   └── mvnw
├── frontend/
│   ├── css/
│   ├── js/
│   ├── tests/
│   ├── e2e/
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── package.json
│   └── index.html
├── .github/workflows/
├── .env.test.example
├── .gitignore
├── compose.yaml
├── compose.test.yaml
└── README.md
```

## Installation and Docker Deployment

### Requirements

- Git
- Docker Desktop or Docker Engine
- Docker Compose
- A valid Google Gemini API key

Java, Maven and PostgreSQL do not need to be installed separately when using the complete Docker deployment.

### 1. Clone the Repository

```bash
git clone https://github.com/nuurrii10/ai-project-coach.git
cd ai-project-coach
```

### 2. Configure Environment Variables

Create a local `.env.test` file from the provided example.

Windows PowerShell:

```powershell
Copy-Item .env.test.example .env.test
```

Linux/macOS:

```bash
cp .env.test.example .env.test
```

Replace the placeholder values in `.env.test` with your own PostgreSQL password and Gemini API key.

```dotenv
POSTGRES_PASSWORD=your-local-database-password
GEMINI_API_KEY=your-own-gemini-api-key
```

Never commit the actual `.env.test` file.

### 3. Validate the Configuration

```bash
docker compose --env-file .env.test -f compose.test.yaml config --quiet
```

### 4. Build and Start the Application

```bash
docker compose --env-file .env.test -f compose.test.yaml up -d --build
```

### 5. Verify Running Containers

```bash
docker compose --env-file .env.test -f compose.test.yaml ps
```

The frontend, backend and PostgreSQL containers should be running.

The application is accessible at:

http://localhost:8081

### Docker Network Configuration

| Service | Port | Accessibility |
| --- | --- | --- |
| Nginx frontend | 8081 (host) / 80 (container) | Browser |
| Spring Boot backend | 8080 | Internal Docker network |
| PostgreSQL | 5432 | Internal Docker network |

The frontend communicates with the backend through the Nginx reverse proxy. The backend connects to PostgreSQL using the Docker service name `database`.

### Stop the Application

```bash
docker compose --env-file .env.test -f compose.test.yaml down
```

Database records remain available because PostgreSQL uses a persistent named volume.

## Alternative: Local Development

### Requirements

- Java 21
- Docker and Docker Compose
- Python 3
- Git

### Start PostgreSQL

Set the database password in the terminal environment.

Windows PowerShell:

```powershell
$env:POSTGRES_PASSWORD = Read-Host "PostgreSQL password"
docker compose up -d
```

Use the existing database password if the PostgreSQL volume has already been initialized.

The development database is exposed on port 5433.

### Start the Backend

```powershell
$env:GEMINI_API_KEY = Read-Host "Gemini API key"
cd backend
.\mvnw.cmd spring-boot:run
```

Run this in the same PowerShell session where POSTGRES_PASSWORD was configured.

For Linux/macOS, use the corresponding exported environment variables and `./mvnw spring-boot:run`.

Backend URL: http://localhost:8080

### Start the Frontend

In a separate terminal:

```bash
cd frontend
python -m http.server 8765
```

Frontend URL: http://localhost:8765

The local frontend communicates directly with the backend. CORS allows the configured development origin. The Docker deployment uses the reverse proxy instead.

Without a Gemini API key, the locally started backend supports non-AI functionality, while AI requests return an unavailable-service error.

## Environment Variables

| Variable | Purpose | Default / Requirement |
| --- | --- | --- |
| POSTGRES_PASSWORD | PostgreSQL password | Required for Docker Compose |
| GEMINI_API_KEY | Google Gemini credentials | Required for the complete Docker deployment |
| SPRING_DATASOURCE_URL | JDBC database connection | Local default: jdbc:postgresql://localhost:5433/projectcoach |
| SPRING_DATASOURCE_USERNAME | Database user | projectcoach |
| SPRING_DATASOURCE_PASSWORD | Database password override | Injected by the Docker deployment |
| GEMINI_API_MODEL | Configured Gemini model | gemini-3.5-flash-lite |
| GEMINI_API_BASE_URL | Gemini API endpoint | https://generativelanguage.googleapis.com/v1beta |
| GEMINI_CONNECT_TIMEOUT | Connection timeout | 5s |
| GEMINI_READ_TIMEOUT | Response timeout | 45s |

The optional Gemini settings are supported by the backend. The current Docker Compose configuration explicitly forwards the API key and uses the backend defaults for the remaining Gemini settings. Additional overrides require forwarding the corresponding variables to the backend container.

The configured model must be available to the selected Gemini account.

## Database Persistence

The main persistent entities are:

| Entity | Purpose |
| --- | --- |
| Project | Project information |
| UserStory | Requirements, priorities, estimates and statuses |
| Sprint | Sprint name, goal, dates, lifecycle status and the outcome saved at completion |
| ProjectMember | Project-specific team members |

### Database Relationships

```mermaid
erDiagram
    PROJECTS ||--o{ USER_STORIES : contains
    PROJECTS ||--o{ SPRINTS : contains
    PROJECTS ||--o{ PROJECT_MEMBERS : contains
    SPRINTS o|--o{ USER_STORIES : includes
    PROJECT_MEMBERS o|--o{ USER_STORIES : assigned_to
```

User stories can be assigned to members of the same project.

Removing a project member clears the corresponding story assignments without deleting the user stories themselves.

The Docker deployment uses the named volume `postgres_test_data`. The local development database uses `postgres_data`.

Data persists across application and container restarts. Rebuilding the application does not remove the database volume.

**Warning:** Running `docker compose down -v` removes the associated database volumes and their stored data. Do not use this command on a database that must be retained.

## Team Management REST API

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | /api/projects/{projectId}/members | List project members |
| POST | /api/projects/{projectId}/members | Add a project member |
| DELETE | /api/projects/{projectId}/members/{memberId} | Remove a project member safely |
| PUT | /api/user-stories/{storyId}/assignee/{memberId} | Assign a story |
| DELETE | /api/user-stories/{storyId}/assignee | Remove a story assignment |

User story responses include the fields `assigneeId` and `assigneeName`.

## Project and User Story Management REST API

| Method | Endpoint | Description |
| --- | --- | --- |
| PUT | /api/projects/{id} | Edit a project's name and description (same JSON as create) |
| DELETE | /api/projects/{id} | Delete a project together with its user stories, sprints and members (204) |
| DELETE | /api/user-stories/{id} | Delete a user story; it also disappears from its sprint (204) |

Missing records return 404 and invalid input returns 400, both as problem-details JSON with a `detail` message. Other projects are never affected by a deletion. The frontend must ask for confirmation before calling a delete endpoint, because deletions cannot be undone.

## Sprint Lifecycle REST API

A sprint moves through `PLANNED → ACTIVE → COMPLETED`. New sprints are `PLANNED`; the current state is returned as `status` in every sprint response, together with `startedAt` and `completedAt`.

| Method | Endpoint | Description |
| --- | --- | --- |
| POST | /api/sprints/{id}/start | Start a planned sprint. Only one active sprint per project (otherwise 409) |
| POST | /api/sprints/{id}/complete | Complete an active sprint (otherwise 409) |
| GET | /api/sprints/{id}/outcome | Sprint result for review, retrospective and the AI coach |

When a sprint is completed:

- Its final numbers (stories, completed stories, planned and completed story points) are saved on the sprint.
- Finished stories (`DONE`) stay in the completed sprint, so the sprint can still be reviewed.
- Unfinished stories go back to the backlog (`sprintId` becomes empty) and keep their status, so they can be planned into the next sprint.
- The sprint is closed: stories can no longer be assigned to or removed from it (409).

`GET /api/sprints/{id}/statistics` and `/outcome` return the saved numbers for a completed sprint and live numbers for planned or active sprints, so the Sprint Board and Dashboard show the same values before and after completion. The outcome additionally contains the sprint goal, dates, `unfinishedStories`, `completionRate` (percentage of planned story points completed) and the stories still in the sprint.

## AI-Assisted Workflow

1. Create or select a project.
2. Open the Backlog and select Generate with AI.
3. Enter a requirement and review the generated user story.
4. Edit the title, description, acceptance criteria and priority if necessary.
5. Accept the reviewed story to persist it in the backlog.
6. Create or select a sprint.
7. Estimate and save story points explicitly.
8. Assign the story to a sprint and a project member.
9. Monitor status changes and sprint progress.

AI suggestions do not automatically persist user stories or estimates. The user must explicitly accept and save the result.

The existing-story estimation endpoint is:

`POST /api/ai/user-stories/estimate`

Provider errors are handled without substituting mock AI results or exposing credentials.

## Automated Tests

### Backend Tests

From the backend directory on Windows:

```powershell
.\mvnw.cmd clean test
```

Linux/macOS:

```bash
./mvnw clean test
```

The backend tests use JUnit, Mockito, MockMvc and H2, including HTTP integration and application-restart tests.

### Frontend Unit Tests

Node.js 22 is used in the CI environment.

```bash
cd frontend
npm ci
npm test
```

### End-to-End Browser Tests

From the frontend directory:

```bash
npx playwright install chromium
npm run test:e2e
```

Browser tests use deterministic HTTP fixtures. Automated AI tests do not require a live Gemini account.

### PostgreSQL Integration Tests

The PostgreSQL test profile requires a separate disposable database.

Configure the following environment variables for that database:

- TEST_DATABASE_URL
- TEST_DATABASE_USERNAME
- TEST_DATABASE_PASSWORD

For example, the test database URL can be:

`jdbc:postgresql://localhost:5432/projectcoach_test`

Run the tests from the backend directory:

```powershell
.\mvnw.cmd test "-Dspring.profiles.active=postgres-test"
```

Never run this test profile against a shared application database because the tests may create and delete test data.

### Continuous Integration

GitHub Actions automatically executes:

- Frontend unit tests
- Chromium browser tests
- Backend tests with H2
- Backend integration tests with PostgreSQL 17

## Release Acceptance Checklist

A clean installation should be verified by a team member using a fresh repository clone.

- [ ] Clone the repository successfully.
- [ ] Create a local environment file from the example.
- [ ] Build and start all Docker containers.
- [ ] Open the application at localhost:8081.
- [ ] Create a project and a user story.
- [ ] Add a project member.
- [ ] Assign the user story to that member.
- [ ] Create a sprint and assign the story.
- [ ] Verify the assignee in the Backlog and Sprint Board.
- [ ] Verify that sprint statistics reflect persisted data.
- [ ] Restart the application and confirm data persistence.
- [ ] Verify AI functionality using valid Gemini credentials.
- [ ] Run backend and frontend tests.

## Security

- Real API keys and database passwords must not be committed to Git.
- Environment files containing secrets are excluded through `.gitignore`.
- The example environment file contains placeholders only.
- The Gemini key is not exposed to the frontend.
- PostgreSQL and Spring Boot are not directly published to the host in the complete Docker deployment.
- Fixed credentials in CI are disposable test fixtures, not deployment credentials.

## Known Limitations

- Project members are lightweight project records, not authenticated user accounts.
- Full authentication and role-based authorization are outside the implemented MVP.
- Gemini functionality depends on provider availability, model access and quota.
- AI-generated content and story point suggestions require human review.
- Hibernate schema updates are used for database initialization and evolution; a dedicated migration framework is not implemented.
- AI Coach retrospective and study-group mockups remain prototype functionality.
- The Docker deployment has been implemented for development and testing. Public production hosting, HTTPS and access protection are not configured.
- Access from a shared remote environment requires additional network and deployment verification.

## Deployment Coordination

The documented Docker deployment corresponds to the configuration implemented under SCRUM-52.

The supported deployment uses `compose.test.yaml`, three application containers, environment-based credentials and a persistent PostgreSQL volume.

Any changes to deployment ports, reverse proxy configuration or infrastructure must be reflected in this documentation.
