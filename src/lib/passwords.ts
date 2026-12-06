/** Password rules, matching the server: at least 10 characters with upper case, lower case and a digit. */
export function passwordProblems(p: string): string[] {
  const out: string[] = [];
  if (p.length < 10) out.push('at least 10 characters');
  if (!/[a-z]/.test(p)) out.push('a lower-case letter');
  if (!/[A-Z]/.test(p)) out.push('an upper-case letter');
  if (!/\d/.test(p)) out.push('a number');
  return out;
}
