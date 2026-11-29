package at.fhtw.aiprojectcoach.controller;

import at.fhtw.aiprojectcoach.dto.GeneratedUserStoryResponse;
import at.fhtw.aiprojectcoach.dto.StoryPointEstimateResponse;
import at.fhtw.aiprojectcoach.entity.Priority;
import at.fhtw.aiprojectcoach.service.AiStoryPointEstimationService;
import at.fhtw.aiprojectcoach.service.AiUserStoryGenerationService;
import at.fhtw.aiprojectcoach.service.GeminiService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;

import java.util.List;
import java.util.Map;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class AiControllerTest {
    private final GeminiService geminiService = mock(GeminiService.class);
    private final AiUserStoryGenerationService generationService = mock(AiUserStoryGenerationService.class);
    private final AiStoryPointEstimationService estimationService = mock(AiStoryPointEstimationService.class);
    private final MockMvc mockMvc = MockMvcBuilders
            .standaloneSetup(new AiController(geminiService, generationService, estimationService))
            .setControllerAdvice(new AiExceptionHandler()).build();
    private final JsonMapper jsonMapper = new JsonMapper();

    @Test
    void generateReturnsGeminiText() throws Exception {
        when(geminiService.generateResponse("Create a study group story")).thenReturn("Generated text");
        mockMvc.perform(post("/api/ai/generate").contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(Map.of("prompt", "Create a study group story"))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.response").value("Generated text"));
    }

    @Test
    void legacyEndpointRejectsBlankPromptWithSafe400() throws Exception {
        mockMvc.perform(post("/api/ai/generate").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"prompt\":\"   \"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").exists());
        verifyNoInteractions(geminiService);
    }

    @Test
    void generateUserStoryReturnsAllStructuredFields() throws Exception {
        when(generationService.generateUserStory("Students need to join a study group.")).thenReturn(
                new GeneratedUserStoryResponse("Join a study group",
                        "As a student, I want to join a group so that I can collaborate.",
                        List.of("Given a group, when I join, then membership is saved.",
                                "Given membership, when I open my groups, then the group is shown."),
                        Priority.MEDIUM, 5, "Membership checks and approval add moderate complexity."));
        mockMvc.perform(post("/api/ai/user-stories").contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(Map.of("requirement", "Students need to join a study group."))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Join a study group"))
                .andExpect(jsonPath("$.userStory").exists())
                .andExpect(jsonPath("$.acceptanceCriteria.length()").value(2))
                .andExpect(jsonPath("$.priority").value("MEDIUM"))
                .andExpect(jsonPath("$.suggestedStoryPoints").value(5))
                .andExpect(jsonPath("$.estimationReason").exists());
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   "})
    void blankRequirementsNeverCallGemini(String requirement) throws Exception {
        mockMvc.perform(post("/api/ai/user-stories").contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(Map.of("requirement", requirement))))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").exists());
        verifyNoInteractions(generationService);
    }

    @Test
    void oversizedRequirementsNeverCallGemini() throws Exception {
        mockMvc.perform(post("/api/ai/user-stories").contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(Map.of("requirement", "x".repeat(2001)))))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(generationService);
    }

    @Test
    void invalidJsonIsReportedWithoutExceptionDetails() throws Exception {
        mockMvc.perform(post("/api/ai/user-stories").contentType(MediaType.APPLICATION_JSON).content("{broken"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("The request body must contain valid JSON with the required text fields."))
                .andExpect(jsonPath("$.trace").doesNotExist());
        verifyNoInteractions(generationService);
    }

    @Test
    void missingConfigurationHasActionableJsonError() throws Exception {
        when(generationService.generateUserStory(any())).thenThrow(new ResponseStatusException(
                HttpStatus.SERVICE_UNAVAILABLE, "AI generation is not configured. Set GEMINI_API_KEY on the backend."));
        mockMvc.perform(post("/api/ai/user-stories").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"requirement\":\"Create a study group\"}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.status").value(503))
                .andExpect(jsonPath("$.detail", containsString("not configured")));
    }

    @Test
    void estimateEndpointReturnsSuggestionWithoutSavingAStory() throws Exception {
        when(estimationService.estimate(any())).thenReturn(new StoryPointEstimateResponse(3, "Small isolated UI change."));
        mockMvc.perform(post("/api/ai/user-stories/estimate").contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(Map.of("title", "Rename button", "userStory", "", "acceptanceCriteria", List.of()))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.suggestedStoryPoints").value(3))
                .andExpect(jsonPath("$.estimationReason").value("Small isolated UI change."))
                .andExpect(jsonPath("$.id").doesNotExist());
        verifyNoInteractions(generationService);
    }

    @Test
    void estimateEndpointRejectsMissingTitleBeforeCallingGemini() throws Exception {
        mockMvc.perform(post("/api/ai/user-stories/estimate").contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(Map.of("title", "", "acceptanceCriteria", List.of()))))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(estimationService);
    }
}
