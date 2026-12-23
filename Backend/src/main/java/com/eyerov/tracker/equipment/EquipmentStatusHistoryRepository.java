package com.eyerov.tracker.equipment;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface EquipmentStatusHistoryRepository
        extends JpaRepository<EquipmentStatusHistory, Long> {

    @EntityGraph(attributePaths = "changedBy")
    Page<EquipmentStatusHistory> findByEquipmentId(Long equipmentId, Pageable pageable);
}
