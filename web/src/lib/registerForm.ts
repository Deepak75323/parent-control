export type RegisterFormInput = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  consentAccepted: boolean;
};

export function validateRegisterForm(input: RegisterFormInput): string | null {
  if (
    !input.firstName.trim() ||
    !input.lastName.trim() ||
    !input.email.trim() ||
    !input.password
  ) {
    return 'Please fill in all fields.';
  }
  if (!input.email.includes('@')) {
    return 'Enter a valid email address.';
  }
  if (input.password.length < 8) {
    return 'Password must be at least 8 characters.';
  }
  if (!input.consentAccepted) {
    return 'Please confirm lawful parental monitoring with informed consent.';
  }
  return null;
}
