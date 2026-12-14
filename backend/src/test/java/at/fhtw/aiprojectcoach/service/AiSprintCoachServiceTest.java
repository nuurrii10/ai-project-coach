package at.fhtw.aiprojectcoach.service;

import at.fhtw.aiprojectcoach.dto.SprintOutcomeResponse;
import at.fhtw.aiprojectcoach.dto.UserStoryResponse;
import at.fhtw.aiprojectcoach.entity.Priority;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;

import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class AiSprintCoachServiceTest {
    private final SprintService sprints = mock(SprintService.class);
    private final GeminiClient gemini = mock(GeminiClient.class);
    private AiSprintCoachService service;

    @BeforeEach void setUp() { service = new AiSprintCoachService(sprints, gemini, new JsonMapper()); }

    private SprintOutcomeResponse outcome(String status, int total, int planned, List<UserStoryResponse> stories) {
        return new SprintOutcomeResponse(10L, 3L, "Sprint 1", "Reserve labs", status,
                LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 14), null, null,
                total, total == 0 ? 0 : 1, Math.max(0, total - 1), planned, planned == 0 ? 0 : 5,
                planned == 0 ? 0 : 50, stories);
    }
    private UserStoryResponse story() {
        return new UserStoryResponse(12L, 3L, 10L, "Book lab", "Lab booking", "", Priority.HIGH, 5, "DONE", null,
                List.of("DONE"), 99L, "Private Member Name");
    }
    private String validCoach() {
        return """
                {"summary":"One story is complete; review remaining work.",
                 "risks":[{"text":"Review unfinished work.","evidenceKeys":["UNFINISHED_STORIES"]}],
                 "recommendations":[{"text":"Discuss the remaining work during planning.","evidenceKeys":["TOTAL_STORIES","STORY_12"]}]}
                """;
    }
    @Test void returnsBackendMetricsAndPassesOnlyBoundedNonMemberEvidence() {
        when(sprints.getSprintOutcome(10L)).thenReturn(outcome("ACTIVE", 2, 10, List.of(story())));
        when(gemini.generate(anyString(), anyMap())).thenReturn(validCoach());
        var result = service.coach(3L, 10L);
        assertEquals("GEMINI", result.source());
        assertEquals(2, result.evidence().totalStories());
        assertEquals(50, result.evidence().completionRate());
        assertEquals(1, result.recommendations().size());
        assertEquals(1, result.evidence().omittedStoryDetails());
        verify(gemini).generate(argThat(prompt -> prompt.contains("Book lab") && prompt.contains("STORY_12")
                && !prompt.contains("Private Member Name") && !prompt.contains("assignee")), anyMap());
        verify(sprints).getSprintOutcome(10L);
        verifyNoMoreInteractions(sprints);
    }
    @Test void coachUsesThreeFieldSchemaAndReturnsEmptyRetrospectiveArrays() {
        when(sprints.getSprintOutcome(10L)).thenReturn(outcome("ACTIVE", 2, 10, List.of(story())));
        when(gemini.generate(anyString(), anyMap())).thenReturn(validCoach());
        var result = service.coach(3L, 10L);
        assertTrue(result.retrospectiveQuestions().isEmpty());
        assertTrue(result.futureImprovements().isEmpty());
        verify(gemini).generate(anyString(), argThat(config -> {
            JsonMapper mapper = new JsonMapper();
            var schema = mapper.readTree(mapper.writeValueAsString(config.get("responseJsonSchema")));
            var fields = schema.path("properties");
            var keySchema = fields.path("recommendations").path("items").path("properties")
                    .path("evidenceKeys").path("items");
            return fields.size() == 3 && !fields.has("retrospectiveQuestions")
                    && !fields.has("futureImprovements") && keySchema.path("enum").isArray();
        }));
    }

    @Test void rejectsUnexpectedFieldsAndExcessiveText() {
        when(sprints.getSprintOutcome(10L)).thenReturn(outcome("ACTIVE", 2, 10, List.of(story())));
        when(gemini.generate(anyString(), anyMap())).thenReturn(
                validCoach().stripTrailing().replaceFirst("}$", ",\"futureImprovements\":[]}"),
                validCoach().replace("One story is complete; review remaining work.", "x".repeat(801)));
        for (int i = 0; i < 2; i++) {
            assertEquals(HttpStatus.BAD_GATEWAY, assertThrows(ResponseStatusException.class,
                    () -> service.coach(3L, 10L)).getStatusCode());
        }
    }

    @Test void emptySprintDoesNotInventAnalysisOrCallGemini() {
        when(sprints.getSprintOutcome(10L)).thenReturn(outcome("PLANNED", 0, 0, List.of()));
        var result = service.coach(3L, 10L);
        assertEquals("INSUFFICIENT_DATA", result.source());
        assertNull(result.evidence().completionRate());
        assertTrue(result.recommendations().isEmpty());
        verifyNoInteractions(gemini);
    }
    @Test void differentProjectAndUnfinishedRetrospectiveAreRejectedBeforeProviderCall() {
        when(sprints.getSprintOutcome(10L)).thenReturn(outcome("ACTIVE", 2, 10, List.of(story())));
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(ResponseStatusException.class,
                () -> service.coach(4L, 10L)).getStatusCode());
        assertEquals(HttpStatus.CONFLICT, assertThrows(ResponseStatusException.class,
                () -> service.retrospective(3L, 10L)).getStatusCode());
        verifyNoInteractions(gemini);
    }
    @Test void completedRetrospectiveUsesFrozenTotalsAndProducesQuestionsAndFutureActions() {
        when(sprints.getSprintOutcome(10L)).thenReturn(outcome("COMPLETED", 2, 10, List.of(story())));
        when(gemini.generate(anyString(), anyMap())).thenReturn("""
                {"summary":"One story was completed.","risks":[],
                 "recommendations":[{"text":"Review the unfinished story count.","evidenceKeys":["UNFINISHED_STORIES"]}],
                 "retrospectiveQuestions":["What helped the completed work?","What can we learn about the remaining work?"],
                 "futureImprovements":[{"text":"Review scope before the next sprint.","evidenceKeys":["TOTAL_STORIES","UNFINISHED_STORIES"]}]}
                """);
        var result = service.retrospective(3L, 10L);
        assertEquals("RETROSPECTIVE", result.mode());
        assertEquals(2, result.retrospectiveQuestions().size());
        assertEquals(1, result.futureImprovements().size());
        assertTrue(result.dataLimitations().stream().anyMatch(s -> s.contains("returned to the backlog")));
    }
    @Test void rejectsFabricatedEvidenceKeyAndMalformedResponse() {
        when(sprints.getSprintOutcome(10L)).thenReturn(outcome("ACTIVE", 2, 10, List.of(story())));
        when(gemini.generate(anyString(), anyMap())).thenReturn(validCoach().replace("STORY_12", "STORY_999"), "not JSON");
        for (int i = 0; i < 2; i++) {
            assertEquals(HttpStatus.BAD_GATEWAY, assertThrows(ResponseStatusException.class,
                    () -> service.coach(3L, 10L)).getStatusCode());
        }
    }
    @Test void unknownPointRateStaysUnknownAndProviderFailuresPropagateSafely() {
        when(sprints.getSprintOutcome(10L)).thenReturn(outcome("ACTIVE", 2, 0, List.of(story())));
        when(gemini.generate(anyString(), anyMap())).thenReturn(validCoach());
        assertNull(service.coach(3L, 10L).evidence().completionRate());
        when(gemini.generate(anyString(), anyMap())).thenThrow(new ResponseStatusException(HttpStatus.GATEWAY_TIMEOUT, "Provider timed out."));
        assertEquals(HttpStatus.GATEWAY_TIMEOUT, assertThrows(ResponseStatusException.class,
                () -> service.coach(3L, 10L)).getStatusCode());
    }
}
