--liquibase formatted sql

--changeset eyerov:002-seed-equipment-types
INSERT INTO equipment_types (name) VALUES
    ('AUV'),
    ('Camera'),
    ('Manipulator'),
    ('ROV'),
    ('Sensor');

--rollback DELETE FROM equipment_types WHERE name IN ('AUV', 'Camera', 'Manipulator', 'ROV', 'Sensor');
