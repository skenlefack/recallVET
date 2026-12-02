import i18n from '../i18n';

// Messages are translated when the validator runs, in the current language
export const validateRequired = (value, fieldName) => {
  if (!value || (typeof value === 'string' && !value.trim())) {
    return i18n.t('ui.validation.required', { field: fieldName });
  }
  return null;
};

export const validateEmail = (value) => {
  if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return i18n.t('ui.validation.email');
  }
  return null;
};

export const validatePhone = (value) => {
  if (value && !/^[\d\s\+\-\(\)]{6,20}$/.test(value)) {
    return i18n.t('ui.validation.phone');
  }
  return null;
};

export const validateMinLength = (value, min, fieldName) => {
  if (value && value.length < min) {
    return i18n.t('ui.validation.minLength', { field: fieldName, min });
  }
  return null;
};

export const validateForm = (data, rules) => {
  const errors = {};
  for (const [field, validators] of Object.entries(rules)) {
    for (const validator of validators) {
      const error = validator(data[field]);
      if (error) {
        errors[field] = error;
        break;
      }
    }
  }
  return errors;
};
