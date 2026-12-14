package at.fhtw.aiprojectcoach;

import at.fhtw.aiprojectcoach.service.GeminiClient;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
class AiStoryRefinementIntegrationTest {
    @Autowired WebApplicationContext context;
    @Autowired JsonMapper json;
    @MockitoBean GeminiClient gemini;
    MockMvc mvc;
    @BeforeEach void setUp() { mvc = MockMvcBuilders.webAppContextSetup(context).build(); }

    @Test
    void previewIsReadOnlyAndContentSavePreservesMetadataAndRejectsStaleDrafts() throws Exception {
        long projectId = createProject("Refinement project");
        long otherId = createProject("Other refinement project");
        JsonNode story = read(mvc.perform(post("/api/projects/{id}/user-stories", projectId)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of(
                        "title", "Book lab", "description", "Book a lab", "priority", "HIGH", "storyPoints", 8))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        long storyId = story.path("id").asLong();
        when(gemini.generate(anyString(), anyMap())).thenReturn("""
                {"title":"Reserve a lab","userStory":"As a student, I want to reserve a lab so that I can experiment.",
                 "acceptanceCriteria":["Given availability, when selected, then reserve.","Given a conflict, when selected, then refuse."],
                 "improvementReason":"Clarifies the goal and makes criteria testable."}
                """);
        String previewUrl = "/api/ai/projects/{projectId}/user-stories/{storyId}/refine";
        mvc.perform(post(previewUrl, otherId, storyId).contentType(MediaType.APPLICATION_JSON)
                .content("{\"mode\":\"STORY\"}")).andExpect(status().isNotFound());
        verifyNoInteractions(gemini);
        JsonNode preview = read(mvc.perform(post(previewUrl, projectId, storyId).contentType(MediaType.APPLICATION_JSON)
                .content("{\"mode\":\"STORY\"}")).andExpect(status().isOk())
                .andExpect(jsonPath("$.proposal.title").value("Reserve a lab")).andReturn().getResponse().getContentAsString());
        mvc.perform(get("/api/user-stories/{id}", storyId)).andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Book lab"));
        // Metadata can change after the preview; the content-only PATCH must keep it.
        mvc.perform(patch("/api/user-stories/{id}/story-points", storyId).contentType(MediaType.APPLICATION_JSON)
                .content("{\"storyPoints\":13}")).andExpect(status().isOk());
        String payload = json.writeValueAsString(Map.of("mode", "STORY", "original", preview.path("original"), "reviewed", preview.path("proposal")));
        String saveUrl = "/api/projects/{projectId}/user-stories/{storyId}/content";
        mvc.perform(patch(saveUrl, projectId, storyId).contentType(MediaType.APPLICATION_JSON).content(payload))
                .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(storyId))
                .andExpect(jsonPath("$.title").value("Reserve a lab"))
                .andExpect(jsonPath("$.priority").value("HIGH")).andExpect(jsonPath("$.storyPoints").value(13));
        mvc.perform(patch(saveUrl, projectId, storyId).contentType(MediaType.APPLICATION_JSON).content(payload))
                .andExpect(status().isConflict());
        mvc.perform(get("/api/user-stories/{id}", storyId)).andExpect(jsonPath("$.title").value("Reserve a lab"));
        verify(gemini, times(1)).generate(anyString(), anyMap());
    }

    @Test
    void criteriaOnlyCannotChangeTitleAndInvalidProviderOutputIsRejected() throws Exception {
        long projectId = createProject("Criteria refinement project");
        JsonNode story = read(mvc.perform(post("/api/projects/{id}/user-stories", projectId)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of(
                        "title", "Book lab", "description", "Book a lab", "priority", "MEDIUM"))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        long storyId = story.path("id").asLong();
        String url = "/api/ai/projects/{projectId}/user-stories/{storyId}/refine";
        when(gemini.generate(anyString(), anyMap())).thenReturn("""
                {"acceptanceCriteria":["Given availability, when selected, then reserve.","Given a conflict, when selected, then refuse."],
                 "improvementReason":"Adds observable outcomes."}
                """);
        JsonNode preview = read(mvc.perform(post(url, projectId, storyId).contentType(MediaType.APPLICATION_JSON)
                .content("{\"mode\":\"CRITERIA\"}")).andExpect(status().isOk())
                .andExpect(jsonPath("$.proposal.title").value("Book lab")).andReturn().getResponse().getContentAsString());
        String saveUrl = "/api/projects/{projectId}/user-stories/{storyId}/content";
        String bad = json.writeValueAsString(Map.of("mode", "CRITERIA", "original", preview.path("original"),
                "reviewed", Map.of("title", "Wrong title", "description", "Book a lab", "acceptanceCriteria", "New criterion")));
        mvc.perform(patch(saveUrl, projectId, storyId).contentType(MediaType.APPLICATION_JSON).content(bad))
                .andExpect(status().isBadRequest());
        String good = json.writeValueAsString(Map.of("mode", "CRITERIA", "original", preview.path("original"), "reviewed", preview.path("proposal")));
        mvc.perform(patch(saveUrl, projectId, storyId).contentType(MediaType.APPLICATION_JSON).content(good))
                .andExpect(status().isOk()).andExpect(jsonPath("$.title").value("Book lab"))
                .andExpect(jsonPath("$.description").value("Book a lab"));
        when(gemini.generate(anyString(), anyMap())).thenReturn("{\"acceptanceCriteria\":[1],\"improvementReason\":\"x\"}");
        mvc.perform(post(url, projectId, storyId).contentType(MediaType.APPLICATION_JSON).content("{\"mode\":\"CRITERIA\"}"))
                .andExpect(status().isBadGateway());
    }
    private long createProject(String name) throws Exception {
        return read(mvc.perform(post("/api/projects").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("name", name))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString()).path("id").asLong();
    }
    private JsonNode read(String body) { return json.readTree(body); }
}
