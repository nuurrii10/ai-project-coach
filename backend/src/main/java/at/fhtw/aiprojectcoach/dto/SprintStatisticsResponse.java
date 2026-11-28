package at.fhtw.aiprojectcoach.dto;

public record SprintStatisticsResponse(
        Long sprintId,
        long totalStories,
        long completedStories,
        long remainingStories,
        int plannedStoryPoints,
        int completedStoryPoints
) {
}