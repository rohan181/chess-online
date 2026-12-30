const PHONE = "(pointer: coarse) and (max-width: 860px), (pointer: coarse) and (max-height: 540px)";

export const isStandalone = () => matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches;
/** iPhones have no full screen for web pages, except when opened from the Home Screen. */
export const isIPhone = () => /iPhone|iPod/.test(navigator.userAgent);

/** Hides the browser's bars on a phone. Has to be called straight from a tap. */
export function fillPhoneScreen() {
  if (!document.fullscreenEnabled || document.fullscreenElement || !matchMedia(PHONE).matches) return;
  document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
}
