package at.fhtw.aiprojectcoach.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

public record EstimateUserStoryRequest(
        @NotBlank @Size(max = 200) String title,
        @Size(max = 5000) String userStory,
        @NotNull @Size(max = 20) List<@NotBlank @Size(max = 1000) String> acceptanceCriteria
) {}
