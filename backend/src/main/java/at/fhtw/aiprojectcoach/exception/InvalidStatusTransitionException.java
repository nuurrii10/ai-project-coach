package at.fhtw.aiprojectcoach.exception;

import at.fhtw.aiprojectcoach.entity.StoryStatus;

import java.util.List;

// Thrown when a story is moved to a status it may not reach from its current one (HTTP 409)
public class InvalidStatusTransitionException extends RuntimeException {

    private final StoryStatus from;
    private final StoryStatus to;

    public InvalidStatusTransitionException(StoryStatus from, StoryStatus to) {
        super("A story cannot move from " + from + " to " + to
                + ". Allowed next statuses: " + from.allowedTargets());
        this.from = from;
        this.to = to;
    }

    public StoryStatus getFrom() {
        return from;
    }

    public StoryStatus getTo() {
        return to;
    }

    public List<StoryStatus> getAllowedTargets() {
        return from.allowedTargets();
    }
}
