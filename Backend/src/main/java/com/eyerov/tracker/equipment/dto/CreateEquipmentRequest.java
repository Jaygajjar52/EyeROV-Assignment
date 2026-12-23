package com.eyerov.tracker.equipment.dto;

import com.eyerov.tracker.equipment.EquipmentStatus;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record CreateEquipmentRequest(
        @NotBlank(message = "Name is required.")
        @Size(max = 100, message = "Name must be at most 100 characters.")
        String name,

        @NotNull(message = "Equipment type is required.")
        @Positive(message = "Equipment type id must be positive.")
        Long typeId,

        EquipmentStatus status) {
}
