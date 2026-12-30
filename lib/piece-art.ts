import type { ShapePart } from "./piece-shapes";

/* The pieces, on a 45 by 45 grid. Drawn as they are in 2D, and carved into the easy-to-read 3D pieces. */

/** A turned ring, centred on the piece. */
const ring = (y: number, half: number, tall: number): ShapePart => ({
  path: `M${22.5 - half} ${y}h${2 * half}a${tall / 2} ${tall / 2} 0 0 1 0 ${tall}h${-2 * half}a${tall / 2} ${tall / 2} 0 0 1 0-${tall}z`,
});
const jewels = [16.5, 22.5, 28.5].map((x): ShapePart => ({ circle: [x, 27, 0.75], as: "mark" }));

/** Every piece stands on this, drawn last. */
const STAND: ShapePart[] = [
  { path: "M12.3 36c-.2-3 2.5-3.2 3.7-5h13c1.2 1.8 3.9 2 3.7 5z" },
  { path: "M10.8 35.2h23.4c1.4 0 2.1.8 2.1 2v1.1c0 .8-.4 1.2-1.2 1.2H9.9c-.8 0-1.2-.4-1.2-1.2v-1.1c0-1.2.7-2 2.1-2z" },
];

const FIGURES: Record<string, ShapePart[]> = {
  p: [
    { path: "M19.4 19c.3 5.8-1.9 9-4.6 12h15.4c-2.7-3-4.9-6.2-4.6-12z" },
    { circle: [22.5, 12.2, 5.9] },
    ring(17.6, 5.4, 2.4),
  ],
  r: [
    { path: "M16 16.5h13l1.6 14.5H14.4z" },
    { path: "M11.6 5.2h5v3.5H20V5.2h5v3.5h3.4V5.2h5v6.2L31 14.3H14l-2.4-2.9z" },
    { path: "M13.6 11h17.8", as: "line" },
    ring(14.2, 8, 2.6),
  ],
  n: [
    { path: "M13.3 31.5c0-7.8 7.8-9.6 7.3-16.3-1.5 3-4 3.6-6.5 5.6-1.6 1.2-4 1.4-5.2-.6-.9-1.6.2-3.1 1.2-4.6l4.4-6.7.5-5.4 4.6 3.7c9.6.4 14.9 8.3 14.2 24.3z" },
    { path: "M23 9.6c6 3 7.8 9.6 7.6 19.6M26.6 11.6c-.2 1.8-1 3-2.4 3.8M29.2 15.6c-.4 1.8-1.4 3.1-3 3.9M30.4 20.6c-.6 1.8-1.7 3-3.4 3.6", as: "line" },
    { path: "M11 20.4c1.1.1 2-.3 2.8-1.1", as: "line" },
    { circle: [17.7, 11.7, 1], as: "mark" },
    { circle: [11, 17.8, 0.55], as: "mark" },
  ],
  b: [
    { path: "M19 24.5c.1 3-1.7 4.8-3.6 6.5h14.2c-1.9-1.7-3.7-3.5-3.6-6.5z" },
    { circle: [22.5, 5, 2.2] },
    { path: "M22.5 6.8c-5.1 4-7.5 7.8-7.5 11.3 0 2 .8 3.4 2.3 4.5h10.4c1.5-1.1 2.3-2.5 2.3-4.5 0-3.5-2.4-7.3-7.5-11.3z" },
    { path: "M22.5 12v7.6M18.9 15.5h7.2", as: "line" },
    ring(22.2, 6.6, 2.5),
  ],
  q: [
    { path: "M14 26 8.3 11.6l6.7 7L17.3 8l5.2 10L27.7 8 30 18.600l6.7-7L31 26z" },
    { circle: [7.9, 10, 2] },
    { circle: [17.2, 6.3, 2] },
    { circle: [27.8, 6.3, 2] },
    { circle: [37.1, 10, 2] },
    { path: "M15.6 28h13.800l1.6 3.500H14z" },
    ring(25.5, 9, 3),
    ...jewels,
  ],
  k: [
    { path: "M21.2 2.400h2.600v2.500h2.500v2.500h-2.500v4h-2.600v-4h-2.500V4.900h2.500z" },
    { path: "M22.5 10.500c-2.7 0-4.1 2.5-3.2 5.300l3.2 6.7 3.2-6.700c.9-2.8-.5-5.3-3.2-5.300z" },
    { path: "M14 26c-1.4-3.9-6.6-6-5.2-10.6 1.4-4.2 8.8-4.7 13.7 3 4.9-7.7 12.3-7.2 13.7-3C37.6 20 32.4 22.1 31 26z" },
    { path: "M13.9 22.600c-2-2-3.2-3.7-2.5-5.5 1-2.2 4.9-1.9 8.4 3.200M31.1 22.600c2-2 3.2-3.7 2.5-5.5-1-2.2-4.9-1.9-8.4 3.2", as: "line" },
    { path: "M15.6 28h13.800l1.6 3.500H14z" },
    ring(25.5, 9, 3),
    ...jewels,
  ],
};

export const ART: Record<string, ShapePart[]> = Object.fromEntries(
  Object.entries(FIGURES).map(([type, parts]) => [type, [...parts, ...STAND]]),
);
