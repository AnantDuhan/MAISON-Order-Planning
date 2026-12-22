const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const PLACES = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

/** 3 -> "three"; past ten, the figure. */
export const inWords = n => NUMBERS[n] ?? String(n);

/** 4 -> "fourth"; past ten, "last". */
export const ordinal = n => PLACES[n] ?? 'last';

export const capital = text => text.charAt(0).toUpperCase() + text.slice(1);
