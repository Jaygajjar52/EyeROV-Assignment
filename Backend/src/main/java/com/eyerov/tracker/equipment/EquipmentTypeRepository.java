package com.eyerov.tracker.equipment;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface EquipmentTypeRepository extends JpaRepository<EquipmentType, Long> {

    Optional<EquipmentType> findByName(String name);

    List<EquipmentType> findAllByOrderByNameAsc();
}
