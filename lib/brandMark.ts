// Official rapoX brand assets. Dark lockup/mark sit on dark themes; light
// versions sit on Daylight and Paper. The favicon is the filled app icon.

export const BRAND_PURPLE = "#8200ff";

export const BRAND_ASSETS = {
  lockupDark: "/brand/rapox-lockup-dark.png",
  lockupLight: "/brand/rapox-lockup-light.png",
  markDark: "/brand/rapox-mark-dark.png",
  markLight: "/brand/rapox-mark-light.png",
  favicon: "/brand/rapox-favicon-512.png",
} as const;

export function isLightBrandTheme(theme: string | null | undefined): boolean {
  return theme === "light" || theme === "light-dull";
}

export function brandLockupSrc(theme?: string | null): string {
  return isLightBrandTheme(theme) ? BRAND_ASSETS.lockupLight : BRAND_ASSETS.lockupDark;
}

export function brandMarkSrc(theme?: string | null): string {
  return isLightBrandTheme(theme) ? BRAND_ASSETS.markLight : BRAND_ASSETS.markDark;
}
