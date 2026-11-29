package at.fhtw.aiprojectcoach;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicReference;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Real HTTP provider boundary and application persistence; only Gemini's response is a fixture. */
@SpringBootTest(properties = {
        "gemini.api.key=integration-test-key",
        "gemini.api.model=integration-model"
})
class AiStoryWorkflowIntegrationTest {

    private static final ObjectMapper PROVIDER_JSON = new ObjectMapper();
    private static final AtomicReference<String> PROVIDER_REPLY = new AtomicReference<>();
    private static final List<ProviderRequest> PROVIDER_REQUESTS = new CopyOnWriteArrayList<>();
    private static final HttpServer PROVIDER = startProvider();

    @Autowired
    private WebApplicationContext context;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    private MockMvc mockMvc;

    @DynamicPropertySource
    static void providerProperties(DynamicPropertyRegistry registry) {
        registry.add("gemini.api.base-url",
                () -> "http://127.0.0.1:" + PROVIDER.getAddress().getPort() + "/v1beta");
    }

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.webAppContextSetup(context).build();
        PROVIDER_REQUESTS.clear();
    }

    @AfterAll
    static void stopProvider() {
        PROVIDER.stop(0);
    }

    @Test
    void generatesReviewsSavesEstimatesAndTracksAStoryAcrossRealDatabaseRequests() throws Exception {
        long projectId = createProject("AI workflow project");
        long otherProjectId = createProject("Separate project");
        String requirement = "Students can request study group access after the owner approves them.";
        List<String> criteria = List.of(
                "Given a public group, when a student requests access, then the owner receives the request.",
                "Given a pending request, when the owner approves it, then the student can view private posts.");
        Map<String, Object> generatedStory = Map.of(
                "title", "Request study group access",
                "userStory", "As a student, I want to request study group access so that I can collaborate with classmates.",
                "acceptanceCriteria", criteria,
                "priority", "MEDIUM",
                "suggestedStoryPoints", 8,
                "estimationReason", "The approval workflow crosses student and owner roles and needs permission checks.");
        replyWith(generatedStory);
        long storiesBeforeGeneration = storyCount();

        MvcResult generation = mockMvc.perform(post("/api/ai/user-stories")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("requirement", requirement))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value(generatedStory.get("title")))
                .andExpect(jsonPath("$.acceptanceCriteria", hasSize(2)))
                .andExpect(jsonPath("$.suggestedStoryPoints").value(8))
                .andExpect(jsonPath("$.estimationReason").value(generatedStory.get("estimationReason")))
                .andReturn();

        // Generating (or rejecting a draft in the UI) must not create a backlog record.
        assertEquals(storiesBeforeGeneration, storyCount());
        mockMvc.perform(get("/api/projects/{id}/user-stories", projectId))
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));
        assertEquals(1, PROVIDER_REQUESTS.size());
        ProviderRequest request = PROVIDER_REQUESTS.get(0);
        assertEquals("POST", request.method());
        assertEquals("/v1beta/models/integration-model:generateContent", request.path());
        assertEquals("integration-test-key", request.apiKey());
        assertTrue(request.body().contains(requirement));
        assertTrue(request.body().contains("responseJsonSchema"));
        assertTrue(request.body().contains("application/json"));

        Map<String, Object> draft = readJson(generation);
        String reviewedTitle = "Review access requests for study groups";
        String savedCriteria = String.join("\n", criteria);
        MvcResult accepted = mockMvc.perform(post("/api/projects/{id}/user-stories", projectId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of(
                                "title", reviewedTitle,
                                "description", draft.get("userStory"),
                                "acceptanceCriteria", savedCriteria,
                                "priority", "HIGH",
                                "storyPoints", 5))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.projectId").value(projectId))
                .andExpect(jsonPath("$.status").value("BACKLOG"))
                .andExpect(jsonPath("$.sprintId").value(nullValue()))
                .andReturn();
        long storyId = ((Number) readJson(accepted).get("id")).longValue();

        // These are separate requests and a direct database read, not an in-memory UI cache.
        mockMvc.perform(get("/api/user-stories/{id}", storyId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value(reviewedTitle))
                .andExpect(jsonPath("$.description").value(draft.get("userStory")))
                .andExpect(jsonPath("$.acceptanceCriteria").value(savedCriteria))
                .andExpect(jsonPath("$.priority").value("HIGH"))
                .andExpect(jsonPath("$.storyPoints").value(5));
        assertEquals(savedCriteria, jdbcTemplate.queryForObject(
                "select acceptance_criteria from user_stories where id = ?", String.class, storyId));
        mockMvc.perform(get("/api/projects/{id}/user-stories", projectId))
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id").value(storyId));
        mockMvc.perform(get("/api/projects/{id}/user-stories", otherProjectId))
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(0)));

        replyWith(Map.of("suggestedStoryPoints", 13,
                "estimationReason", "Permission and approval paths require integration testing across both roles."));
        mockMvc.perform(post("/api/ai/user-stories/estimate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("title", reviewedTitle,
                                "userStory", draft.get("userStory"), "acceptanceCriteria", criteria))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.suggestedStoryPoints").value(13));
        // AI suggestions require an explicit user action before changing a persisted estimate.
        mockMvc.perform(get("/api/user-stories/{id}", storyId))
                .andExpect(status().isOk()).andExpect(jsonPath("$.storyPoints").value(5));
        mockMvc.perform(patch("/api/user-stories/{id}/story-points", storyId)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"storyPoints\":13}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.storyPoints").value(13));

        long sprintId = createSprint(projectId, "AI workflow sprint");
        long otherSprintId = createSprint(otherProjectId, "Other project's sprint");
        mockMvc.perform(put("/api/sprints/{sprintId}/user-stories/{storyId}", otherSprintId, storyId))
                .andExpect(status().isBadRequest());
        mockMvc.perform(put("/api/sprints/{sprintId}/user-stories/{storyId}", sprintId, storyId))
                .andExpect(status().isOk()).andExpect(jsonPath("$.sprintId").value(sprintId));
        for (String state : List.of("IN_PROGRESS", "REVIEW", "DONE")) {
            mockMvc.perform(patch("/api/user-stories/{id}/status", storyId)
                            .contentType(MediaType.APPLICATION_JSON).content(json(Map.of("status", state))))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.status").value(state));
        }
        mockMvc.perform(get("/api/sprints/{id}/user-stories", sprintId))
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].status").value("DONE"))
                .andExpect(jsonPath("$[0].storyPoints").value(13));
        mockMvc.perform(get("/api/sprints/{id}/statistics", sprintId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalStories").value(1))
                .andExpect(jsonPath("$.completedStories").value(1))
                .andExpect(jsonPath("$.remainingStories").value(0))
                .andExpect(jsonPath("$.plannedStoryPoints").value(13))
                .andExpect(jsonPath("$.completedStoryPoints").value(13));

        mockMvc.perform(delete("/api/sprints/{sprintId}/user-stories/{storyId}", sprintId, storyId))
                .andExpect(status().isOk()).andExpect(jsonPath("$.sprintId").value(nullValue()));
        mockMvc.perform(get("/api/sprints/{id}/statistics", sprintId))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalStories").value(0))
                .andExpect(jsonPath("$.plannedStoryPoints").value(0));
        mockMvc.perform(get("/api/user-stories/{id}", storyId))
                .andExpect(status().isOk()).andExpect(jsonPath("$.projectId").value(projectId))
                .andExpect(jsonPath("$.storyPoints").value(13));
    }

    private long createProject(String name) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/projects")
                        .contentType(MediaType.APPLICATION_JSON).content(json(Map.of("name", name))))
                .andExpect(status().isCreated()).andReturn();
        return ((Number) readJson(result).get("id")).longValue();
    }

    private long createSprint(long projectId, String name) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/projects/{id}/sprints", projectId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(Map.of("name", name, "goal", "Verify persisted workflow",
                                "startDate", LocalDate.now().toString(),
                                "endDate", LocalDate.now().plusDays(14).toString()))))
                .andExpect(status().isCreated()).andReturn();
        return ((Number) readJson(result).get("id")).longValue();
    }

    private long storyCount() {
        return jdbcTemplate.queryForObject("select count(*) from user_stories", Long.class);
    }

    private String json(Object value) {
        return objectMapper.writeValueAsString(value);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> readJson(MvcResult result) throws Exception {
        return objectMapper.readValue(result.getResponse().getContentAsString(), Map.class);
    }

    private static void replyWith(Map<String, Object> payload) {
        PROVIDER_REPLY.set(PROVIDER_JSON.writeValueAsString(Map.of("candidates", List.of(Map.of(
                "finishReason", "STOP", "content", Map.of("parts", List.of(Map.of(
                        "text", PROVIDER_JSON.writeValueAsString(payload)))))))));
    }

    private static HttpServer startProvider() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/v1beta/models/", exchange -> {
                String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                PROVIDER_REQUESTS.add(new ProviderRequest(exchange.getRequestMethod(),
                        exchange.getRequestURI().getPath(),
                        exchange.getRequestHeaders().getFirst("x-goog-api-key"), body));
                byte[] response = PROVIDER_REPLY.get().getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, response.length);
                try (var output = exchange.getResponseBody()) {
                    output.write(response);
                }
            });
            server.start();
            return server;
        } catch (IOException exception) {
            throw new ExceptionInInitializerError(exception);
        }
    }

    private record ProviderRequest(String method, String path, String apiKey, String body) {}
}
