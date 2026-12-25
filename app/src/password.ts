// AUTH-09: at least 8 characters, one letter and one number.
// Keep in step with web/lib/password.ts and supabase/config.toml.
export function passwordOk(password: string): boolean {
  return password.length >= 8 && /[A-Za-z]/.test(password) && /[0-9]/.test(password);
}
