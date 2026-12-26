import {describe, expect, it} from 'vitest';
import {validateRegisterForm} from './registerForm';

const valid = {
  firstName: 'Jane',
  lastName: 'Doe',
  email: 'jane@example.com',
  password: 'password1',
  consentAccepted: true,
};

describe('validateRegisterForm', () => {
  it('accepts a complete parent registration form', () => {
    expect(validateRegisterForm(valid)).toBeNull();
  });

  it('rejects empty required fields', () => {
    expect(validateRegisterForm({...valid, firstName: '  '})).toBe(
      'Please fill in all fields.',
    );
  });

  it('rejects an email without @', () => {
    expect(validateRegisterForm({...valid, email: 'jane.example.com'})).toBe(
      'Enter a valid email address.',
    );
  });

  it('rejects a password shorter than 8 characters', () => {
    expect(validateRegisterForm({...valid, password: 'short'})).toBe(
      'Password must be at least 8 characters.',
    );
  });

  it('requires parental monitoring consent', () => {
    expect(validateRegisterForm({...valid, consentAccepted: false})).toBe(
      'Please confirm lawful parental monitoring with informed consent.',
    );
  });
});
