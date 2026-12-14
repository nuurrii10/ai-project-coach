package at.fhtw.aiprojectcoach.dto;

import java.util.List;

/** Metrics come from SprintService, never from the language model. */
public record AiSprintCoachResponse(
        String mode, String source, Evidence evidence, String summary,
        List<Advice> risks, List<Advice> recommendations,
        List<String> retrospectiveQuestions, List<Advice> futureImprovements,
        List<String> dataLimitations) {

    public record Evidence(Long projectId, Long sprintId, String name, String goal, String status,
                           String startDate, String endDate, String startedAt, String completedAt,
                           int totalStories, int completedStories, int unfinishedStories,
                           int plannedStoryPoints, int completedStoryPoints, Integer completionRate,
                           int omittedStoryDetails, List<StoryEvidence> stories) {}

    public record StoryEvidence(Long id, String title, String description, String status, Integer storyPoints) {}

    // Evidence keys refer to known aggregate fields or to a story actually included in Evidence.
    public record Advice(String text, List<String> evidenceKeys) {}
}
