package at.fhtw.aiprojectcoach.entity;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class StoryStatusTest {

    @Test
    void forwardMovesAreLimitedToTheNextColumn() {
        assertTrue(StoryStatus.BACKLOG.canTransitionTo(StoryStatus.IN_PROGRESS));
        assertTrue(StoryStatus.IN_PROGRESS.canTransitionTo(StoryStatus.REVIEW));
        assertTrue(StoryStatus.REVIEW.canTransitionTo(StoryStatus.DONE));

        assertFalse(StoryStatus.BACKLOG.canTransitionTo(StoryStatus.REVIEW));
        assertFalse(StoryStatus.BACKLOG.canTransitionTo(StoryStatus.DONE));
        assertFalse(StoryStatus.IN_PROGRESS.canTransitionTo(StoryStatus.DONE));
    }

    @Test
    void backwardMovesAndStayingAreAllowed() {
        assertTrue(StoryStatus.DONE.canTransitionTo(StoryStatus.BACKLOG));
        assertTrue(StoryStatus.DONE.canTransitionTo(StoryStatus.REVIEW));
        assertTrue(StoryStatus.REVIEW.canTransitionTo(StoryStatus.IN_PROGRESS));
        assertTrue(StoryStatus.IN_PROGRESS.canTransitionTo(StoryStatus.IN_PROGRESS));
    }

    @Test
    void allowedTargetsFollowTheRule() {
        assertEquals(List.of(StoryStatus.BACKLOG, StoryStatus.IN_PROGRESS), StoryStatus.BACKLOG.allowedTargets());
        assertEquals(List.of(StoryStatus.values()), StoryStatus.DONE.allowedTargets());
    }

    @Test
    void parseIsCaseInsensitiveAndMapsLegacyCompleted() {
        assertEquals(StoryStatus.IN_PROGRESS, StoryStatus.parse(" in_progress "));
        assertEquals(StoryStatus.DONE, StoryStatus.parse("COMPLETED"));
    }

    @Test
    void parseRejectsUnknownAndEmptyValues() {
        assertThrows(IllegalArgumentException.class, () -> StoryStatus.parse("FINISHED"));
        assertThrows(IllegalArgumentException.class, () -> StoryStatus.parse(""));
        assertThrows(IllegalArgumentException.class, () -> StoryStatus.parse(null));
    }
}
