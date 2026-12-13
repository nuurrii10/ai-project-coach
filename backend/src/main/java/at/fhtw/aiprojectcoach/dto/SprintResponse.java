package at.fhtw.aiprojectcoach.dto;

import at.fhtw.aiprojectcoach.entity.Sprint;

import java.time.LocalDate;
import java.time.LocalDateTime;

// JSON the backend sends back to the client
public record SprintResponse(
        Long id,
        Long projectId,
        String name,
        String goal,
        LocalDate startDate,
        LocalDate endDate,
        LocalDateTime createdAt,
        // PLANNED, ACTIVE or COMPLETED
        String status,
        LocalDateTime startedAt,
        LocalDateTime completedAt) {

    // Short form for a planned sprint (used by older code and tests)
    public SprintResponse(Long id, Long projectId, String name, String goal,
                          LocalDate startDate, LocalDate endDate, LocalDateTime createdAt) {
        this(id, projectId, name, goal, startDate, endDate, createdAt, "PLANNED", null, null);
    }

    public static SprintResponse from(Sprint sprint) {
        return new SprintResponse(
                sprint.getId(),
                sprint.getProject().getId(),
                sprint.getName(),
                sprint.getGoal(),
                sprint.getStartDate(),
                sprint.getEndDate(),
                sprint.getCreatedAt(),
                sprint.getStatus(),
                sprint.getStartedAt(),
                sprint.getCompletedAt());
    }
}
