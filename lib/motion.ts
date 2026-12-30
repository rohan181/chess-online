/** How long a piece takes to cross the 3D board, in ms. Sounds are timed to match. */
export const travelTime = (squares: number) => 320 + Math.min(squares, 7) * 45;
/** The point in that journey when a captured piece is struck. */
export const STRIKE = 0.72;
/** How long a piece slides on the 2D board, in ms. The same as .slide in globals.css. */
export const SLIDE = 240;
