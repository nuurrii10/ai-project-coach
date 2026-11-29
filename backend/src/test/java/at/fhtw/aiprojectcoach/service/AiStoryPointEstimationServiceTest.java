package at.fhtw.aiprojectcoach.service;

import at.fhtw.aiprojectcoach.dto.EstimateUserStoryRequest;
import jakarta.validation.Validation;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class AiStoryPointEstimationServiceTest {
    private static final ValidatorFactory VALIDATOR_FACTORY = Validation.buildDefaultValidatorFactory();
    private final GeminiClient client = mock(GeminiClient.class);
    private final AiStoryPointEstimationService service = new AiStoryPointEstimationService(
            client, new JsonMapper(), VALIDATOR_FACTORY.getValidator());

    @AfterAll
    static void closeValidator() {
        VALIDATOR_FACTORY.close();
    }

    @Test
    void existingStoryIsEstimatedWithoutRewritingItsContents() {
        when(client.generate(anyString(), anyMap())).thenReturn(
                "{\"suggestedStoryPoints\":3,\"estimationReason\":\"Small change with isolated acceptance criteria.\"}");
        EstimateUserStoryRequest story = new EstimateUserStoryRequest("Rename signup button", "Keep every existing field.",
                List.of("Given signup, when it opens, then the new label is visible."));
        var estimate = service.estimate(story);
        assertEquals(3, estimate.suggestedStoryPoints());
        assertEquals("Rename signup button", story.title());
        assertEquals("Keep every existing field.", story.userStory());
        ArgumentCaptor<String> prompt = ArgumentCaptor.forClass(String.class);
        verify(client).generate(prompt.capture(), anyMap());
        assertTrue(prompt.getValue().contains("Rename signup button"));
        assertTrue(prompt.getValue().contains("do not rewrite"));
    }

    @Test
    void titleOnlyStoriesCanReceiveAnEstimateWithStatedAssumptions() {
        when(client.generate(anyString(), anyMap())).thenReturn(
                "{\"suggestedStoryPoints\":2,\"estimationReason\":\"Assumes a label-only change; details should be confirmed.\"}");
        assertEquals(2, service.estimate(new EstimateUserStoryRequest("Rename button", "", List.of())).suggestedStoryPoints());
    }

    @Test
    void emptyTitleIsRejectedBeforeAnyGeminiCall() {
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> service.estimate(new EstimateUserStoryRequest(" ", "Text", List.of())));
        assertEquals(HttpStatus.BAD_REQUEST, error.getStatusCode());
        verifyNoInteractions(client);
    }

    @Test
    void unsupportedEstimateIsRejected() {
        when(client.generate(anyString(), anyMap())).thenReturn(
                "{\"suggestedStoryPoints\":4,\"estimationReason\":\"Wrong scale.\"}");
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> service.estimate(new EstimateUserStoryRequest("Rename button", "", List.of())));
        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
    }

    @Test
    void missingExplanationIsRejected() {
        when(client.generate(anyString(), anyMap())).thenReturn("{\"suggestedStoryPoints\":3}");
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> service.estimate(new EstimateUserStoryRequest("Rename button", "", List.of())));
        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
    }
}
