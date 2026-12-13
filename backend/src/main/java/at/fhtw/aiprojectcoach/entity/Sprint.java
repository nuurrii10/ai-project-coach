package at.fhtw.aiprojectcoach.entity;

import jakarta.persistence.*;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Entity
@Table(name = "sprints")
public class Sprint {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 150)
    private String name;

    @Column(columnDefinition = "TEXT")
    private String goal;

    @Column(name = "start_date", nullable = false)
    private LocalDate startDate;

    @Column(name = "end_date", nullable = false)
    private LocalDate endDate;

    @Column(nullable = false, length = 30)
    private String status = "PLANNED";

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "project_id", nullable = false)
    private Project project;

    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    // Lifecycle: PLANNED -> ACTIVE (started_at set) -> COMPLETED (completed_at set)
    @Column(name = "started_at")
    private LocalDateTime startedAt;

    @Column(name = "completed_at")
    private LocalDateTime completedAt;

    // Outcome stored when the sprint is completed, so it stays available for review and the AI coach
    // even after unfinished stories have gone back to the backlog. Empty until then.
    @Column(name = "total_stories")
    private Integer totalStories;

    @Column(name = "completed_stories")
    private Integer completedStories;

    @Column(name = "planned_story_points")
    private Integer plannedStoryPoints;

    @Column(name = "completed_story_points")
    private Integer completedStoryPoints;

    // Required by JPA
    protected Sprint() {
    }

    // Constructor with sprint goal
    public Sprint(
            String name,
            String goal,
            LocalDate startDate,
            LocalDate endDate,
            Project project) {

        this.name = name;
        this.goal = goal;
        this.startDate = startDate;
        this.endDate = endDate;
        this.project = project;
    }

    // Constructor without sprint goal
    public Sprint(
            String name,
            LocalDate startDate,
            LocalDate endDate,
            Project project) {

        this(name, null, startDate, endDate, project);
    }

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) {
            createdAt = LocalDateTime.now();
        }
    }

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getGoal() {
        return goal;
    }

    public void setGoal(String goal) {
        this.goal = goal;
    }

    public LocalDate getStartDate() {
        return startDate;
    }

    public void setStartDate(LocalDate startDate) {
        this.startDate = startDate;
    }

    public LocalDate getEndDate() {
        return endDate;
    }

    public void setEndDate(LocalDate endDate) {
        this.endDate = endDate;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public Project getProject() {
        return project;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public LocalDateTime getStartedAt() {
        return startedAt;
    }

    public void setStartedAt(LocalDateTime startedAt) {
        this.startedAt = startedAt;
    }

    public LocalDateTime getCompletedAt() {
        return completedAt;
    }

    public void setCompletedAt(LocalDateTime completedAt) {
        this.completedAt = completedAt;
    }

    public Integer getTotalStories() {
        return totalStories;
    }

    public Integer getCompletedStories() {
        return completedStories;
    }

    public Integer getPlannedStoryPoints() {
        return plannedStoryPoints;
    }

    public Integer getCompletedStoryPoints() {
        return completedStoryPoints;
    }

    // Stores the final numbers of the sprint when it is completed
    public void saveOutcome(int totalStories, int completedStories,
                            int plannedStoryPoints, int completedStoryPoints) {
        this.totalStories = totalStories;
        this.completedStories = completedStories;
        this.plannedStoryPoints = plannedStoryPoints;
        this.completedStoryPoints = completedStoryPoints;
    }
}