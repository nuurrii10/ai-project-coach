package at.fhtw.aiprojectcoach.dto;

import at.fhtw.aiprojectcoach.entity.Priority;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record UpdateUserStoryRequest(
        @NotBlank @Size(max = 200) String title,
        String description,
        String acceptanceCriteria,
        @NotNull Priority priority,
        @Min(0) Integer storyPoints,
        @NotBlank @Pattern(regexp = "BACKLOG|IN_PROGRESS|REVIEW|DONE")
        String status) {
}
