package at.fhtw.aiprojectcoach.controller;

import at.fhtw.aiprojectcoach.dto.CreateProjectRequest;
import at.fhtw.aiprojectcoach.dto.ProjectResponse;
import at.fhtw.aiprojectcoach.exception.ResourceNotFoundException;
import at.fhtw.aiprojectcoach.service.ProjectService;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.ObjectMapper;

import java.time.LocalDateTime;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ProjectControllerTest {

    private final ProjectService projectService = Mockito.mock(ProjectService.class);
    private final MockMvc mockMvc = MockMvcBuilders.standaloneSetup(new ProjectController(projectService)).build();
    private final ObjectMapper objectMapper = new ObjectMapper();

    private final ProjectResponse campusConnect =
            new ProjectResponse(1L, "Campus Connect", "Study group app", LocalDateTime.now());

    @Test
    void createProjectReturnsCreatedProject() throws Exception {
        when(projectService.createProject(any(CreateProjectRequest.class))).thenReturn(campusConnect);

        mockMvc.perform(post("/api/projects")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new CreateProjectRequest("Campus Connect", "Study group app"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(1))
                .andExpect(jsonPath("$.name").value("Campus Connect"));
    }

    @Test
    void createProjectRejectsBlankName() throws Exception {
        mockMvc.perform(post("/api/projects")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateProjectRequest("  ", null))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void getAllProjectsReturnsList() throws Exception {
        when(projectService.getAllProjects()).thenReturn(List.of(campusConnect));

        mockMvc.perform(get("/api/projects"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].name").value("Campus Connect"));
    }

    @Test
    void getProjectByIdReturnsProject() throws Exception {
        when(projectService.getProjectById(1L)).thenReturn(campusConnect);

        mockMvc.perform(get("/api/projects/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Campus Connect"));
    }

    @Test
    void getProjectByIdReturns404WhenMissing() throws Exception {
        when(projectService.getProjectById(99L)).thenThrow(new ResourceNotFoundException("Project with id 99 not found"));

        mockMvc.perform(get("/api/projects/99"))
                .andExpect(status().isNotFound());
    }

    @Test
    void updateProjectReturnsUpdatedProject() throws Exception {
        ProjectResponse renamed = new ProjectResponse(1L, "Renamed", "New description", LocalDateTime.now());
        when(projectService.updateProject(eq(1L), any(CreateProjectRequest.class))).thenReturn(renamed);

        mockMvc.perform(put("/api/projects/1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "Renamed", "description": "New description"}"""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Renamed"))
                .andExpect(jsonPath("$.description").value("New description"));
    }

    @Test
    void updateProjectRejectsEmptyName() throws Exception {
        mockMvc.perform(put("/api/projects/1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "  ", "description": "x"}"""))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(projectService);
    }

    @Test
    void deleteProjectReturnsNoContent() throws Exception {
        mockMvc.perform(delete("/api/projects/1"))
                .andExpect(status().isNoContent());

        verify(projectService).deleteProject(1L);
    }

    @Test
    void deleteProjectReturnsNotFoundWhenMissing() throws Exception {
        doThrow(new ResourceNotFoundException("Project with id 99 not found"))
                .when(projectService).deleteProject(99L);

        mockMvc.perform(delete("/api/projects/99"))
                .andExpect(status().isNotFound());
    }
}
