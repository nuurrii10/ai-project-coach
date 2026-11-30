package at.fhtw.aiprojectcoach.service;

import at.fhtw.aiprojectcoach.dto.GeneratedUserStoryResponse;
import jakarta.validation.Validation;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class AiUserStoryGenerationServiceTest {
    private static final ValidatorFactory VALIDATOR_FACTORY = Validation.buildDefaultValidatorFactory();
    private final GeminiClient client = mock(GeminiClient.class);
    private final JsonMapper jsonMapper = new JsonMapper();
    private final AiUserStoryGenerationService service = new AiUserStoryGenerationService(
            client, jsonMapper, VALIDATOR_FACTORY.getValidator());

    @AfterAll
    static void closeValidator() {
        VALIDATOR_FACTORY.close();
    }

    private Map<String, Object> validStory() {
        Map<String, Object> story = new LinkedHashMap<>();
        story.put("title", " Join a study group ");
        story.put("userStory", "As a student, I want to join a group so that I can collaborate.");
        story.put("acceptanceCriteria", List.of(
                "Given a group, when I join, then membership is saved.",
                "Given membership, when I open my groups, then the group is shown."));
        story.put("priority", "MEDIUM");
        story.put("suggestedStoryPoints", 5);
        story.put("estimationReason", "Membership checks and approval add moderate complexity.");
        return story;
    }

    private void respond(Map<String, Object> story) {
        when(client.generate(anyString(), anyMap())).thenReturn(jsonMapper.writeValueAsString(story));
    }

    @Test
    @SuppressWarnings("unchecked")
    void validatedStoryIncludesFibonacciSuggestionAndSchema() {
        respond(validStory());
        GeneratedUserStoryResponse result = service.generateUserStory("Students need to join groups.");
        assertEquals("Join a study group", result.title());
        assertEquals(5, result.suggestedStoryPoints());
        assertFalse(result.estimationReason().isBlank());

        ArgumentCaptor<Map<String, Object>> config = ArgumentCaptor.forClass(Map.class);
        verify(client).generate(contains("Students need to join groups."), config.capture());
        var schema = jsonMapper.valueToTree(config.getValue());
        assertEquals("application/json", schema.get("responseMimeType").asString());
        assertEquals(7, schema.at("/responseJsonSchema/properties/suggestedStoryPoints/enum").size());
        assertEquals(6, schema.at("/responseJsonSchema/required").size());
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   "})
    void invalidRequirementsDoNotCallProvider(String requirement) {
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> service.generateUserStory(requirement));
        assertEquals(HttpStatus.BAD_REQUEST, error.getStatusCode());
        verifyNoInteractions(client);
    }

    @ParameterizedTest
    @ValueSource(ints = {0, 4, 6, 10, 22})
    void invalidFibonacciSuggestionsAreRejected(int points) {
        Map<String, Object> story = validStory();
        story.put("suggestedStoryPoints", points);
        respond(story);
        assertInvalidStory();
    }

    @Test
    void fractionalPointsAreNeverRoundedIntoAValidEstimate() {
        Map<String, Object> story = validStory();
        story.put("suggestedStoryPoints", 5.5);
        respond(story);
        assertInvalidStory();
    }

    @Test
    void numericStringIsNotAnIntegerEstimate() {
        Map<String, Object> story = validStory();
        story.put("suggestedStoryPoints", "5");
        respond(story);
        assertInvalidStory();
    }

    @Test
    void missingRationaleIsRejected() {
        Map<String, Object> story = validStory();
        story.remove("estimationReason");
        respond(story);
        assertInvalidStory();
    }

    @Test
    void invalidStoryFormatIsRejected() {
        Map<String, Object> story = validStory();
        story.put("userStory", "Just add a button.");
        respond(story);
        assertInvalidStory();
    }

    @Test
    void invalidAcceptanceCriteriaAreRejected() {
        Map<String, Object> story = validStory();
        story.put("acceptanceCriteria", List.of("The feature should work.", "It should be useful."));
        respond(story);
        assertInvalidStory();
    }

    @Test
    void oversizedTitleIsRejectedBeforeTheDraftCanBeSaved() {
        Map<String, Object> story = validStory();
        story.put("title", "x".repeat(201));
        respond(story);
        assertInvalidStory();
    }

    @Test
    void malformedJsonIsReportedAsProviderFailure() {
        when(client.generate(anyString(), anyMap())).thenReturn("This is not a JSON story.");
        assertInvalidStory();
    }

    private void assertInvalidStory() {
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> service.generateUserStory("Students need to join groups."));
        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
    }
}
