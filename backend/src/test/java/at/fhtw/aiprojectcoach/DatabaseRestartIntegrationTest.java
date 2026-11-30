package at.fhtw.aiprojectcoach;

import at.fhtw.aiprojectcoach.dto.CreateProjectRequest;
import at.fhtw.aiprojectcoach.dto.CreateSprintRequest;
import at.fhtw.aiprojectcoach.dto.CreateUserStoryRequest;
import at.fhtw.aiprojectcoach.dto.UserStoryResponse;
import at.fhtw.aiprojectcoach.entity.Priority;
import at.fhtw.aiprojectcoach.service.ProjectService;
import at.fhtw.aiprojectcoach.service.SprintService;
import at.fhtw.aiprojectcoach.service.UserStoryService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

import java.nio.file.Path;
import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

/** Closes the entire application/JPA context, then reconnects to the same persisted database. */
class DatabaseRestartIntegrationTest {

    @TempDir
    Path databaseDirectory;

    @Test
    void savedProjectStoryAndSprintSurviveACompleteApplicationContextRestart() {
        String postgresUrl = System.getenv("TEST_DATABASE_URL");
        boolean postgres = postgresUrl != null && !postgresUrl.isBlank();
        String url = postgres ? postgresUrl
                : "jdbc:h2:file:" + databaseDirectory.resolve("projectcoach")
                + ";MODE=PostgreSQL;DB_CLOSE_ON_EXIT=FALSE";
        String[] configuration = {
                "--spring.datasource.url=" + url,
                "--spring.datasource.username=" + (postgres ? environment("TEST_DATABASE_USERNAME", "projectcoach") : "sa"),
                "--spring.datasource.password=" + (postgres ? environment("TEST_DATABASE_PASSWORD", "projectcoach") : ""),
                "--spring.datasource.driver-class-name=" + (postgres ? "org.postgresql.Driver" : "org.h2.Driver"),
                // update preserves records while both fresh contexts use the production persistence policy.
                "--spring.jpa.hibernate.ddl-auto=update",
                "--spring.jpa.open-in-view=false",
                // Core persistence must also start and work when AI has not been configured yet.
                "--gemini.api.key=",
                "--spring.main.banner-mode=off",
                "--logging.level.root=WARN"
        };
        long projectId;
        long storyId;
        long sprintId;

        try (ConfigurableApplicationContext first = startApplication(configuration)) {
            projectId = first.getBean(ProjectService.class)
                    .createProject(new CreateProjectRequest("Restart persistence project", "Must survive a restart")).id();
            var stories = first.getBean(UserStoryService.class);
            storyId = stories.createUserStory(projectId, new CreateUserStoryRequest(
                    "Reviewed AI story", "As a student, I want a saved backlog so that planning survives a restart.",
                    "Given a saved story, when the app restarts, then the story remains available.",
                    Priority.HIGH, 8)).id();
            var sprints = first.getBean(SprintService.class);
            sprintId = sprints.createSprint(projectId, new CreateSprintRequest(
                    "Restart sprint", "Keep the planning state", LocalDate.now(), LocalDate.now().plusDays(14))).id();
            sprints.assignUserStory(sprintId, storyId);
            // Status workflow allows only one step forward at a time
            stories.updateStatus(storyId, "IN_PROGRESS");
            stories.updateStatus(storyId, "REVIEW");
            stories.updateStatus(storyId, "DONE");
        }

        // A new Spring context also means new connection pool, EntityManagerFactory, services and repositories.
        try (ConfigurableApplicationContext restarted = startApplication(configuration)) {
            assertEquals("Restart persistence project", restarted.getBean(ProjectService.class)
                    .getProjectById(projectId).name());
            UserStoryResponse story = restarted.getBean(UserStoryService.class).getUserStoryById(storyId);
            assertEquals(projectId, story.projectId());
            assertEquals(sprintId, story.sprintId());
            assertEquals("Reviewed AI story", story.title());
            assertEquals("As a student, I want a saved backlog so that planning survives a restart.", story.description());
            assertEquals("Given a saved story, when the app restarts, then the story remains available.", story.acceptanceCriteria());
            assertEquals(Priority.HIGH, story.priority());
            assertEquals(8, story.storyPoints());
            assertEquals("DONE", story.status());
            assertNotNull(story.createdAt());
            var sprints = restarted.getBean(SprintService.class);
            assertEquals(storyId, sprints.getUserStoriesForSprint(sprintId).getFirst().id());
            var statistics = sprints.getSprintStatistics(sprintId);
            assertEquals(1, statistics.totalStories());
            assertEquals(1, statistics.completedStories());
            assertEquals(8, statistics.plannedStoryPoints());
            assertEquals(8, statistics.completedStoryPoints());
        }
    }

    private static ConfigurableApplicationContext startApplication(String[] configuration) {
        return new SpringApplicationBuilder(AiProjectCoachApplication.class)
                .web(WebApplicationType.NONE).run(configuration);
    }

    private static String environment(String name, String fallback) {
        String value = System.getenv(name);
        return value == null ? fallback : value;
    }
}
