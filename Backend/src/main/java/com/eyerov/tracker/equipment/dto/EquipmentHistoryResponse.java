package com.eyerov.tracker.equipment.dto;

import com.eyerov.tracker.equipment.EquipmentStatus;
import com.eyerov.tracker.equipment.EquipmentStatusHistory;
import java.time.Instant;

public record EquipmentHistoryResponse(
        Long id,
        Long equipmentId,
        EquipmentStatus previousStatus,
        EquipmentStatus newStatus,
        String changedBy,
        Instant changedAt) {

    public static EquipmentHistoryResponse from(EquipmentStatusHistory history) {
        return new EquipmentHistoryResponse(
                history.getId(),
                history.getEquipment().getId(),
                history.getPreviousStatus(),
                history.getNewStatus(),
                history.getChangedBy().getUsername(),
                history.getChangedAt());
    }
}
