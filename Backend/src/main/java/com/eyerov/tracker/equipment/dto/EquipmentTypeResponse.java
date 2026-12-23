package com.eyerov.tracker.equipment.dto;

import com.eyerov.tracker.equipment.EquipmentType;

public record EquipmentTypeResponse(Long id, String name) {

    public static EquipmentTypeResponse from(EquipmentType type) {
        return new EquipmentTypeResponse(type.getId(), type.getName());
    }
}
