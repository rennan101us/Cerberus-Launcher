export const RIGHT_STICK_DEADZONE = 0.18;

export function applyRightStickCurve(
  rawValue: number,
  deadzone = RIGHT_STICK_DEADZONE
): number {
  const abs = Math.abs(rawValue);
  if (abs <= deadzone) return 0;
  const normalized = Math.min(1, (abs - deadzone) / (1 - deadzone));
  return Math.sign(rawValue) * normalized * normalized;
}
