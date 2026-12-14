package at.fhtw.aiprojectcoach;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.ObjectMapper;

import java.time.LocalDate;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Runs the real application with the H2 test database: every request is saved and read back from the database.
@SpringBootTest
class SprintLifecycleAndDeletionIntegrationTest {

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
    void sprintCanBeStartedAndCompletedAndItsOutcomeStaysAvailable() throws Exception {
        long projectId = createProject("Lifecycle project");
        long sprintId = createSprint(projectId, "Sprint 1");
        long doneStory = createStory(projectId, "Finished story", 5);
        long openStory = createStory(projectId, "Unfinished story", 3);
        assign(sprintId, doneStory);
        assign(sprintId, openStory);
        for (String status : new String[]{"IN_PROGRESS", "REVIEW", "DONE"}) {
            setStatus(doneStory, status);
        }

        // PLANNED -> ACTIVE
        mockMvc.perform(post("/api/sprints/{id}/start", sprintId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andExpect(jsonPath("$.startedAt").isNotEmpty());
        // Only one active sprint per project
        long nextSprintId = createSprint(projectId, "Sprint 2");
        mockMvc.perform(post("/api/sprints/{id}/start", nextSprintId))
                .andExpect(status().isConflict());

        // ACTIVE -> COMPLETED
        mockMvc.perform(post("/api/sprints/{id}/complete", sprintId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.completedAt").isNotEmpty());
        mockMvc.perform(post("/api/sprints/{id}/complete", sprintId))
                .andExpect(status().isConflict());

        // Status is persisted
        mockMvc.perform(get("/api/sprints/{id}", sprintId))
                .andExpect(jsonPath("$.status").value("COMPLETED"));
        // Unfinished story is back in the backlog, finished story stays in the sprint
        mockMvc.perform(get("/api/user-stories/{id}", openStory))
                .andExpect(jsonPath("$.sprintId").isEmpty())
                .andExpect(jsonPath("$.status").value("BACKLOG"));
        mockMvc.perform(get("/api/user-stories/{id}", doneStory))
                .andExpect(jsonPath("$.sprintId").value(sprintId));
        // Outcome and statistics keep the numbers from the moment of completion
        mockMvc.perform(get("/api/sprints/{id}/outcome", sprintId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalStories").value(2))
                .andExpect(jsonPath("$.completedStories").value(1))
                .andExpect(jsonPath("$.unfinishedStories").value(1))
                .andExpect(jsonPath("$.plannedStoryPoints").value(8))
                .andExpect(jsonPath("$.completedStoryPoints").value(5))
                .andExpect(jsonPath("$.completionRate").value(63))
                .andExpect(jsonPath("$.stories.length()").value(1));
        mockMvc.perform(get("/api/sprints/{id}/statistics", sprintId))
                .andExpect(jsonPath("$.totalStories").value(2))
                .andExpect(jsonPath("$.remainingStories").value(1));
        // Completed sprint is closed for changes
        mockMvc.perform(put("/api/sprints/{sprintId}/user-stories/{storyId}", sprintId, openStory))
                .andExpect(status().isConflict());

        // The next sprint can start now and take over the unfinished story
        mockMvc.perform(post("/api/sprints/{id}/start", nextSprintId))
                .andExpect(status().isOk());
        assign(nextSprintId, openStory);

        // Completed sprints are still listed for review
        mockMvc.perform(get("/api/projects/{id}/sprints", projectId))
                .andExpect(jsonPath("$[0].status").value("COMPLETED"))
                .andExpect(jsonPath("$[1].status").value("ACTIVE"));
    }

    @Test
    void projectCanBeEditedAndUserStoryDeleted() throws Exception {
        long projectId = createProject("Old name");
        long sprintId = createSprint(projectId, "Sprint 1");
        long storyId = createStory(projectId, "Story to delete", 3);
        assign(sprintId, storyId);

        mockMvc.perform(put("/api/projects/{id}", projectId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"New name","description":"New description"}"""))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/projects/{id}", projectId))
                .andExpect(jsonPath("$.name").value("New name"))
                .andExpect(jsonPath("$.description").value("New description"));

        mockMvc.perform(delete("/api/user-stories/{id}", storyId))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/user-stories/{id}", storyId))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/sprints/{id}/user-stories", sprintId))
                .andExpect(jsonPath("$.length()").value(0));
        mockMvc.perform(delete("/api/user-stories/{id}", storyId))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("User story with id " + storyId + " not found"));
    }

    @Test
    void deletingAProjectAlsoDeletesItsSprintsStoriesAndMembers() throws Exception {
        long projectId = createProject("Project to delete");
        long otherProjectId = createProject("Project to keep");
        long sprintId = createSprint(projectId, "Sprint 1");
        long storyId = createStory(projectId, "Story", 2);
        long otherStoryId = createStory(otherProjectId, "Other story", 2);
        assign(sprintId, storyId);
        long memberId = id(mockMvc.perform(post("/api/projects/{id}/members", projectId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Anna"}"""))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString());
        mockMvc.perform(put("/api/user-stories/{storyId}/assignee/{memberId}", storyId, memberId))
                .andExpect(status().isNoContent());

        mockMvc.perform(delete("/api/projects/{id}", projectId))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/projects/{id}", projectId)).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/sprints/{id}", sprintId)).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/user-stories/{id}", storyId)).andExpect(status().isNotFound());
        // Other projects are not touched
        mockMvc.perform(get("/api/user-stories/{id}", otherStoryId)).andExpect(status().isOk());
        mockMvc.perform(delete("/api/projects/{id}", projectId)).andExpect(status().isNotFound());
    }

    // ---- helpers ----

    private long createProject(String name) throws Exception {
        return id(mockMvc.perform(post("/api/projects")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"%s","description":"Integration test"}""".formatted(name)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString());
    }

    private long createSprint(long projectId, String name) throws Exception {
        LocalDate start = LocalDate.now();
        return id(mockMvc.perform(post("/api/projects/{id}/sprints", projectId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"%s","startDate":"%s","endDate":"%s"}"""
                                .formatted(name, start, start.plusDays(14))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PLANNED"))
                .andReturn().getResponse().getContentAsString());
    }

    private long createStory(long projectId, String title, int points) throws Exception {
        return id(mockMvc.perform(post("/api/projects/{id}/user-stories", projectId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"%s","priority":"MEDIUM","storyPoints":%d}""".formatted(title, points)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString());
    }

    private void assign(long sprintId, long storyId) throws Exception {
        mockMvc.perform(put("/api/sprints/{sprintId}/user-stories/{storyId}", sprintId, storyId))
                .andExpect(status().isOk());
    }

    private void setStatus(long storyId, String status) throws Exception {
        mockMvc.perform(patch("/api/user-stories/{id}/status", storyId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status":"%s"}""".formatted(status)))
                .andExpect(status().isOk());
    }

    private long id(String json) {
        return objectMapper.readTree(json).get("id").asLong();
    }
}
