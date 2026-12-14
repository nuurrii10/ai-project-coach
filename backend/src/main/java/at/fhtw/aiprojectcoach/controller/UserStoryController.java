package at.fhtw.aiprojectcoach.controller;

import at.fhtw.aiprojectcoach.dto.CreateUserStoryRequest;
import at.fhtw.aiprojectcoach.dto.UserStoryResponse;
import at.fhtw.aiprojectcoach.dto.UpdateUserStoryRequest;
import at.fhtw.aiprojectcoach.service.UserStoryService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import java.util.List;

@RestController
@RequestMapping("/api")
public class UserStoryController {

    private final UserStoryService userStoryService;

    public UserStoryController(UserStoryService userStoryService) {
        this.userStoryService = userStoryService;
    }

    // POST /api/projects/{projectId}/user-stories -> create a user story in a project
    @PostMapping("/projects/{projectId}/user-stories")
    @ResponseStatus(HttpStatus.CREATED)
    public UserStoryResponse createUserStory(@PathVariable Long projectId,
                                             @Valid @RequestBody CreateUserStoryRequest request) {
        return userStoryService.createUserStory(projectId, request);
    }

    // GET /api/projects/{projectId}/user-stories -> all user stories of a project
    @GetMapping("/projects/{projectId}/user-stories")
    public List<UserStoryResponse> getUserStoriesForProject(@PathVariable Long projectId) {
        return userStoryService.getUserStoriesForProject(projectId);
    }

    // GET /api/user-stories/{id} -> one user story
    @GetMapping("/user-stories/{id}")
    public UserStoryResponse getUserStoryById(@PathVariable Long id) {
        return userStoryService.getUserStoryById(id);
    }

    @PutMapping("/user-stories/{id}")
    public UserStoryResponse updateUserStory(
            @PathVariable Long id,
            @Valid @RequestBody UpdateUserStoryRequest request) {
        return userStoryService.updateUserStory(id, request);
    }

    @PatchMapping("/user-stories/{id}/status")
    public UserStoryResponse updateStatus(
            @PathVariable Long id,
            @Valid @RequestBody UpdateStoryStatusRequest request) {
        return userStoryService.updateStatus(id, request.status());
    }

    // PATCH /api/user-stories/{id}/story-points
    @PatchMapping("/user-stories/{id}/story-points")
    public UserStoryResponse updateStoryPoints(
            @PathVariable Long id,
            @Valid @RequestBody UpdateStoryPointsRequest request) {

        return userStoryService.updateStoryPoints(
                id, request.storyPoints());
    }

    // DELETE /api/user-stories/{id} -> delete a user story
    @DeleteMapping("/user-stories/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteUserStory(@PathVariable Long id) {
        userStoryService.deleteUserStory(id);
    }

    public record UpdateStoryPointsRequest(
            @NotNull(message = "Story points must be set")
            @Min(value = 0, message = "Story points must not be negative") Integer storyPoints
    ) {}

    public record UpdateStoryStatusRequest(
            @NotNull(message = "Status must be set")
            @Pattern(regexp = "BACKLOG|IN_PROGRESS|REVIEW|DONE",
                    message = "Status must be one of BACKLOG, IN_PROGRESS, REVIEW, DONE")
            String status
    ) {}

}
