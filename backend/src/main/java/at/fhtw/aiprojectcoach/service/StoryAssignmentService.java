package at.fhtw.aiprojectcoach.service;

import at.fhtw.aiprojectcoach.entity.ProjectMember;
import at.fhtw.aiprojectcoach.entity.UserStory;
import at.fhtw.aiprojectcoach.exception.ResourceNotFoundException;
import at.fhtw.aiprojectcoach.repository.ProjectMemberRepository;
import at.fhtw.aiprojectcoach.repository.UserStoryRepository;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class StoryAssignmentService {

    private final UserStoryRepository storyRepository;
    private final ProjectMemberRepository memberRepository;

    public StoryAssignmentService(
            UserStoryRepository storyRepository,
            ProjectMemberRepository memberRepository
    ) {
        this.storyRepository = storyRepository;
        this.memberRepository = memberRepository;
    }

    @Transactional
    public void assignMember(Long storyId, Long memberId) {

        UserStory story = storyRepository.findById(storyId)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "User story not found"
                ));

        ProjectMember member = memberRepository
                .findByIdAndProject_Id(
                        memberId,
                        story.getProject().getId()
                )
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Member not found in this project"
                ));

        story.setAssignee(member);
        storyRepository.save(story);
    }

    @Transactional
    public void unassignMember(Long storyId) {

        UserStory story = storyRepository.findById(storyId)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "User story not found"
                ));

        story.setAssignee(null);
        storyRepository.save(story);
    }
}