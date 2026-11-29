package at.fhtw.aiprojectcoach.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

// JSON the client sends to create a project
public record CreateProjectRequest(
        @NotBlank(message = "Project name must not be empty")
        @Size(max = 150, message = "Project name must be at most 150 characters") String name,
        String description) {
}
