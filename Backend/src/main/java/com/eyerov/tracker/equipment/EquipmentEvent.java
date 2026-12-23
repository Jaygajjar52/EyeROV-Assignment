package com.eyerov.tracker.equipment;

import com.eyerov.tracker.equipment.dto.EquipmentResponse;
import java.time.Instant;
import java.util.UUID;

/**
 * Immutable notification sent to connected clients after an equipment mutation commits.
 */
public record EquipmentEvent(
        String eventId,
        Type type,
        Long equipmentId,
        String name,
        Long typeId,
        EquipmentStatus status,
        long version,
        String actor,
        Instant occurredAt) {

    public enum Type {
        CREATED,
        UPDATED,
        DELETED
    }

    public static EquipmentEvent created(EquipmentResponse equipment, String actor) {
        return from(equipment, Type.CREATED, actor);
    }

    public static EquipmentEvent updated(EquipmentResponse equipment, String actor) {
        return from(equipment, Type.UPDATED, actor);
    }

    public static EquipmentEvent deleted(Equipment equipment, String actor) {
        return new EquipmentEvent(
                UUID.randomUUID().toString(),
                Type.DELETED,
                equipment.getId(),
                equipment.getName(),
                equipment.getType().getId(),
                equipment.getStatus(),
                equipment.getVersion(),
                actor,
                Instant.now());
    }

    private static EquipmentEvent from(EquipmentResponse equipment, Type type, String actor) {
        return new EquipmentEvent(
                UUID.randomUUID().toString(),
                type,
                equipment.id(),
                equipment.name(),
                equipment.typeId(),
                equipment.status(),
                equipment.version(),
                actor,
                Instant.now());
    }
}
