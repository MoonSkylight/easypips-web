/**
 * EasyPips free mode — default ON.
 * Signals are free and fully unlocked; paid/coin and sign-up/login UI is hidden.
 * Set NEXT_PUBLIC_FREE_MODE=false to restore the paid coin experience.
 */
export const FREE_MODE = process.env.NEXT_PUBLIC_FREE_MODE !== "false";
