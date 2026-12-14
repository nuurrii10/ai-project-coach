
package at.fhtw.aiprojectcoach.repository;

import at.fhtw.aiprojectcoach.entity.UserStory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface UserStoryRepository
        extends JpaRepository<UserStory, Long> {

    List<UserStory> findAllByProject_IdOrderByCreatedAtDesc(Long projectId);

    List<UserStory> findAllByAssignee_Id(Long assigneeId);

    List<UserStory> findAllBySprint_IdOrderByCreatedAtDesc(Long sprintId);

    Optional<UserStory> findByIdAndProject_Id(Long id, Long projectId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update UserStory s set s.title = :title, s.description = :description,
                s.acceptanceCriteria = :criteria
            where s.id = :id and s.project.id = :projectId and s.title = :oldTitle
                and s.description is not distinct from :oldDescription
                and s.acceptanceCriteria is not distinct from :oldCriteria
            """)
    int updateRefinedContent(@Param("id") Long id, @Param("projectId") Long projectId,
            @Param("oldTitle") String oldTitle, @Param("oldDescription") String oldDescription,
            @Param("oldCriteria") String oldCriteria, @Param("title") String title,
            @Param("description") String description, @Param("criteria") String criteria);
}
