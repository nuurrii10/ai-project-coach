# AI story refinement (SCRUM-38, SCRUM-39, SCRUM-100)

In AI User Story Assistant, choose a saved story in the selected project. Choose Improve story with AI or Generate or refine criteria. Review original and proposed text side by side. Edit the suggestion if needed, then accept or reject. Preview and rejection do not change the database. Reload stories to see edits made elsewhere.

## API

`POST /api/ai/projects/{projectId}/user-stories/{storyId}/refine`

Body: `{"mode":"STORY"}` or `{"mode":"CRITERIA"}`.

Response: `projectId`, `storyId`, `mode`, `original` (saved `title`, `description`, `acceptanceCriteria`), `proposal` (same three fields), `improvementReason`. Acceptance criteria are newline-separated strings. The backend gets the original directly from the selected project's database record. Criteria-only mode does not rewrite title or description.

`PATCH /api/projects/{projectId}/user-stories/{storyId}/content`

Body: `{"mode":"STORY","original":{...},"reviewed":{...}}`, where the original is copied exactly from the preview and reviewed contains the human-approved fields. Success returns the existing UserStoryResponse with its original ID, project, sprint, status, points, priority and assignee preserved. HTTP 409 means the original content changed: reject the stale draft and generate a new one. HTTP 404 means the story is not in this project. Invalid input is HTTP 400, invalid provider output HTTP 502, temporary provider unavailability HTTP 503. Retry manually rather than automatically consuming more Gemini quota. No API key is required on the frontend.

## Verification

Run `./mvnw test` in backend (Windows `mvnw.cmd test`); run `node --test frontend/tests/*.test.js` from repository root; run `npm ci` and `npm run test:e2e` in frontend. The integration test exercises the actual HTTP and persistence paths with a controlled Gemini response. Verify live provider manually: generate both modes, reject and reload, edit/accept and reload, verify existing metadata and story count, and switch project during generation. The original implementation and CI must remain green.
