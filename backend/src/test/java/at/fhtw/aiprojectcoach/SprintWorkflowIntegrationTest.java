package at.fhtw.aiprojectcoach;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.ObjectMapper;

import java.time.LocalDate;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
class SprintWorkflowIntegrationTest {

    @Autowired
    private WebApplicationContext context;

    @Autowired
    private ObjectMapper objectMapper;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @Test
    void persistsSprintPlanningEstimationEditingAndCompletionAcrossRequests() throws Exception {
        MvcResult projectResult = mockMvc.perform(post("/api/projects")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Workflow integration project","description":"Sprint workflow test"}"""))
                .andExpect(status().isCreated())
                .andReturn();
        long projectId = objectMapper.readTree(projectResult.getResponse().getContentAsString())
                .get("id").asLong();

        LocalDate start = LocalDate.now();
        LocalDate end = start.plusDays(14);
        MvcResult sprintResult = mockMvc.perform(post("/api/projects/{projectId}/sprints", projectId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Integration Sprint","goal":"Verify complete workflow",
                                 "startDate":"%s","endDate":"%s"}""".formatted(start, end)))
                .andExpect(status().isCreated())
                .andReturn();
        long sprintId = objectMapper.readTree(sprintResult.getResponse().getContentAsString())
                .get("id").asLong();

        MvcResult storyResult = mockMvc.perform(post("/api/projects/{projectId}/user-stories", projectId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Original story","description":"Original description",
                                 "acceptanceCriteria":"Original criterion","priority":"MEDIUM",
                                 "storyPoints":3}"""))
                .andExpect(status().isCreated())
                .andReturn();
        long storyId = objectMapper.readTree(storyResult.getResponse().getContentAsString())
                .get("id").asLong();

        mockMvc.perform(put("/api/sprints/{sprintId}/user-stories/{storyId}", sprintId, storyId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sprintId").value(sprintId));

        mockMvc.perform(patch("/api/user-stories/{storyId}/story-points", storyId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"storyPoints\":8}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.storyPoints").value(8));

        mockMvc.perform(put("/api/user-stories/{storyId}", storyId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Edited story","description":"Edited description",
                                 "acceptanceCriteria":"Edited criterion","priority":"HIGH",
                                 "storyPoints":8,"status":"IN_PROGRESS"}"""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Edited story"))
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"));

        mockMvc.perform(patch("/api/user-stories/{storyId}/status", storyId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"DONE\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DONE"));

        mockMvc.perform(get("/api/sprints/{sprintId}/user-stories", sprintId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].title").value("Edited story"))
                .andExpect(jsonPath("$[0].storyPoints").value(8))
                .andExpect(jsonPath("$[0].status").value("DONE"))
                .andExpect(jsonPath("$[0].sprintId").value(sprintId));

        mockMvc.perform(get("/api/sprints/{sprintId}/statistics", sprintId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalStories").value(1))
                .andExpect(jsonPath("$.completedStories").value(1))
                .andExpect(jsonPath("$.plannedStoryPoints").value(8))
                .andExpect(jsonPath("$.completedStoryPoints").value(8));
    }
}
