package at.fhtw.aiprojectcoach.service;

import at.fhtw.aiprojectcoach.dto.CreateUserStoryRequest;
import at.fhtw.aiprojectcoach.dto.UpdateUserStoryRequest;
import at.fhtw.aiprojectcoach.dto.UserStoryResponse;
import at.fhtw.aiprojectcoach.entity.Priority;
import at.fhtw.aiprojectcoach.entity.Project;
import at.fhtw.aiprojectcoach.entity.StoryStatus;
import at.fhtw.aiprojectcoach.exception.InvalidStatusTransitionException;
import at.fhtw.aiprojectcoach.entity.UserStory;
import at.fhtw.aiprojectcoach.exception.ResourceNotFoundException;
import at.fhtw.aiprojectcoach.repository.ProjectRepository;
import at.fhtw.aiprojectcoach.repository.UserStoryRepository;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class UserStoryServiceTest {

    private final UserStoryRepository userStoryRepository = Mockito.mock(UserStoryRepository.class);
    private final ProjectRepository projectRepository = Mockito.mock(ProjectRepository.class);
    private final UserStoryService userStoryService = new UserStoryService(userStoryRepository, projectRepository);

    private final Project project = new Project("Campus Connect", null);

    @Test
    void createUserStorySavesAllFields() {
        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));
        when(userStoryRepository.save(any(UserStory.class))).thenAnswer(invocation -> invocation.getArgument(0));

        UserStoryResponse response = userStoryService.createUserStory(1L, new CreateUserStoryRequest(
                "Join a study group",
                "As a student, I want to join a study group.",
                "Join request is sent to the owner",
                Priority.HIGH,
                3));

        assertEquals("Join a study group", response.title());
        assertEquals("As a student, I want to join a study group.", response.description());
        assertEquals("Join request is sent to the owner", response.acceptanceCriteria());
        assertEquals(Priority.HIGH, response.priority());
        assertEquals(3, response.storyPoints());
        assertEquals("BACKLOG", response.status());
    }

    @Test
    void createUserStoryThrowsWhenProjectMissing() {
        when(projectRepository.findById(99L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> userStoryService.createUserStory(99L,
                new CreateUserStoryRequest("Join a study group", null, null, Priority.LOW, 1)));
    }

    @Test
    void getUserStoriesForProjectReturnsStoriesOfThatProject() {
        when(projectRepository.existsById(1L)).thenReturn(true);
        when(userStoryRepository.findAllByProject_IdOrderByCreatedAtDesc(1L)).thenReturn(List.of(
                new UserStory("Story A", null, null, project),
                new UserStory("Story B", null, null, project)));

        List<UserStoryResponse> stories = userStoryService.getUserStoriesForProject(1L);

        assertEquals(2, stories.size());
        assertEquals("Story B", stories.get(1).title());
    }

    @Test
    void getUserStoriesForProjectThrowsWhenProjectMissing() {
        when(projectRepository.existsById(99L)).thenReturn(false);

        assertThrows(ResourceNotFoundException.class, () -> userStoryService.getUserStoriesForProject(99L));
    }

    @Test
    void getUserStoryByIdThrowsWhenMissing() {
        when(userStoryRepository.findById(99L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> userStoryService.getUserStoryById(99L));
    }

    @Test
void updateStoryPointsSuccessfully() {

    Project project = new Project("Test Project", null);

    UserStory userStory = new UserStory(
            "Login Feature",
            "Implement user login",
            "User can log in",
            project
    );

    userStory.setStoryPoints(5);

    when(userStoryRepository.findById(1L))
            .thenReturn(Optional.of(userStory));

    when(userStoryRepository.save(any(UserStory.class)))
            .thenAnswer(invocation -> invocation.getArgument(0));

    UserStoryResponse response =
            userStoryService.updateStoryPoints(1L, 8);

    assertEquals(8, response.storyPoints());
    assertEquals(8, userStory.getStoryPoints());
}

    @Test
    void updateUserStoryPersistsEditableFieldsAndStatus() {
        UserStory story = new UserStory("Old title", "Old description", "Old criterion", project);
        story.setPriority(Priority.LOW);
        story.setStoryPoints(2);
        when(userStoryRepository.findById(7L)).thenReturn(Optional.of(story));
        when(userStoryRepository.save(any(UserStory.class))).thenAnswer(invocation -> invocation.getArgument(0));

        UserStoryResponse updated = userStoryService.updateUserStory(7L, new UpdateUserStoryRequest(
                "  New title  ", "New description", "New criterion",
                Priority.HIGH, 8, "IN_PROGRESS"));

        assertEquals("New title", updated.title());
        assertEquals("New description", updated.description());
        assertEquals("New criterion", updated.acceptanceCriteria());
        assertEquals(Priority.HIGH, updated.priority());
        assertEquals(8, updated.storyPoints());
        assertEquals("IN_PROGRESS", updated.status());
    }

    @Test
    void updateStatusPersistsStatus() {
        UserStory story = new UserStory("Story", null, null, project);
        story.setStatus("REVIEW");
        when(userStoryRepository.findById(8L)).thenReturn(Optional.of(story));
        when(userStoryRepository.save(any(UserStory.class))).thenAnswer(invocation -> invocation.getArgument(0));

        UserStoryResponse updated = userStoryService.updateStatus(8L, "DONE");

        assertEquals("DONE", updated.status());
        assertEquals("DONE", story.getStatus());
    }

    @Test
    void updateStatusMovesForwardOneStepAtATime() {
        UserStory story = new UserStory("Story", null, null, project);
        when(userStoryRepository.findById(8L)).thenReturn(Optional.of(story));
        when(userStoryRepository.save(any(UserStory.class))).thenAnswer(invocation -> invocation.getArgument(0));

        assertEquals("IN_PROGRESS", userStoryService.updateStatus(8L, "IN_PROGRESS").status());
        assertEquals("REVIEW", userStoryService.updateStatus(8L, "REVIEW").status());
        assertEquals("DONE", userStoryService.updateStatus(8L, "DONE").status());
    }

    @Test
    void updateStatusRejectsSkippingAColumn() {
        UserStory story = new UserStory("Story", null, null, project);
        when(userStoryRepository.findById(8L)).thenReturn(Optional.of(story));

        InvalidStatusTransitionException exception = assertThrows(InvalidStatusTransitionException.class,
                () -> userStoryService.updateStatus(8L, "DONE"));

        assertEquals(StoryStatus.BACKLOG, exception.getFrom());
        assertEquals(StoryStatus.DONE, exception.getTo());
        assertEquals("BACKLOG", story.getStatus());
        verify(userStoryRepository, never()).save(any(UserStory.class));
    }

    @Test
    void updateStatusAllowsMovingBackToAnyEarlierColumn() {
        UserStory story = new UserStory("Story", null, null, project);
        story.setStatus("DONE");
        when(userStoryRepository.findById(8L)).thenReturn(Optional.of(story));
        when(userStoryRepository.save(any(UserStory.class))).thenAnswer(invocation -> invocation.getArgument(0));

        assertEquals("BACKLOG", userStoryService.updateStatus(8L, "BACKLOG").status());
    }

    @Test
    void updateStatusKeepingTheSameStatusIsAllowed() {
        UserStory story = new UserStory("Story", null, null, project);
        story.setStatus("REVIEW");
        when(userStoryRepository.findById(8L)).thenReturn(Optional.of(story));
        when(userStoryRepository.save(any(UserStory.class))).thenAnswer(invocation -> invocation.getArgument(0));

        assertEquals("REVIEW", userStoryService.updateStatus(8L, "REVIEW").status());
    }

    @Test
    void updateStatusRejectsUnknownStatus() {
        UserStory story = new UserStory("Story", null, null, project);
        when(userStoryRepository.findById(8L)).thenReturn(Optional.of(story));

        assertThrows(IllegalArgumentException.class, () -> userStoryService.updateStatus(8L, "FINISHED"));
        verify(userStoryRepository, never()).save(any(UserStory.class));
    }

    @Test
    void updateStatusTreatsLegacyCompletedAsDone() {
        UserStory story = new UserStory("Story", null, null, project);
        story.setStatus("COMPLETED");
        when(userStoryRepository.findById(8L)).thenReturn(Optional.of(story));
        when(userStoryRepository.save(any(UserStory.class))).thenAnswer(invocation -> invocation.getArgument(0));

        assertEquals("REVIEW", userStoryService.updateStatus(8L, "REVIEW").status());
    }

    @Test
    void updateStatusThrowsWhenStoryMissing() {
        when(userStoryRepository.findById(99L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> userStoryService.updateStatus(99L, "IN_PROGRESS"));
    }

    @Test
    void updateUserStoryAlsoEnforcesStatusTransitions() {
        UserStory story = new UserStory("Story", null, null, project);
        when(userStoryRepository.findById(7L)).thenReturn(Optional.of(story));

        assertThrows(InvalidStatusTransitionException.class, () -> userStoryService.updateUserStory(7L,
                new UpdateUserStoryRequest("Story", null, null, Priority.LOW, 1, "DONE")));
        verify(userStoryRepository, never()).save(any(UserStory.class));
    }

    @Test
    void updateStoryPointsRejectsNegativeValues() {
        assertThrows(IllegalArgumentException.class, () -> userStoryService.updateStoryPoints(1L, -1));
        verify(userStoryRepository, never()).save(any(UserStory.class));
    }

    @Test
    void deleteUserStoryDeletesExistingStory() {
        UserStory story = new UserStory("Join a study group", null, null, project);
        when(userStoryRepository.findById(8L)).thenReturn(Optional.of(story));

        userStoryService.deleteUserStory(8L);

        verify(userStoryRepository).delete(story);
    }

    @Test
    void deleteUserStoryThrowsWhenMissing() {
        when(userStoryRepository.findById(99L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> userStoryService.deleteUserStory(99L));
        verify(userStoryRepository, never()).delete(any());
    }
}
