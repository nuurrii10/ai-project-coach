package at.fhtw.aiprojectcoach.dto;

import at.fhtw.aiprojectcoach.entity.ProjectMember;

import java.time.LocalDateTime;

public record ProjectMemberResponse(
        Long id,
        Long projectId,
        String name,
        LocalDateTime createdAt
) {

    public static ProjectMemberResponse from(ProjectMember member) {
        return new ProjectMemberResponse(
                member.getId(),
                member.getProject().getId(),
                member.getName(),
                member.getCreatedAt()
        );
    }
}