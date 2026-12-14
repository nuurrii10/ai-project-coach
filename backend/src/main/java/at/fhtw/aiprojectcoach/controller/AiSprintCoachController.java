package at.fhtw.aiprojectcoach.controller;

import at.fhtw.aiprojectcoach.dto.AiSprintCoachResponse;
import at.fhtw.aiprojectcoach.service.AiSprintCoachService;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/ai/projects/{projectId}/sprints/{sprintId}")
public class AiSprintCoachController {
    private final AiSprintCoachService coach;
    public AiSprintCoachController(AiSprintCoachService coach) { this.coach = coach; }

    @PostMapping("/coach")
    public AiSprintCoachResponse coach(@PathVariable Long projectId, @PathVariable Long sprintId) {
        return coach.coach(projectId, sprintId);
    }

    @PostMapping("/retrospective")
    public AiSprintCoachResponse retrospective(@PathVariable Long projectId, @PathVariable Long sprintId) {
        return coach.retrospective(projectId, sprintId);
    }
}
