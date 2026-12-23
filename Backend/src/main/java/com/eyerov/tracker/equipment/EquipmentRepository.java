package com.eyerov.tracker.equipment;

import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface EquipmentRepository extends JpaRepository<Equipment, Long> {

    @EntityGraph(attributePaths = "type")
    Optional<Equipment> findByIdAndDeletedAtIsNull(Long id);

    @Query(value = """
            select e from Equipment e
            join fetch e.type t
            where e.deletedAt is null
              and (:status is null or e.status = :status)
              and (:typeId is null or t.id = :typeId)
              and (:search is null or locate(lower(cast(:search as string)), lower(e.name)) > 0)
            """,
            countQuery = """
            select count(e) from Equipment e
            where e.deletedAt is null
              and (:status is null or e.status = :status)
              and (:typeId is null or e.type.id = :typeId)
              and (:search is null or locate(lower(cast(:search as string)), lower(e.name)) > 0)
            """)
    Page<Equipment> search(
            @Param("status") EquipmentStatus status,
            @Param("typeId") Long typeId,
            @Param("search") String search,
            Pageable pageable);
}
