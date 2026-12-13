package at.fhtw.aiprojectcoach.service;

import at.fhtw.aiprojectcoach.dto.CreateProjectRequest;
import at.fhtw.aiprojectcoach.dto.ProjectResponse;
import at.fhtw.aiprojectcoach.exception.ResourceNotFoundException;
import at.fhtw.aiprojectcoach.entity.Project;
import at.fhtw.aiprojectcoach.entity.ProjectMember;
import at.fhtw.aiprojectcoach.entity.Sprint;
import at.fhtw.aiprojectcoach.entity.UserStory;
import at.fhtw.aiprojectcoach.repository.ProjectMemberRepository;
import at.fhtw.aiprojectcoach.repository.ProjectRepository;
import at.fhtw.aiprojectcoach.repository.SprintRepository;
import at.fhtw.aiprojectcoach.repository.UserStoryRepository;
import org.mockito.InOrder;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ProjectServiceTest {

    private final ProjectRepository projectRepository = Mockito.mock(ProjectRepository.class);
    private final UserStoryRepository userStoryRepository = Mockito.mock(UserStoryRepository.class);
    private final SprintRepository sprintRepository = Mockito.mock(SprintRepository.class);
    private final ProjectMemberRepository memberRepository = Mockito.mock(ProjectMemberRepository.class);
    private final ProjectService projectService =
            new ProjectService(projectRepository, userStoryRepository, sprintRepository, memberRepository);

    @Test
    void createProjectSavesAndReturnsProject() {
        when(projectRepository.save(any(Project.class))).thenAnswer(invocation -> invocation.getArgument(0));

        ProjectResponse response = projectService.createProject(
                new CreateProjectRequest("Campus Connect", "Study group app"));

        assertEquals("Campus Connect", response.name());
        assertEquals("Study group app", response.description());
    }

    @Test
    void getAllProjectsReturnsEveryProject() {
        when(projectRepository.findAll()).thenReturn(List.of(
                new Project("Campus Connect", null),
                new Project("AI Coach", null)));

        List<ProjectResponse> projects = projectService.getAllProjects();

        assertEquals(2, projects.size());
        assertEquals("AI Coach", projects.get(1).name());
    }

    @Test
    void getProjectByIdThrowsWhenMissing() {
        when(projectRepository.findById(99L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> projectService.getProjectById(99L));
    }

    @Test
    void updateProjectChangesNameAndDescription() {
        Project project = new Project("Old name", "Old description");
        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));
        when(projectRepository.save(any(Project.class))).thenAnswer(invocation -> invocation.getArgument(0));

        ProjectResponse response = projectService.updateProject(1L,
                new CreateProjectRequest("  New name ", "New description"));

        assertEquals("New name", response.name());
        assertEquals("New description", response.description());
    }

    @Test
    void updateProjectThrowsWhenMissing() {
        when(projectRepository.findById(99L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class,
                () -> projectService.updateProject(99L, new CreateProjectRequest("Name", null)));
        verify(projectRepository, never()).save(any());
    }

    @Test
    void deleteProjectDeletesStoriesSprintsAndMembersBeforeTheProject() {
        Project project = new Project("Campus Connect", null);
        List<UserStory> stories = List.of(new UserStory("Story", null, null, project));
        List<Sprint> sprints = List.of(new Sprint("Sprint 1", LocalDate.now(), LocalDate.now(), project));
        List<ProjectMember> members = List.of(new ProjectMember("Anna", project));
        when(projectRepository.findById(1L)).thenReturn(Optional.of(project));
        when(userStoryRepository.findAllByProject_IdOrderByCreatedAtDesc(1L)).thenReturn(stories);
        when(sprintRepository.findAllByProject_IdOrderByStartDateAsc(1L)).thenReturn(sprints);
        when(memberRepository.findByProject_IdOrderByNameAsc(1L)).thenReturn(members);

        projectService.deleteProject(1L);

        // Stories reference sprints and members, so they must go first
        InOrder order = inOrder(userStoryRepository, sprintRepository, memberRepository, projectRepository);
        order.verify(userStoryRepository).deleteAll(stories);
        order.verify(sprintRepository).deleteAll(sprints);
        order.verify(memberRepository).deleteAll(members);
        order.verify(projectRepository).delete(project);
    }

    @Test
    void deleteProjectThrowsWhenMissing() {
        when(projectRepository.findById(99L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> projectService.deleteProject(99L));
        verify(projectRepository, never()).delete(any());
    }
}
