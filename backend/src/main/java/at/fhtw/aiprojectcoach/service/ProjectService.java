package at.fhtw.aiprojectcoach.service;

import at.fhtw.aiprojectcoach.dto.CreateProjectRequest;
import at.fhtw.aiprojectcoach.dto.ProjectResponse;
import at.fhtw.aiprojectcoach.exception.ResourceNotFoundException;
import at.fhtw.aiprojectcoach.entity.Project;
import at.fhtw.aiprojectcoach.repository.ProjectMemberRepository;
import at.fhtw.aiprojectcoach.repository.ProjectRepository;
import at.fhtw.aiprojectcoach.repository.SprintRepository;
import at.fhtw.aiprojectcoach.repository.UserStoryRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;

@Service
public class ProjectService {

    private final ProjectRepository projectRepository;
    private final UserStoryRepository userStoryRepository;
    private final SprintRepository sprintRepository;
    private final ProjectMemberRepository memberRepository;

    public ProjectService(ProjectRepository projectRepository,
                          UserStoryRepository userStoryRepository,
                          SprintRepository sprintRepository,
                          ProjectMemberRepository memberRepository) {
        this.projectRepository = projectRepository;
        this.userStoryRepository = userStoryRepository;
        this.sprintRepository = sprintRepository;
        this.memberRepository = memberRepository;
    }

    public ProjectResponse createProject(CreateProjectRequest request) {
        Project project = new Project(request.name(), request.description());
        Project savedProject = projectRepository.save(project);
        return ProjectResponse.from(savedProject);
    }

    public List<ProjectResponse> getAllProjects() {
        List<ProjectResponse> result = new ArrayList<>();
        for (Project project : projectRepository.findAll()) {
            result.add(ProjectResponse.from(project));
        }
        return result;
    }

    public ProjectResponse getProjectById(Long id) {
        return ProjectResponse.from(findProject(id));
    }

    // Change name and description of an existing project
    @Transactional
    public ProjectResponse updateProject(Long id, CreateProjectRequest request) {
        Project project = findProject(id);
        project.setName(request.name().trim());
        project.setDescription(request.description());
        return ProjectResponse.from(projectRepository.save(project));
    }

    // Delete a project together with everything that belongs to it.
    // Order matters: stories point to sprints and members, so they are deleted first.
    @Transactional
    public void deleteProject(Long id) {
        Project project = findProject(id);
        userStoryRepository.deleteAll(userStoryRepository.findAllByProject_IdOrderByCreatedAtDesc(id));
        sprintRepository.deleteAll(sprintRepository.findAllByProject_IdOrderByStartDateAsc(id));
        memberRepository.deleteAll(memberRepository.findByProject_IdOrderByNameAsc(id));
        projectRepository.delete(project);
    }

    private Project findProject(Long id) {
        return projectRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Project with id " + id + " not found"));
    }
}
