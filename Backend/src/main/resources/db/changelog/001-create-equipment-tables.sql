--liquibase formatted sql

--changeset eyerov:001-create-equipment-tables
CREATE TABLE equipment_types (
    id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name VARCHAR(50) NOT NULL,
    CONSTRAINT uq_equipment_types_name UNIQUE (name),
    CONSTRAINT chk_equipment_types_name_not_blank CHECK (name ~ '\S')
);

CREATE TABLE equipment (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name       VARCHAR(100) NOT NULL,
    type_id    BIGINT       NOT NULL,
    status     VARCHAR(20)  NOT NULL,
    version    BIGINT       NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ,
    CONSTRAINT fk_equipment_type FOREIGN KEY (type_id)
        REFERENCES equipment_types (id) ON DELETE RESTRICT,
    CONSTRAINT chk_equipment_name_not_blank CHECK (name ~ '\S'),
    CONSTRAINT chk_equipment_status CHECK
        (status IN ('AVAILABLE', 'IN_USE', 'MAINTENANCE', 'RETIRED'))
);

CREATE INDEX idx_equipment_status_active
    ON equipment (status) WHERE deleted_at IS NULL;

CREATE INDEX idx_equipment_type_active
    ON equipment (type_id) WHERE deleted_at IS NULL;

CREATE TABLE equipment_status_history (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    equipment_id    BIGINT      NOT NULL,
    previous_status VARCHAR(20),
    new_status      VARCHAR(20) NOT NULL,
    changed_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT fk_equipment_status_history_equipment FOREIGN KEY (equipment_id)
        REFERENCES equipment (id) ON DELETE RESTRICT,
    CONSTRAINT chk_equipment_status_history_previous_status CHECK
        (previous_status IS NULL OR previous_status IN ('AVAILABLE', 'IN_USE', 'MAINTENANCE', 'RETIRED')),
    CONSTRAINT chk_equipment_status_history_new_status CHECK
        (new_status IN ('AVAILABLE', 'IN_USE', 'MAINTENANCE', 'RETIRED'))
);

CREATE INDEX idx_equipment_history_equipment_changed
    ON equipment_status_history (equipment_id, changed_at DESC);

--rollback DROP TABLE equipment_status_history;
--rollback DROP TABLE equipment;
--rollback DROP TABLE equipment_types;
