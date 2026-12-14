# AI Sprint Coach and Retrospective (SCRUM-101, SCRUM-45 through SCRUM-48)

## API contract for the frontend team

Both endpoints use a project and sprint ID. They read actual SprintService outcome data; the model cannot create, update or delete any records.

- `POST /api/ai/projects/{projectId}/sprints/{sprintId}/coach` — planned, active or completed sprint; progress summary, risks and recommendations.
- `POST /api/ai/projects/{projectId}/sprints/{sprintId}/retrospective` — completed sprint only; same analysis plus retrospective questions and future-sprint improvements. HTTP 409 for a sprint that is not completed.

No request body is necessary. A project/sprint mismatch returns 404. Use the existing `requestBackend` helper with a 60-second timeout and AbortController; ignore late responses after project or sprint selection changes. Render output with textContent, never innerHTML. Do not persist advice automatically. Display loading, empty, error, and retry states. Do not show demo content after a provider failure.

```json
{
  "mode": "COACH",
  "source": "GEMINI",
  "evidence": {
    "projectId": 3,
    "sprintId": 10,
    "name": "Sprint 1",
    "goal": "Reserve labs",
    "status": "ACTIVE",
    "startDate": "2026-12-01",
    "endDate": "2026-12-14",
    "startedAt": "2026-12-01T10:00:00",
    "completedAt": null,
    "totalStories": 2,
    "completedStories": 1,
    "unfinishedStories": 1,
    "plannedStoryPoints": 10,
    "completedStoryPoints": 5,
    "completionRate": 50,
    "omittedStoryDetails": 0,
    "stories": [
      {"id": 12, "title": "Book lab", "description": "Reserve a lab", "status": "DONE", "storyPoints": 5},
      {"id": 13, "title": "Cancel lab booking", "description": "Cancel an existing booking", "status": "IN_PROGRESS", "storyPoints": 5}
    ]
  },
  "summary": "One story is complete and one remains unfinished.",
  "risks": [],
  "recommendations": [{"text": "Discuss remaining work.", "evidenceKeys": ["UNFINISHED_STORIES", "STORY_13"]}],
  "retrospectiveQuestions": [],
  "futureImprovements": [],
  "dataLimitations": ["This is a snapshot, not a time series."]
}
```

This is illustrative JSON. Actual numbers come from the backend. `completionRate` is a percentage of planned story points completed, and null when no positive planned points exist. It is not necessarily the proportion of stories completed. `source` is `INSUFFICIENT_DATA` for an empty sprint; show its summary and limitations instead of fabricating AI advice. `RETROSPECTIVE` returns questions and future improvements for a nonempty completed sprint. Individual story details may omit unfinished stories that returned to the backlog; aggregate completion totals are stored by SprintService. The API does not claim trend, burndown, velocity or team causes because those are not measured by the outcome API.

Evidence key mapping: `SPRINT_STATUS`, `TOTAL_STORIES`, `COMPLETED_STORIES`, `UNFINISHED_STORIES`, `PLANNED_STORY_POINTS`, `COMPLETED_STORY_POINTS`, `STORY_POINT_COMPLETION_RATE` (only when available), `SPRINT_GOAL` (when recorded), `STORY_<id>` (only for included stories). The backend validates every reference; the model's narrative is still advisory and requires human judgment. Limitations should always be displayed. Dedicated assignee and member identity fields are omitted from Gemini requests; user-entered free text can still contain personal information.

The shared Gemini client handles unavailable keys/models, provider rate limits, timeouts, invalid responses and temporary outages. The frontend must handle non-2xx responses and allow an explicit retry. The SCRUM-100 patch additionally maps provider HTTP 503 to application HTTP 503.

## Validation

Run `./mvnw test` (Windows `mvnw.cmd test`) and the PostgreSQL CI profile. `AiSprintCoachServiceTest` covers empty/mismatched/active/completed outcomes, provider failures and evidence validation. `AiSprintCoachIntegrationTest` creates actual database records, runs coaching and retrospective endpoints with a controlled Gemini response, and verifies the persisted story and sprint are unchanged by advice. Manually test with the real provider before closing the issues. Coordinate frontend wiring with SCRUM-103.
