package at.fhtw.aiprojectcoach.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** A preview is advisory. Only the explicit save request can change stored content. */
public final class StoryRefinement {
    private StoryRefinement() {}

    public enum Mode { STORY, CRITERIA }

    public record Request(@NotNull Mode mode) {}

    // Preserve nulls in the original snapshot, for an exact stale-content check.
    public record Content(
            @NotBlank @Size(max = 200) String title,
            @Size(max = 10000) String description,
            @Size(max = 20000) String acceptanceCriteria) {}

    public record Preview(Long projectId, Long storyId, Mode mode,
                          Content original, Content proposal, String improvementReason) {}

    public record SaveRequest(@NotNull Mode mode,
                              @NotNull @Valid Content original,
                              @NotNull @Valid Content reviewed) {}
}
