package at.fhtw.aiprojectcoach.entity;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

/**
 * Workflow status of a user story, in board order:
 * To Do (BACKLOG) -> In Progress -> Review / Test -> Done.
 *
 * Transition rule: a story may move forward by exactly one column
 * (no skipping, e.g. it cannot be marked DONE without passing REVIEW),
 * and it may move back to any earlier column (rework or reopening).
 * Keeping the current status is always allowed.
 */
public enum StoryStatus {
    BACKLOG,
    IN_PROGRESS,
    REVIEW,
    DONE;

    public static final String ALLOWED_VALUES = "BACKLOG, IN_PROGRESS, REVIEW, DONE";

    /**
     * Parses a status sent by a client. Throws IllegalArgumentException
     * (mapped to HTTP 400) for unknown values.
     */
    public static StoryStatus parse(String value) {
        return fromValue(value).orElseThrow(() -> new IllegalArgumentException(
                "Unknown status '" + value + "'. Allowed values: " + ALLOWED_VALUES));
    }

    /**
     * Reads a status as stored in the database. Older rows may contain
     * "COMPLETED", which is treated as DONE. Unknown values yield empty.
     */
    public static Optional<StoryStatus> fromValue(String value) {
        if (value == null || value.isBlank()) {
            return Optional.empty();
        }
        String normalized = value.trim().toUpperCase(Locale.ROOT);
        if (normalized.equals("COMPLETED")) {
            return Optional.of(DONE);
        }
        return Arrays.stream(values())
                .filter(status -> status.name().equals(normalized))
                .findFirst();
    }

    public boolean canTransitionTo(StoryStatus target) {
        return target.ordinal() <= ordinal() + 1;
    }

    public List<StoryStatus> allowedTargets() {
        List<StoryStatus> result = new ArrayList<>();
        for (StoryStatus status : values()) {
            if (canTransitionTo(status)) {
                result.add(status);
            }
        }
        return result;
    }
}
