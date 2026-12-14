package at.fhtw.aiprojectcoach.dto;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

// Result of a sprint for review, retrospective and the AI coach.
// For a completed sprint the numbers are the ones saved at completion;
// for a planned or active sprint they are calculated from the current stories.
public record SprintOutcomeResponse(
        Long sprintId,
        Long projectId,
        String name,
        String goal,
        String status,
        LocalDate startDate,
        LocalDate endDate,
        LocalDateTime startedAt,
        LocalDateTime completedAt,
        int totalStories,
        int completedStories,
        int unfinishedStories,
        int plannedStoryPoints,
        int completedStoryPoints,
        // Share of planned story points that were completed, 0-100
        int completionRate,
        // Stories that are still part of the sprint (for a completed sprint: the finished ones)
        List<UserStoryResponse> stories) {
}
