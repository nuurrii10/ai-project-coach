package at.fhtw.aiprojectcoach.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record StoryPointEstimateResponse(
        @NotNull @Min(1) @Max(21) Integer suggestedStoryPoints,
        @NotBlank @Size(max = 500) String estimationReason
) {}
