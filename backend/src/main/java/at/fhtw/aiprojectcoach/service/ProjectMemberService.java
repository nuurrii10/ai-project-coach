package at.fhtw.aiprojectcoach.service;

import at.fhtw.aiprojectcoach.dto.CreateProjectMemberRequest;
import at.fhtw.aiprojectcoach.dto.ProjectMemberResponse;
import at.fhtw.aiprojectcoach.entity.Project;
import at.fhtw.aiprojectcoach.entity.ProjectMember;
import at.fhtw.aiprojectcoach.exception.ResourceNotFoundException;
import at.fhtw.aiprojectcoach.repository.ProjectMemberRepository;
import at.fhtw.aiprojectcoach.repository.ProjectRepository;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import at.fhtw.aiprojectcoach.entity.UserStory;
import at.fhtw.aiprojectcoach.repository.UserStoryRepository;


import java.util.List;

@Service
public class ProjectMemberService {

    private final ProjectMemberRepository memberRepository;
    private final ProjectRepository projectRepository;

public ProjectMemberService(
        ProjectMemberRepository memberRepository,
        ProjectRepository projectRepository,
        UserStoryRepository storyRepository
) {
    this.memberRepository = memberRepository;
    this.projectRepository = projectRepository;
    this.storyRepository = storyRepository;

}

@Transactional
public void removeMember(Long projectId, Long memberId) {

    ProjectMember member = memberRepository
            .findByIdAndProject_Id(memberId, projectId)
            .orElseThrow(() -> new ResourceNotFoundException(
                    "Member not found in this project"
            ));

    List<UserStory> assignedStories =
            storyRepository.findAllByAssignee_Id(memberId);

    for (UserStory story : assignedStories) {
        story.setAssignee(null);
    }

    storyRepository.flush();

    memberRepository.delete(member);
}

    @Transactional
    public ProjectMemberResponse addMember(
            Long projectId,
            CreateProjectMemberRequest request
    ) {
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Project with id " + projectId + " not found"
                ));

        ProjectMember member =
                new ProjectMember(request.name().trim(), project);

        return ProjectMemberResponse.from(
                memberRepository.save(member)
        );
    }

    @Transactional(readOnly = true)
    public List<ProjectMemberResponse> getMembers(Long projectId) {

        if (!projectRepository.existsById(projectId)) {
            throw new ResourceNotFoundException(
                    "Project with id " + projectId + " not found"
            );
        }

        return memberRepository
                .findByProject_IdOrderByNameAsc(projectId)
                .stream()
                .map(ProjectMemberResponse::from)
                .toList();
    }

    private final UserStoryRepository storyRepository;
}