export interface RedistCheck {
  name: string;
  check: () => boolean;
}
