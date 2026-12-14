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
import tools.jackson.databind.json.JsonMapper;

import java.util.Map;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
class AiSprintCoachIntegrationTest {
    @Autowired WebApplicationContext context;
    @Autowired JsonMapper json;
    @MockitoBean GeminiClient gemini;
    MockMvc mvc;
    @BeforeEach void setUp() { mvc = MockMvcBuilders.webAppContextSetup(context).build(); }

    @Test void coachesActualSprintAndReturnsRetrospectiveWithoutChangingDatabase() throws Exception {
        long projectId = id(mvc.perform(post("/api/projects").contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Coach integration\"}")).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        long sprintId = id(mvc.perform(post("/api/projects/{id}/sprints", projectId).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Sprint 1\",\"goal\":\"Reserve labs\",\"startDate\":\"2026-12-01\",\"endDate\":\"2026-12-14\"}")).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        String path = "/api/ai/projects/{projectId}/sprints/{sprintId}";
        mvc.perform(post(path + "/coach", projectId, sprintId)).andExpect(status().isOk())
                .andExpect(jsonPath("$.source").value("INSUFFICIENT_DATA"));
        verifyNoInteractions(gemini);
        long storyId = id(mvc.perform(post("/api/projects/{id}/user-stories", projectId).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("title", "Book lab", "description", "Book a lab", "priority", "HIGH", "storyPoints", 5))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        mvc.perform(put("/api/sprints/{sprintId}/user-stories/{storyId}", sprintId, storyId)).andExpect(status().isOk());
        mvc.perform(post("/api/sprints/{id}/start", sprintId)).andExpect(status().isOk());
        when(gemini.generate(anyString(), anyMap())).thenReturn("""
                {"summary":"One story is planned and not yet complete.","risks":[],
                 "recommendations":[{"text":"Review the planned work.","evidenceKeys":["TOTAL_STORIES"]}]}
                """);
        mvc.perform(post(path + "/coach", projectId, sprintId)).andExpect(status().isOk())
                .andExpect(jsonPath("$.evidence.totalStories").value(1))
                .andExpect(jsonPath("$.evidence.plannedStoryPoints").value(5))
                .andExpect(jsonPath("$.evidence.completedStories").value(0))
                .andExpect(jsonPath("$.source").value("GEMINI"))
                .andExpect(jsonPath("$.retrospectiveQuestions").isEmpty())
                .andExpect(jsonPath("$.futureImprovements").isEmpty());
        mvc.perform(post(path + "/retrospective", projectId, sprintId)).andExpect(status().isConflict());
        mvc.perform(get("/api/user-stories/{id}", storyId)).andExpect(jsonPath("$.status").value("BACKLOG"))
                .andExpect(jsonPath("$.storyPoints").value(5)).andExpect(jsonPath("$.sprintId").value(sprintId));
        mvc.perform(post("/api/sprints/{id}/complete", sprintId)).andExpect(status().isOk());
        when(gemini.generate(anyString(), anyMap())).thenReturn("""
                {"summary":"One story remained unfinished.","risks":[],
                 "recommendations":[{"text":"Discuss the work that returned to the backlog.","evidenceKeys":["UNFINISHED_STORIES"]}],
                 "retrospectiveQuestions":["What went well?","What could improve?"],
                 "futureImprovements":[{"text":"Review sprint scope with the team.","evidenceKeys":["TOTAL_STORIES"]}]}
                """);
        mvc.perform(post(path + "/retrospective", projectId, sprintId)).andExpect(status().isOk())
                .andExpect(jsonPath("$.mode").value("RETROSPECTIVE"))
                .andExpect(jsonPath("$.evidence.unfinishedStories").value(1))
                .andExpect(jsonPath("$.evidence.omittedStoryDetails").value(1))
                .andExpect(jsonPath("$.retrospectiveQuestions.length()").value(2));
        mvc.perform(get("/api/sprints/{id}/outcome", sprintId)).andExpect(jsonPath("$.totalStories").value(1))
                .andExpect(jsonPath("$.status").value("COMPLETED"));
        verify(gemini, times(2)).generate(anyString(), anyMap());
    }
    private long id(String response) { return json.readTree(response).path("id").asLong(); }
}
