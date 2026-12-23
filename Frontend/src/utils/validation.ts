export interface EquipmentFormFieldErrors {
  name?: string;
  typeId?: string;
  status?: string;
  version?: string;
}

export interface EquipmentFormValues {
  name: string;
  typeId: string;
}

export function validateEquipmentForm(values: EquipmentFormValues): EquipmentFormFieldErrors {
  const errors: EquipmentFormFieldErrors = {};
  const trimmedName = values.name.trim();
  if (!trimmedName) {
    errors.name = 'Name is required.';
  } else if (trimmedName.length > 100) {
    errors.name = 'Name must be at most 100 characters.';
  }

  if (!values.typeId) {
    errors.typeId = 'Equipment type is required.';
  } else {
    const parsedTypeId = Number(values.typeId);
    if (!Number.isInteger(parsedTypeId) || parsedTypeId <= 0) {
      errors.typeId = 'Select a valid equipment type.';
    }
  }
  return errors;
}
