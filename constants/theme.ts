// Zouza design system.
//
// Layout, spacing, type scale and neutrals follow the Airbnb mobile app
// (white canvas, near-black text, hairline dividers, 8/12px radii, pill
// search bar, gradient primary button). The accent is Zouza's coral / orange /
// red scale; `palette` below is the only thing to change to re-skin it.
// The brand mark is components/brand/ZMark.tsx — never a sparkles icon.

/** Coral to red. White text is readable (4.5:1) from 500 down; on 50–200 use 600 or darker for text. */
export const palette = {
  50: "#FFF4F0",
  100: "#FFE5DD",
  200: "#FFCABB",
  300: "#FFA68F",
  400: "#FF7657",
  500: "#D73817",
  600: "#BF3013",
  700: "#9C2710",
  800: "#7A2110",
  900: "#541A12",
  950: "#300D08",
} as const;

export const brand = {
  name: "Zouza",
  /** The assistant goes by the product's name. */
  assistant: "Zouza",
  /** 500: the active tab, saved hearts, the voice orb, selected controls, emphasised links. */
  primary: palette[500],
  /** 600: pressed, and accent text on light tints. */
  primaryDark: palette[600],
  /** 100: tinted chips and icon circles. */
  primaryLight: palette[100],
  /** 900: dark bands. */
  primaryDeep: palette[900],
  /** Orange, for map clusters and highlights. Always with dark text (5.7:1); white on it is unreadable. */
  accent: "#F97316",
  /** Behind the globe in the intro: near-black, with a trace of the warm palette. */
  space: "#0B0708",
  /** Three-stop gradient on primary buttons. White text is at least 4.5:1 on every stop, so #E4502A (3.8:1) became #D93C1A. */
  gradient: ["#D93C1A", palette[500], palette[600]] as const,
};

export const colors = {
  // Brand
  primary: brand.primary,
  primaryDark: brand.primaryDark,
  primaryLight: brand.primaryLight,
  primaryDeep: brand.primaryDeep,
  accent: brand.accent,
  /** The faintest tint: selected rows and tiles. */
  primaryTint: palette[50],
  /** Border of a control resting on white that belongs to the brand (price markers). */
  primaryBorder: palette[300],

  // Canvas
  white: "#FFFFFF",
  black: "#000000",
  bg: "#FFFFFF",
  bgSecondary: "#F7F7F7",
  bgTertiary: "#EBEBEB",

  // Text
  text: "#222222",
  textSecondary: "#6A6A6A",
  textTertiary: "#B0B0B0",
  textInverse: "#FFFFFF",

  // Lines
  border: "#DDDDDD",
  borderStrong: "#222222",
  divider: "#EBEBEB",

  // Interaction
  /** Keyboard focus ring. */
  focus: palette[700],
  /** Fill of a solid control that can't be used right now. */
  disabled: "#B0B0B0",

  // Status
  success: "#008A05",
  successLight: "#E6F4E7",
  /** A wine red, apart from the brand's orange-red. Never colour alone: pair it with an icon or words. */
  error: "#A3123A",
  warning: "#E07912",

  // Overlays
  scrim: "rgba(0,0,0,0.5)",
  overlayPill: "rgba(34,34,34,0.65)",
  /** The approximate-area circle on maps (500 at 18% and 60%). */
  mapArea: "rgba(215,56,23,0.18)",
  mapAreaLine: "rgba(215,56,23,0.6)",
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

// Softer than Airbnb's web: controls 12, photos and cards 16, sheets 28.
export const radius = {
  xs: 6,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 28,
  pill: 999,
} as const;

/** Timings and springs shared by every animated control. */
export const motion = {
  /** Spring used while a control is held down: quick and slightly firm. */
  springPress: { damping: 18, stiffness: 320, mass: 0.6 },
  /** Spring used on release: softer, with a hint of overshoot. */
  springRelease: { damping: 14, stiffness: 220, mass: 0.7 },
  /** "Watery" spring: low stiffness, visible overshoot — hearts, tab underline, reveals. */
  springWater: { damping: 11, stiffness: 150, mass: 0.9 },
  /** Fade/ease-in duration for content arriving on screen (ms). */
  reveal: 360,
  /** Stagger between neighbouring items (ms). */
  stagger: 60,
  /** Cross-fade for images as they load (ms). */
  image: 320,
  /** Small state changes that should feel immediate: focus rings, toggles (ms). */
  quick: 180,
  /** One view giving way to another: wizard steps, map and list, panels resizing (ms). */
  swap: 240,
} as const;

// Airbnb Cereal is proprietary; the system font (SF Pro / Roboto) is used
// with Cereal's sizes, weights and tight tracking.
export const typography = {
  display: { fontSize: 32, lineHeight: 36, fontWeight: "700" as const, letterSpacing: -0.6 },
  h1: { fontSize: 26, lineHeight: 30, fontWeight: "600" as const, letterSpacing: -0.4 },
  h2: { fontSize: 22, lineHeight: 26, fontWeight: "600" as const, letterSpacing: -0.3 },
  h3: { fontSize: 18, lineHeight: 22, fontWeight: "600" as const, letterSpacing: -0.2 },
  h4: { fontSize: 16, lineHeight: 20, fontWeight: "600" as const },
  body: { fontSize: 16, lineHeight: 24, fontWeight: "400" as const },
  bodyMedium: { fontSize: 16, lineHeight: 24, fontWeight: "500" as const },
  bodyBold: { fontSize: 16, lineHeight: 24, fontWeight: "600" as const },
  small: { fontSize: 14, lineHeight: 18, fontWeight: "400" as const },
  smallMedium: { fontSize: 14, lineHeight: 18, fontWeight: "500" as const },
  smallBold: { fontSize: 14, lineHeight: 18, fontWeight: "600" as const },
  micro: { fontSize: 12, lineHeight: 16, fontWeight: "400" as const },
  microBold: { fontSize: 12, lineHeight: 16, fontWeight: "600" as const },
  tab: { fontSize: 10, lineHeight: 12, fontWeight: "500" as const },
};

// Soft, wide, low-opacity shadows: things look lifted, never outlined.
export const shadow = {
  // Search pill / floating controls
  search: {
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 3,
  },
  // Small white pills on top of photos (badges, heart)
  float: {
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 2,
  },
  // Elevated cards (profile card, host card)
  card: {
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
    elevation: 4,
  },
  // Sticky bars
  bar: {
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.05,
    shadowRadius: 14,
    elevation: 8,
  },
  // Photo cards: a soft pool of shadow under the image so it sits above the page
  lift: {
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 18,
    elevation: 5,
  },
  // Tab bar: replaces the hairline so the bar floats on the content
  tabBar: {
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.05,
    shadowRadius: 16,
    elevation: 10,
  },
};

export const layout = {
  screenPadding: 24,
  /** The tab bar floats over the content (glass), so scroll views pad their bottom by this much. */
  tabBarHeight: 84,
  buttonHeight: 48,
  controlHeight: 44,
};

export const theme = { palette, brand, colors, spacing, radius, typography, shadow, layout };
export type Theme = typeof theme;
