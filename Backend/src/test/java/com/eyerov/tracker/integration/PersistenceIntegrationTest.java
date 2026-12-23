package com.eyerov.tracker.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.eyerov.tracker.equipment.Equipment;
import com.eyerov.tracker.equipment.EquipmentRepository;
import com.eyerov.tracker.equipment.EquipmentStatus;
import com.eyerov.tracker.equipment.EquipmentStatusHistory;
import com.eyerov.tracker.equipment.EquipmentStatusHistoryRepository;
import com.eyerov.tracker.equipment.EquipmentType;
import com.eyerov.tracker.equipment.EquipmentTypeRepository;
import com.eyerov.tracker.user.User;
import com.eyerov.tracker.user.UserRepository;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

@Transactional
class PersistenceIntegrationTest extends AbstractPostgresIntegrationTest {

    private static final String TEST_PASSWORD_HASH = "$2a$10$not.a.real.bcrypt.hash";

    @Autowired
    private EquipmentTypeRepository equipmentTypeRepository;

    @Autowired
    private EquipmentRepository equipmentRepository;

    @Autowired
    private EquipmentStatusHistoryRepository historyRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @BeforeEach
    void cleanCommittedMutableRows() {
        jdbcTemplate.update("DELETE FROM equipment_status_history");
        jdbcTemplate.update("DELETE FROM equipment");
    }

    @Test
    void liquibaseAppliesAllChangelogsAndSeedsEquipmentTypes() {
        List<String> names = equipmentTypeRepository.findAllByOrderByNameAsc().stream()
                .map(EquipmentType::getName)
                .toList();

        assertThat(names)
                .containsExactly("AUV", "Camera", "Manipulator", "ROV", "Sensor");

        Integer appliedChangesets = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM databasechangelog WHERE id IN (?, ?, ?)",
                Integer.class,
                "001-create-equipment-tables",
                "002-seed-equipment-types",
                "003-create-users-and-history-actor");

        assertThat(appliedChangesets).isEqualTo(3);
    }

    @Test
    void persistsEquipmentAndHistoryRowsWithActor() {
        EquipmentType rov = equipmentTypeRepository.findByName("ROV").orElseThrow();
        User actor = userRepository.saveAndFlush(
                new User("history-tester", TEST_PASSWORD_HASH));

        Equipment equipment = equipmentRepository.saveAndFlush(
                new Equipment("Titan ROV", rov, EquipmentStatus.AVAILABLE));

        assertThat(equipment.getId()).isNotNull();
        assertThat(equipment.getVersion()).isZero();
        assertThat(equipment.getCreatedAt()).isNotNull();
        assertThat(equipment.getUpdatedAt()).isNotNull();
        assertThat(equipment.getDeletedAt()).isNull();
        assertThat(equipmentRepository.findByIdAndDeletedAtIsNull(equipment.getId()))
                .isPresent();

        EquipmentStatusHistory created = historyRepository.saveAndFlush(
                new EquipmentStatusHistory(
                        equipment, null, EquipmentStatus.AVAILABLE, actor));
        EquipmentStatusHistory changed = historyRepository.saveAndFlush(
                new EquipmentStatusHistory(
                        equipment, EquipmentStatus.AVAILABLE, EquipmentStatus.IN_USE, actor));

        assertThat(created.getId()).isNotNull();
        assertThat(created.getChangedAt()).isNotNull();
        assertThat(created.getPreviousStatus()).isNull();
        assertThat(created.getNewStatus()).isEqualTo(EquipmentStatus.AVAILABLE);
        assertThat(created.getChangedBy().getUsername()).isEqualTo("history-tester");

        assertThat(changed.getId()).isNotEqualTo(created.getId());
        assertThat(changed.getPreviousStatus()).isEqualTo(EquipmentStatus.AVAILABLE);
        assertThat(changed.getNewStatus()).isEqualTo(EquipmentStatus.IN_USE);
        assertThat(historyRepository.findAll()).hasSize(2);
    }

    @Test
    void rejectsWhitespaceOnlyEquipmentName() {
        Long typeId = typeId("ROV");

        assertThatThrownBy(() -> jdbcTemplate.update(
                        "INSERT INTO equipment (name, type_id, status) VALUES (?, ?, ?)",
                        " \t ",
                        typeId,
                        "AVAILABLE"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void rejectsUnknownEquipmentStatus() {
        Long typeId = typeId("ROV");

        assertThatThrownBy(() -> jdbcTemplate.update(
                        "INSERT INTO equipment (name, type_id, status) VALUES (?, ?, ?)",
                        "Status Test ROV",
                        typeId,
                        "BROKEN"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void rejectsDuplicateEquipmentTypeName() {
        assertThatThrownBy(() -> jdbcTemplate.update(
                        "INSERT INTO equipment_types (name) VALUES (?)", "ROV"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void rejectsDuplicateUsername() {
        userRepository.saveAndFlush(new User("duplicate-user", TEST_PASSWORD_HASH));

        assertThatThrownBy(() -> jdbcTemplate.update(
                        "INSERT INTO users (username, password_hash) VALUES (?, ?)",
                        "duplicate-user",
                        TEST_PASSWORD_HASH))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void rejectsHistoryReferencingUnknownActor() {
        Long typeId = typeId("ROV");
        Long equipmentId = jdbcTemplate.queryForObject(
                "INSERT INTO equipment (name, type_id, status) VALUES (?, ?, ?) RETURNING id",
                Long.class,
                "No Actor ROV",
                typeId,
                "AVAILABLE");

        assertThatThrownBy(() -> jdbcTemplate.update(
                        "INSERT INTO equipment_status_history "
                                + "(equipment_id, previous_status, new_status, changed_by) "
                                + "VALUES (?, ?, ?, ?)",
                        equipmentId,
                        null,
                        "AVAILABLE",
                        999999L))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void rejectsDeletingUserReferencedByHistory() {
        EquipmentType rov = equipmentTypeRepository.findByName("ROV").orElseThrow();
        User actor = userRepository.saveAndFlush(
                new User("referenced-actor", TEST_PASSWORD_HASH));
        Equipment equipment = equipmentRepository.saveAndFlush(
                new Equipment("Protected Actor ROV", rov, EquipmentStatus.AVAILABLE));
        historyRepository.saveAndFlush(
                new EquipmentStatusHistory(equipment, null, EquipmentStatus.AVAILABLE, actor));

        assertThatThrownBy(() -> jdbcTemplate.update(
                        "DELETE FROM users WHERE id = ?", actor.getId()))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void rejectsDeletingEquipmentTypeStillReferencedByEquipment() {
        Long typeId = typeId("ROV");
        jdbcTemplate.update(
                "INSERT INTO equipment (name, type_id, status) VALUES (?, ?, ?)",
                "Referenced Type ROV",
                typeId,
                "AVAILABLE");

        assertThatThrownBy(() -> jdbcTemplate.update(
                        "DELETE FROM equipment_types WHERE id = ?", typeId))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void rejectsHardDeletingEquipmentWithHistory() {
        Long typeId = typeId("ROV");
        User actor = userRepository.saveAndFlush(
                new User("history-protector", TEST_PASSWORD_HASH));
        Long equipmentId = jdbcTemplate.queryForObject(
                "INSERT INTO equipment (name, type_id, status) VALUES (?, ?, ?) RETURNING id",
                Long.class,
                "History Protected ROV",
                typeId,
                "AVAILABLE");
        jdbcTemplate.update(
                "INSERT INTO equipment_status_history "
                        + "(equipment_id, previous_status, new_status, changed_by) "
                        + "VALUES (?, ?, ?, ?)",
                equipmentId,
                null,
                "AVAILABLE",
                actor.getId());

        assertThatThrownBy(() -> jdbcTemplate.update(
                        "DELETE FROM equipment WHERE id = ?", equipmentId))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private Long typeId(String name) {
        return equipmentTypeRepository.findByName(name).orElseThrow().getId();
    }
}
