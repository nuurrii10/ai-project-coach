package at.fhtw.aiprojectcoach.service;

import at.fhtw.aiprojectcoach.dto.CreateUserStoryRequest;
import at.fhtw.aiprojectcoach.dto.UpdateUserStoryRequest;
import at.fhtw.aiprojectcoach.dto.UserStoryResponse;
import at.fhtw.aiprojectcoach.exception.ResourceNotFoundException;
import at.fhtw.aiprojectcoach.entity.Project;
import at.fhtw.aiprojectcoach.entity.StoryStatus;
import at.fhtw.aiprojectcoach.exception.InvalidStatusTransitionException;
import at.fhtw.aiprojectcoach.entity.UserStory;
import at.fhtw.aiprojectcoach.repository.ProjectRepository;
import at.fhtw.aiprojectcoach.repository.UserStoryRepository;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

@Service
public class UserStoryService {

    private final UserStoryRepository userStoryRepository;
    private final ProjectRepository projectRepository;

    public UserStoryService(UserStoryRepository userStoryRepository, ProjectRepository projectRepository) {
        this.userStoryRepository = userStoryRepository;
        this.projectRepository = projectRepository;
    }

    public UserStoryResponse createUserStory(Long projectId, CreateUserStoryRequest request) {
        // A user story can only be created for a project that exists
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project with id " + projectId + " not found"));

        UserStory userStory = new UserStory(
                request.title(), request.description(), request.acceptanceCriteria(), project);
        userStory.setPriority(request.priority());
        userStory.setStoryPoints(request.storyPoints());

        UserStory savedUserStory = userStoryRepository.save(userStory);
        return UserStoryResponse.from(savedUserStory);
    }

    public List<UserStoryResponse> getUserStoriesForProject(Long projectId) {
        if (!projectRepository.existsById(projectId)) {
            throw new ResourceNotFoundException("Project with id " + projectId + " not found");
        }

        List<UserStoryResponse> result = new ArrayList<>();
        // newest stories first
        for (UserStory userStory : userStoryRepository.findAllByProject_IdOrderByCreatedAtDesc(projectId)) {
            result.add(UserStoryResponse.from(userStory));
        }
        return result;
    }

    public UserStoryResponse getUserStoryById(Long id) {
        UserStory userStory = userStoryRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("User story with id " + id + " not found"));
        return UserStoryResponse.from(userStory);
    }

    public UserStoryResponse updateUserStory(Long id, UpdateUserStoryRequest request) {
        UserStory userStory = userStoryRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "User story with id " + id + " not found"));
        userStory.setTitle(request.title().trim());
        userStory.setDescription(request.description());
        userStory.setAcceptanceCriteria(request.acceptanceCriteria());
        userStory.setPriority(request.priority());
        userStory.setStoryPoints(request.storyPoints());
        applyStatusChange(userStory, request.status());
        return UserStoryResponse.from(userStoryRepository.save(userStory));
    }

    public UserStoryResponse updateStatus(Long id, String status) {
        UserStory userStory = userStoryRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "User story with id " + id + " not found"));
        applyStatusChange(userStory, status);
        return UserStoryResponse.from(userStoryRepository.save(userStory));
    }

    // Validates the requested status and the transition from the current one before storing it.
    private void applyStatusChange(UserStory userStory, String requestedStatus) {
        StoryStatus target = StoryStatus.parse(requestedStatus);
        // Rows with an unknown legacy status may move to any valid status
        StoryStatus.fromValue(userStory.getStatus()).ifPresent(current -> {
            if (!current.canTransitionTo(target)) {
                throw new InvalidStatusTransitionException(current, target);
            }
        });
        userStory.setStatus(target.name());
    }

public UserStoryResponse updateStoryPoints(Long id, Integer storyPoints) {

    if (storyPoints == null || storyPoints < 0) {
        throw new IllegalArgumentException(
                "Story points must be zero or greater");
    }

    UserStory userStory = userStoryRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException(
                    "User story with id " + id + " not found"));

    userStory.setStoryPoints(storyPoints);

    UserStory savedUserStory = userStoryRepository.save(userStory);

    return UserStoryResponse.from(savedUserStory);
}

    // Deleting a story also removes it from its sprint, because the sprint link is stored on the story
    public void deleteUserStory(Long id) {
        UserStory userStory = userStoryRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "User story with id " + id + " not found"));
        userStoryRepository.delete(userStory);
    }

}
