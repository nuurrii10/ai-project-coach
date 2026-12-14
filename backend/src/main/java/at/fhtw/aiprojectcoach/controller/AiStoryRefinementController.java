package at.fhtw.aiprojectcoach.controller;

import at.fhtw.aiprojectcoach.dto.StoryRefinement;
import at.fhtw.aiprojectcoach.dto.UserStoryResponse;
import at.fhtw.aiprojectcoach.service.AiStoryRefinementService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class AiStoryRefinementController {
    private final AiStoryRefinementService refinement;

    public AiStoryRefinementController(AiStoryRefinementService refinement) {
        this.refinement = refinement;
    }

    @PostMapping("/ai/projects/{projectId}/user-stories/{storyId}/refine")
    public StoryRefinement.Preview preview(@PathVariable Long projectId, @PathVariable Long storyId,
                                            @Valid @RequestBody StoryRefinement.Request request) {
        return refinement.preview(projectId, storyId, request.mode());
    }

    @PatchMapping("/projects/{projectId}/user-stories/{storyId}/content")
    public UserStoryResponse save(@PathVariable Long projectId, @PathVariable Long storyId,
                                  @Valid @RequestBody StoryRefinement.SaveRequest request) {
        return refinement.save(projectId, storyId, request);
    }
}
