/** Drawn here rather than typed as emoji, so they look the same on every phone. */
const svg = (inside: string) => `<svg viewBox="0 0 40 40" aria-hidden="true">${inside}</svg>`;
const line = (d: string, more = '') => `<path d="${d}" fill="none" stroke="#5b3a1a" stroke-width="4.200" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
export const ICON = {
  play: svg('<path d="M13 8.500v23a1.500 1.500 0 0 0 2.300 1.300l18-11.500a1.500 1.500 0 0 0 0-2.600l-18-11.500A1.500 1.500 0 0 0 13 8.500z" fill="#5b3a1a" stroke="#5b3a1a" stroke-width="3" stroke-linejoin="round"/>'),
  pause: svg('<path d="M14 11v18M26 11v18" stroke="#5b3a1a" stroke-width="6.500" stroke-linecap="round"/>'),
  again: svg(line('M31 20a11 11 0 1 1-3.500-8') + '<path d="M30.500 5v9h-9z" fill="#5b3a1a" stroke="#5b3a1a" stroke-width="2" stroke-linejoin="round"/>'),
  map: svg('<path d="m5 11 10-4 10 4 10-4v22l-10 4-10-4-10 4z" fill="#a8cf7c" stroke="#5b3a1a" stroke-width="3" stroke-linejoin="round"/><path d="M15 7v22M25 11v22" stroke="#5b3a1a" stroke-width="2"/><path d="M9 25q4-6 9-5t12-7" fill="none" stroke="#e5482f" stroke-width="3" stroke-dasharray="1 5" stroke-linecap="round"/>'),
  settings: svg(line('M6 12h28M6 28h28') + '<circle cx="26" cy="12" r="5" fill="#ffc53d" stroke="#5b3a1a" stroke-width="3"/><circle cx="14" cy="28" r="5" fill="#ffc53d" stroke="#5b3a1a" stroke-width="3"/>'),
  sound: svg('<path d="M5 15h7l9-7v24l-9-7H5z" fill="#5b3a1a" stroke="#5b3a1a" stroke-width="2.500" stroke-linejoin="round"/>' + line('M27 15q4 5 0 10M32 11q7 9 0 18', 'style="stroke-width:3.400"')),
  camera: svg('<rect x="4" y="13" width="23" height="19" rx="5" fill="#5b3a1a"/><path d="m28 20 8-5v15l-8-5z" fill="#5b3a1a" stroke="#5b3a1a" stroke-width="2" stroke-linejoin="round"/><circle cx="11" cy="8" r="4.500" fill="#5b3a1a"/><circle cx="21" cy="8" r="4.500" fill="#5b3a1a"/>'),
  close: svg(line('M11 11l18 18M29 11 11 29', 'style="stroke-width:5.500"')),
  key: svg('<g fill="none" stroke="#a86a12" stroke-width="7.500" stroke-linejoin="round" stroke-linecap="round"><circle cx="13" cy="14" r="6.500"/><path d="m18 19 14 14M27 28l4-4M31 32l3-3"/></g><g fill="none" stroke="#ffc53d" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"><circle cx="13" cy="14" r="6.500"/><path d="m18 19 14 14M27 28l4-4M31 32l3-3"/></g>'),
  star: svg('<path d="m20 4 4.900 10.300 11.300 1.500-8.300 7.800 2.100 11.200-10-5.500-10 5.500 2.100-11.200-8.300-7.800 11.300-1.500z" fill="#ffc53d" stroke="#a86a12" stroke-width="2.500" stroke-linejoin="round"/>'),
} as const;
