package at.fhtw.aiprojectcoach.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateProjectMemberRequest(

        @NotBlank
        @Size(max = 150)
        String name

) {
}