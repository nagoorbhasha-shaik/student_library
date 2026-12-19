import React from 'react';

function icon(paths) {
  function Icon({ size = 24, strokeWidth = 2 }) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {paths.map(path => <path key={path} d={path} />)}
      </svg>
    );
  }
  return Icon;
}

const openBook = 'M12 7c-2.5-2.5-6-3.2-10-2v14c4-1.2 7.5-.5 10 2 2.5-2.5 6-3.2 10-2V5c-4-1.2-7.5-.5-10 2v14';
const users = 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M17 15a5 5 0 0 1 5 5v1 M17 3a4 4 0 0 1 0 8';
const circle = 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z';

export const ArrowDownLeft = icon(['M17 7 7 17 M7 8v9h9']);
export const ArrowDownToLine = icon(['M12 3v13m-5-5 5 5 5-5 M4 21h16']);
export const ArrowUpRight = icon(['M7 17 17 7 M7 7h10v10']);
export const BookOpen = icon([openBook]);
export const BookOpenCheck = icon([openBook, 'm5 11 2 2 3-3']);
export const CheckCircle2 = icon([circle, 'm8 12 3 3 5-6']);
export const ChevronDown = icon(['m6 9 6 6 6-6']);
export const ChevronLeft = icon(['m15 6-6 6 6 6']);
export const ChevronRight = icon(['m9 6 6 6-6 6']);
export const CircleAlert = icon([circle, 'M12 7v5m0 4h.01']);
export const Compass = icon([circle, 'm16 8-2 6-6 2 2-6 6-2Z']);
export const GraduationCap = icon(['m2 9 10-5 10 5-10 5-10-5Z M6 11v6l6 3 6-3v-6m4-2v7']);
export const LibraryBig = icon(['M3 4h4v16H3z M10 4h4v16h-4z M16 5l4-1 4 15-4 1z']);
export const Search = icon(['M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z M15 15l5 5']);
export const Users = icon([users, 'M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z']);
export const X = icon(['m6 6 12 12 M18 6 6 18']);
