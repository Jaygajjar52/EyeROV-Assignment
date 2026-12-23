--liquibase formatted sql

--changeset eyerov:003-create-users-and-history-actor
CREATE TABLE users (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username      VARCHAR(50)  NOT NULL,
    password_hash VARCHAR(100) NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_users_username UNIQUE (username),
    CONSTRAINT chk_users_username_not_blank CHECK (username ~ '\S'),
    CONSTRAINT chk_users_password_hash_not_blank CHECK (password_hash ~ '\S')
);

ALTER TABLE equipment_status_history
    ADD COLUMN changed_by BIGINT NOT NULL;

ALTER TABLE equipment_status_history
    ADD CONSTRAINT fk_equipment_status_history_changed_by
        FOREIGN KEY (changed_by) REFERENCES users (id) ON DELETE RESTRICT;

--rollback ALTER TABLE equipment_status_history DROP CONSTRAINT fk_equipment_status_history_changed_by;
--rollback ALTER TABLE equipment_status_history DROP COLUMN changed_by;
--rollback DROP TABLE users;
