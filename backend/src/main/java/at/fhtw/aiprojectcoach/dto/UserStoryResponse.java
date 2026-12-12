package at.fhtw.aiprojectcoach.dto;

import at.fhtw.aiprojectcoach.entity.Priority;
import at.fhtw.aiprojectcoach.entity.ProjectMember;
import at.fhtw.aiprojectcoach.entity.StoryStatus;
import at.fhtw.aiprojectcoach.entity.UserStory;

import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;

public record UserStoryResponse(
        Long id,
        Long projectId,
        Long sprintId,
        String title,
        String description,
        String acceptanceCriteria,
        Priority priority,
        Integer storyPoints,
        String status,
        LocalDateTime createdAt,
        List<String> allowedStatuses,
        Long assigneeId,
        String assigneeName) {

    public UserStoryResponse(
            Long id, Long projectId, Long sprintId,
            String title, String description,
            String acceptanceCriteria, Priority priority,
            Integer storyPoints, String status,
            LocalDateTime createdAt) {

        this(id, projectId, sprintId, title, description,
                acceptanceCriteria, priority, storyPoints,
                status, createdAt, allowedStatusesFor(status),
                null, null);
    }

    public UserStoryResponse(
            Long id, Long projectId, Long sprintId,
            String title, String description,
            String acceptanceCriteria, Priority priority,
            Integer storyPoints, String status,
            LocalDateTime createdAt,
            List<String> allowedStatuses) {

        this(id, projectId, sprintId, title, description,
                acceptanceCriteria, priority, storyPoints,
                status, createdAt, allowedStatuses,
                null, null);
    }

    public static List<String> allowedStatusesFor(String status) {
        List<StoryStatus> allowed = StoryStatus.fromValue(status)
                .map(StoryStatus::allowedTargets)
                .orElseGet(() -> Arrays.asList(StoryStatus.values()));

        return allowed.stream()
                .map(StoryStatus::name)
                .toList();
    }

    public static UserStoryResponse from(UserStory userStory) {

        ProjectMember assignee = userStory.getAssignee();

        return new UserStoryResponse(
                userStory.getId(),
                userStory.getProject().getId(),
                userStory.getSprint() == null
                        ? null : userStory.getSprint().getId(),
                userStory.getTitle(),
                userStory.getDescription(),
                userStory.getAcceptanceCriteria(),
                userStory.getPriority(),
                userStory.getStoryPoints(),
                userStory.getStatus(),
                userStory.getCreatedAt(),
                allowedStatusesFor(userStory.getStatus()),
                assignee == null ? null : assignee.getId(),
                assignee == null ? null : assignee.getName()
        );
    }
}