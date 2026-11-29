export function homeFor(role: 'patient' | 'caregiver' | undefined) {
  return role === 'caregiver' ? '/people' : '/today';
}
