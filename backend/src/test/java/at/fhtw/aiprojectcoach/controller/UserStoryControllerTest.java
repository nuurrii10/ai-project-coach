package at.fhtw.aiprojectcoach.controller;

import at.fhtw.aiprojectcoach.dto.CreateUserStoryRequest;
import at.fhtw.aiprojectcoach.dto.UpdateUserStoryRequest;
import at.fhtw.aiprojectcoach.dto.UserStoryResponse;
import at.fhtw.aiprojectcoach.entity.Priority;
import at.fhtw.aiprojectcoach.entity.StoryStatus;
import at.fhtw.aiprojectcoach.exception.ApiExceptionHandler;
import at.fhtw.aiprojectcoach.exception.InvalidStatusTransitionException;
import at.fhtw.aiprojectcoach.exception.ResourceNotFoundException;
import at.fhtw.aiprojectcoach.service.UserStoryService;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.ObjectMapper;

import java.time.LocalDateTime;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class UserStoryControllerTest {

    private final UserStoryService userStoryService = Mockito.mock(UserStoryService.class);
    private final MockMvc mockMvc = MockMvcBuilders.standaloneSetup(new UserStoryController(userStoryService))
            .setControllerAdvice(new ApiExceptionHandler())
            .build();
    private final ObjectMapper objectMapper = new ObjectMapper();

    private final CreateUserStoryRequest validRequest = new CreateUserStoryRequest(
            "Join a study group", "As a student, I want to join a study group.", null, Priority.MEDIUM, 5);

    private final UserStoryResponse joinGroupStory = new UserStoryResponse(
            10L, 1L, null, "Join a study group", "As a student, I want to join a study group.", null,
            Priority.MEDIUM, 5, "BACKLOG", LocalDateTime.now());

    @Test
    void createUserStoryReturnsCreatedStory() throws Exception {
        when(userStoryService.createUserStory(eq(1L), any(CreateUserStoryRequest.class))).thenReturn(joinGroupStory);

        mockMvc.perform(post("/api/projects/1/user-stories")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validRequest)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(10))
                .andExpect(jsonPath("$.projectId").value(1))
                .andExpect(jsonPath("$.status").value("BACKLOG"));
    }

    @Test
    void createUserStoryRejectsBlankTitle() throws Exception {
        mockMvc.perform(post("/api/projects/1/user-stories")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new CreateUserStoryRequest(" ", null, null, Priority.LOW, 3))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void createUserStoryRejectsTooLongTitle() throws Exception {
        mockMvc.perform(post("/api/projects/1/user-stories")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new CreateUserStoryRequest("a".repeat(201), null, null, Priority.LOW, 3))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void createUserStoryReturns404WhenProjectMissing() throws Exception {
        when(userStoryService.createUserStory(eq(99L), any(CreateUserStoryRequest.class)))
                .thenThrow(new ResourceNotFoundException("Project with id 99 not found"));

        mockMvc.perform(post("/api/projects/99/user-stories")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validRequest)))
                .andExpect(status().isNotFound());
    }

    @Test
    void getUserStoriesForProjectReturnsList() throws Exception {
        when(userStoryService.getUserStoriesForProject(1L)).thenReturn(List.of(joinGroupStory));

        mockMvc.perform(get("/api/projects/1/user-stories"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].title").value("Join a study group"));
    }

    @Test
    void getUserStoryByIdReturnsStory() throws Exception {
        when(userStoryService.getUserStoryById(10L)).thenReturn(joinGroupStory);

        mockMvc.perform(get("/api/user-stories/10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.priority").value("MEDIUM"));
    }

    @Test
    void updateUserStoryReturnsUpdatedFields() throws Exception {
        UpdateUserStoryRequest request = new UpdateUserStoryRequest(
                "Updated title", "Updated description", "Updated criterion",
                Priority.HIGH, 8, "IN_PROGRESS");
        UserStoryResponse updated = new UserStoryResponse(
                10L, 1L, null, "Updated title", "Updated description", "Updated criterion",
                Priority.HIGH, 8, "IN_PROGRESS", LocalDateTime.now());
        when(userStoryService.updateUserStory(10L, request)).thenReturn(updated);

        mockMvc.perform(put("/api/user-stories/10")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Updated title"))
                .andExpect(jsonPath("$.storyPoints").value(8))
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"));
    }

    @Test
    void updateUserStoryRejectsInvalidStatus() throws Exception {
        mockMvc.perform(put("/api/user-stories/10")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Title","description":"Description","acceptanceCriteria":"Criterion",
                                 "priority":"MEDIUM","storyPoints":3,"status":"UNKNOWN"}"""))
                .andExpect(status().isBadRequest());
    }

    @Test
    void updateStatusReturnsUpdatedStory() throws Exception {
        when(userStoryService.updateStatus(10L, "DONE"))
                .thenReturn(new UserStoryResponse(
                        10L, 1L, null, "Join a study group", null, null,
                        Priority.MEDIUM, 5, "DONE", LocalDateTime.now()));

        mockMvc.perform(patch("/api/user-stories/10/status")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"DONE\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DONE"));
    }

    @Test
    void updateStatusResponseListsAllowedNextStatuses() throws Exception {
        when(userStoryService.updateStatus(10L, "IN_PROGRESS"))
                .thenReturn(new UserStoryResponse(
                        10L, 1L, null, "Join a study group", null, null,
                        Priority.MEDIUM, 5, "IN_PROGRESS", LocalDateTime.now()));

        mockMvc.perform(patch("/api/user-stories/10/status")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"IN_PROGRESS\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.allowedStatuses.length()").value(3))
                .andExpect(jsonPath("$.allowedStatuses[2]").value("REVIEW"));
    }

    @Test
    void updateStatusRejectsUnknownStatusWithFieldError() throws Exception {
        mockMvc.perform(patch("/api/user-stories/10/status")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"FINISHED\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.title").value("Validation failed"))
                .andExpect(jsonPath("$.errors.status")
                        .value("Status must be one of BACKLOG, IN_PROGRESS, REVIEW, DONE"));
        verify(userStoryService, never()).updateStatus(any(), any());
    }

    @Test
    void updateStatusRejectsMissingStatus() throws Exception {
        mockMvc.perform(patch("/api/user-stories/10/status")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.status").value("Status must be set"));
    }

    @Test
    void updateStatusRejectsMalformedJson() throws Exception {
        mockMvc.perform(patch("/api/user-stories/10/status")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.title").value("Malformed request"));
    }

    @Test
    void updateStatusReturns409ForForbiddenTransition() throws Exception {
        when(userStoryService.updateStatus(10L, "DONE"))
                .thenThrow(new InvalidStatusTransitionException(StoryStatus.BACKLOG, StoryStatus.DONE));

        mockMvc.perform(patch("/api/user-stories/10/status")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"DONE\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.title").value("Status change not allowed"))
                .andExpect(jsonPath("$.currentStatus").value("BACKLOG"))
                .andExpect(jsonPath("$.requestedStatus").value("DONE"))
                .andExpect(jsonPath("$.allowedStatuses[1]").value("IN_PROGRESS"));
    }

    @Test
    void updateStatusReturns404WithMessageWhenStoryMissing() throws Exception {
        when(userStoryService.updateStatus(99L, "IN_PROGRESS"))
                .thenThrow(new ResourceNotFoundException("User story with id 99 not found"));

        mockMvc.perform(patch("/api/user-stories/99/status")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"IN_PROGRESS\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("User story with id 99 not found"));
    }

    @Test
    void nonNumericIdReturns400() throws Exception {
        mockMvc.perform(get("/api/user-stories/abc"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void updateStoryPointsReturns400ForNegativeValue() throws Exception {
        mockMvc.perform(patch("/api/user-stories/10/story-points")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"storyPoints\":-3}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.storyPoints").value("Story points must not be negative"));
    }

    @Test
    void serviceIllegalArgumentBecomes400WithMessage() throws Exception {
        when(userStoryService.updateStoryPoints(10L, 5))
                .thenThrow(new IllegalArgumentException("Story points must be zero or greater"));

        mockMvc.perform(patch("/api/user-stories/10/story-points")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"storyPoints\":5}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Story points must be zero or greater"));
    }

    @Test
    void unexpectedErrorsReturnGeneric500WithoutInternalDetails() throws Exception {
        when(userStoryService.getUserStoryById(10L)).thenThrow(new IllegalStateException("db password wrong"));

        mockMvc.perform(get("/api/user-stories/10"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.detail").value("An unexpected error occurred. Please try again later."));
    }

    @Test
    void deleteUserStoryReturnsNoContent() throws Exception {
        mockMvc.perform(delete("/api/user-stories/10"))
                .andExpect(status().isNoContent());

        verify(userStoryService).deleteUserStory(10L);
    }

    @Test
    void deleteUserStoryReturnsNotFoundProblemWhenMissing() throws Exception {
        doThrow(new ResourceNotFoundException("User story with id 99 not found"))
                .when(userStoryService).deleteUserStory(99L);

        mockMvc.perform(delete("/api/user-stories/99"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("User story with id 99 not found"));
    }
}
