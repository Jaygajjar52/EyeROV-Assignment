package com.eyerov.tracker.equipment.dto;

import com.eyerov.tracker.equipment.Equipment;
import com.eyerov.tracker.equipment.EquipmentStatus;
import java.time.Instant;

public record EquipmentResponse(
        Long id,
        String name,
        Long typeId,
        String typeName,
        EquipmentStatus status,
        long version,
        Instant createdAt,
        Instant updatedAt) {

    public static EquipmentResponse from(Equipment equipment) {
        return new EquipmentResponse(
                equipment.getId(),
                equipment.getName(),
                equipment.getType().getId(),
                equipment.getType().getName(),
                equipment.getStatus(),
                equipment.getVersion(),
                equipment.getCreatedAt(),
                equipment.getUpdatedAt());
    }
}
