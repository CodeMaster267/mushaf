/** For matching beginnings to endings: [words shown at the start, first word of the ending, end]. The app and the worker share it, so a question that was fair when it was made stays fair. */
export const ends = (n) => [Math.min(4, Math.floor(n / 2)), n - Math.min(3, n - Math.floor(n / 2)), n];
