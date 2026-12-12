package at.fhtw.aiprojectcoach.controller;

import at.fhtw.aiprojectcoach.dto.CreateProjectMemberRequest;
import at.fhtw.aiprojectcoach.dto.ProjectMemberResponse;
import at.fhtw.aiprojectcoach.service.ProjectMemberService;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/projects/{projectId}/members")
public class ProjectMemberController {

    private final ProjectMemberService memberService;

    public ProjectMemberController(
            ProjectMemberService memberService
    ) {
        this.memberService = memberService;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ProjectMemberResponse addMember(
            @PathVariable Long projectId,
            @Valid @RequestBody CreateProjectMemberRequest request
    ) {
        return memberService.addMember(projectId, request);
    }

    @GetMapping
    public List<ProjectMemberResponse> getMembers(
            @PathVariable Long projectId
    ) {
        return memberService.getMembers(projectId);
    }

    @DeleteMapping("/{memberId}")
@ResponseStatus(HttpStatus.NO_CONTENT)
public void removeMember(
        @PathVariable Long projectId,
        @PathVariable Long memberId
) {
    memberService.removeMember(projectId, memberId);
}
}