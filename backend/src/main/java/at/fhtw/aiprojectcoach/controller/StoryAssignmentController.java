package at.fhtw.aiprojectcoach.controller;

import at.fhtw.aiprojectcoach.service.StoryAssignmentService;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/user-stories/{storyId}/assignee")
public class StoryAssignmentController {

    private final StoryAssignmentService assignmentService;

    public StoryAssignmentController(
            StoryAssignmentService assignmentService
    ) {
        this.assignmentService = assignmentService;
    }

    @PutMapping("/{memberId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void assignMember(
            @PathVariable Long storyId,
            @PathVariable Long memberId
    ) {
        assignmentService.assignMember(storyId, memberId);
    }

    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unassignMember(@PathVariable Long storyId) {
        assignmentService.unassignMember(storyId);
    }
}