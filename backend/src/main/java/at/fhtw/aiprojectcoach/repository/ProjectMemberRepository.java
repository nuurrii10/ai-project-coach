package at.fhtw.aiprojectcoach.repository;

import at.fhtw.aiprojectcoach.entity.ProjectMember;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ProjectMemberRepository
        extends JpaRepository<ProjectMember, Long> {

    List<ProjectMember> findByProject_IdOrderByNameAsc(Long projectId);

    Optional<ProjectMember> findByIdAndProject_Id(
            Long memberId, Long projectId);
}