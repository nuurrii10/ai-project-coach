package at.fhtw.aiprojectcoach.service;

import at.fhtw.aiprojectcoach.dto.CreateSprintRequest;
import at.fhtw.aiprojectcoach.dto.SprintOutcomeResponse;
import at.fhtw.aiprojectcoach.dto.SprintResponse;
import at.fhtw.aiprojectcoach.dto.UserStoryResponse;

import at.fhtw.aiprojectcoach.entity.Project;
import at.fhtw.aiprojectcoach.entity.Sprint;
import at.fhtw.aiprojectcoach.entity.UserStory;

import at.fhtw.aiprojectcoach.dto.SprintStatisticsResponse;
import org.springframework.transaction.annotation.Transactional;

import at.fhtw.aiprojectcoach.exception.ResourceNotFoundException;

import at.fhtw.aiprojectcoach.repository.ProjectRepository;
import at.fhtw.aiprojectcoach.repository.SprintRepository;
import at.fhtw.aiprojectcoach.repository.UserStoryRepository;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

@Service
public class SprintService {

    // Sprint lifecycle: PLANNED -> ACTIVE -> COMPLETED
    public static final String PLANNED = "PLANNED";
    public static final String ACTIVE = "ACTIVE";
    public static final String COMPLETED = "COMPLETED";

    private final SprintRepository sprintRepository;
    private final ProjectRepository projectRepository;
    private final UserStoryRepository userStoryRepository;

    public SprintService(
            SprintRepository sprintRepository,
            ProjectRepository projectRepository,
            UserStoryRepository userStoryRepository) {

        this.sprintRepository = sprintRepository;
        this.projectRepository = projectRepository;
        this.userStoryRepository = userStoryRepository;
    }

    // Create a new sprint
    @Transactional
    public SprintResponse createSprint(
            Long projectId,
            CreateSprintRequest request) {

        if (request == null || request.name() == null
                || request.name().isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Sprint name is required"
            );
        }

        if (request.startDate() == null || request.endDate() == null) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Start date and end date must be set"
            );
        }

        if (request.endDate().isBefore(request.startDate())) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "End date must not be before start date"
            );
        }

        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Project with id " + projectId + " not found"
                ));

        Sprint sprint = new Sprint(
                request.name().trim(),
                request.goal(),
                request.startDate(),
                request.endDate(),
                project
        );

        return SprintResponse.from(sprintRepository.save(sprint));
    }

    // Get all sprints of a project
    @Transactional(readOnly = true)
    public List<SprintResponse> getSprintsForProject(Long projectId) {

        if (!projectRepository.existsById(projectId)) {
            throw new ResourceNotFoundException(
                    "Project with id " + projectId + " not found"
            );
        }

        List<SprintResponse> result = new ArrayList<>();

        for (Sprint sprint :
                sprintRepository.findAllByProject_IdOrderByStartDateAsc(projectId)) {

            result.add(SprintResponse.from(sprint));
        }

        return result;
    }

    // Get sprint by ID
    @Transactional(readOnly = true)
    public SprintResponse getSprintById(Long id) {

        return SprintResponse.from(findSprint(id));
    }

    // Get all user stories assigned to a sprint
    @Transactional(readOnly = true)
    public List<UserStoryResponse> getUserStoriesForSprint(Long sprintId) {

        if (!sprintRepository.existsById(sprintId)) {
            throw new ResourceNotFoundException(
                    "Sprint with id " + sprintId + " not found"
            );
        }

        List<UserStoryResponse> result = new ArrayList<>();

        for (UserStory userStory :
                userStoryRepository.findAllBySprint_IdOrderByCreatedAtDesc(sprintId)) {

            result.add(UserStoryResponse.from(userStory));
        }

        return result;
    }

    // Assign a user story to a sprint
    @Transactional
    public UserStoryResponse assignUserStory(
            Long sprintId,
            Long userStoryId) {

        Sprint sprint = findSprint(sprintId);
        UserStory userStory = findUserStory(userStoryId);
        rejectIfCompleted(sprint);

        if (!Objects.equals(
                sprint.getProject().getId(),
                userStory.getProject().getId())) {

            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "User story does not belong to the sprint's project"
            );
        }

        userStory.setSprint(sprint);

        return UserStoryResponse.from(
                userStoryRepository.save(userStory)
        );
    }

    // Remove a user story from a sprint
    @Transactional
    public UserStoryResponse removeUserStory(
            Long sprintId,
            Long userStoryId) {

        Sprint sprint = findSprint(sprintId);
        UserStory userStory = findUserStory(userStoryId);
        rejectIfCompleted(sprint);

        if (userStory.getSprint() == null
                || !Objects.equals(
                        userStory.getSprint().getId(),
                        sprint.getId())) {

            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "User story is not assigned to this sprint"
            );
        }

        userStory.setSprint(null);

        return UserStoryResponse.from(
                userStoryRepository.save(userStory)
        );
    }

    // Find sprint or throw exception
    private Sprint findSprint(Long id) {

        return sprintRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Sprint with id " + id + " not found"
                ));
    }

    // Find user story or throw exception
    private UserStory findUserStory(Long id) {

        return userStoryRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "User story with id " + id + " not found"
                ));
    }


    // Live numbers for planned/active sprints, saved numbers for completed sprints
    @Transactional(readOnly = true)
    public SprintStatisticsResponse getSprintStatistics(Long sprintId) {
        Sprint sprint = findSprint(sprintId);
        Outcome outcome = outcomeOf(sprint);
        return new SprintStatisticsResponse(
                sprintId,
                outcome.totalStories(),
                outcome.completedStories(),
                outcome.totalStories() - outcome.completedStories(),
                outcome.plannedStoryPoints(),
                outcome.completedStoryPoints());
    }

    // Start a planned sprint. A project can only have one active sprint at a time.
    @Transactional
    public SprintResponse startSprint(Long sprintId) {
        Sprint sprint = findSprint(sprintId);
        if (!PLANNED.equals(sprint.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Only a planned sprint can be started. This sprint is " + sprint.getStatus());
        }
        if (sprintRepository.existsByProject_IdAndStatus(sprint.getProject().getId(), ACTIVE)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "This project already has an active sprint. Complete it before starting another one");
        }
        sprint.setStatus(ACTIVE);
        sprint.setStartedAt(LocalDateTime.now());
        return SprintResponse.from(sprintRepository.save(sprint));
    }

    // Complete an active sprint:
    // 1. save the final numbers on the sprint (they stay available for review and the AI coach)
    // 2. finished stories (DONE) stay in the completed sprint
    // 3. unfinished stories go back to the backlog (keeping their status) so they can be planned again
    @Transactional
    public SprintResponse completeSprint(Long sprintId) {
        Sprint sprint = findSprint(sprintId);
        if (!ACTIVE.equals(sprint.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Only an active sprint can be completed. This sprint is " + sprint.getStatus());
        }
        Outcome outcome = calculateOutcome(storiesOf(sprintId));
        sprint.saveOutcome(outcome.totalStories(), outcome.completedStories(),
                outcome.plannedStoryPoints(), outcome.completedStoryPoints());

        for (UserStory story : storiesOf(sprintId)) {
            if (!isDone(story)) {
                story.setSprint(null);
                userStoryRepository.save(story);
            }
        }

        sprint.setStatus(COMPLETED);
        sprint.setCompletedAt(LocalDateTime.now());
        return SprintResponse.from(sprintRepository.save(sprint));
    }

    // Everything the AI coach and the retrospective need about a sprint
    @Transactional(readOnly = true)
    public SprintOutcomeResponse getSprintOutcome(Long sprintId) {
        Sprint sprint = findSprint(sprintId);
        Outcome outcome = outcomeOf(sprint);
        int completionRate = outcome.plannedStoryPoints() == 0
                ? 0
                : Math.round(100f * outcome.completedStoryPoints() / outcome.plannedStoryPoints());
        List<UserStoryResponse> stories = storiesOf(sprintId).stream()
                .map(UserStoryResponse::from)
                .toList();
        return new SprintOutcomeResponse(
                sprint.getId(),
                sprint.getProject().getId(),
                sprint.getName(),
                sprint.getGoal(),
                sprint.getStatus(),
                sprint.getStartDate(),
                sprint.getEndDate(),
                sprint.getStartedAt(),
                sprint.getCompletedAt(),
                outcome.totalStories(),
                outcome.completedStories(),
                outcome.totalStories() - outcome.completedStories(),
                outcome.plannedStoryPoints(),
                outcome.completedStoryPoints(),
                completionRate,
                stories);
    }

    // Numbers of a sprint: saved ones if it is completed, otherwise calculated from its stories
    private Outcome outcomeOf(Sprint sprint) {
        if (COMPLETED.equals(sprint.getStatus()) && sprint.getTotalStories() != null) {
            return new Outcome(sprint.getTotalStories(), sprint.getCompletedStories(),
                    sprint.getPlannedStoryPoints(), sprint.getCompletedStoryPoints());
        }
        return calculateOutcome(storiesOf(sprint.getId()));
    }

    private Outcome calculateOutcome(List<UserStory> stories) {
        int completedStories = 0;
        int plannedStoryPoints = 0;
        int completedStoryPoints = 0;
        for (UserStory story : stories) {
            int points = story.getStoryPoints() == null ? 0 : story.getStoryPoints();
            plannedStoryPoints += points;
            if (isDone(story)) {
                completedStories++;
                completedStoryPoints += points;
            }
        }
        return new Outcome(stories.size(), completedStories, plannedStoryPoints, completedStoryPoints);
    }

    private List<UserStory> storiesOf(Long sprintId) {
        return userStoryRepository.findAllBySprint_IdOrderByCreatedAtDesc(sprintId);
    }

    private static boolean isDone(UserStory story) {
        return "DONE".equalsIgnoreCase(story.getStatus())
                || "COMPLETED".equalsIgnoreCase(story.getStatus());
    }

    // A completed sprint is closed: its stories can no longer be changed through the sprint
    private static void rejectIfCompleted(Sprint sprint) {
        if (COMPLETED.equals(sprint.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "The sprint is completed and can no longer be changed");
        }
    }

    private record Outcome(int totalStories, int completedStories,
                           int plannedStoryPoints, int completedStoryPoints) {
    }
}
