import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cx } from './cx';

/*
 * The one layer behind every box that opens above the screen (owner 2026-12-29): a dialog, a PIN box, a form, a confirmation,
 * a side panel, the search and the phone menu. While one is open
 *   - nothing of the page behind can be seen: the backdrop is a full colour (--cm-backdrop in tokens.css, never see-through)
 *   - the page behind does not scroll, and is at the same place when the last box closes
 *   - Escape closes only the box on top
 * It is drawn in <body>, so no parent (the sticky header, a transform, a filter) can cut it off or paint over it.
 * A new box uses Modal, Drawer or this; server/lib/overlays.test.ts fails on a box that brings its own layer.
 */

/** Open boxes, newest last. */
const openBoxes: symbol[] = [];

function useEscape(onClose?: () => void) {
  const me = useRef<symbol>(Symbol('overlay'));
  // The place in the stack depends only on opening and closing, not on a new onClose function on every render
  useEffect(() => {
    const id = me.current;
    openBoxes.push(id);
    return () => {
      openBoxes.splice(openBoxes.lastIndexOf(id), 1);
    };
  }, []);
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || openBoxes[openBoxes.length - 1] !== me.current) return;
      e.stopImmediatePropagation(); // closing the top one must not let the one below see the same key press
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
}

let locks = 0;

/** Safari on iPhone ignores overflow: hidden on the page now and then: a finger may only move what scrolls inside the box. */
function onTouchMove(e: TouchEvent) {
  if (e.touches.length > 1 || (window.visualViewport?.scale ?? 1) > 1) return; // zooming, or moving around while zoomed in
  for (let el = e.target instanceof Element ? e.target : null; el && el !== document.body; el = el.parentElement) {
    if (el.matches('input[type="range"]')) return;
    const s = getComputedStyle(el);
    if (/auto|scroll/.test(s.overflowY) && el.scrollHeight > el.clientHeight) return;
    if (/auto|scroll/.test(s.overflowX) && el.scrollWidth > el.clientWidth) return;
  }
  if (e.cancelable) e.preventDefault();
}

/** Stops the page behind from scrolling until the returned function is called (index.css: html.cm-locked). */
function lockPage(): () => void {
  const html = document.documentElement;
  const y = window.scrollY;
  const entry = window.history.state?.key;
  if (locks++ === 0) {
    // the room of the scroll bar stays free, so the page does not get wider and jump
    html.style.setProperty('--cm-scrollbar', `${window.innerWidth - html.clientWidth}px`);
    html.classList.add('cm-locked');
    document.addEventListener('touchmove', onTouchMove, { passive: false });
  }
  return () => {
    if (--locks > 0) return;
    html.classList.remove('cm-locked');
    html.style.removeProperty('--cm-scrollbar');
    document.removeEventListener('touchmove', onTouchMove);
    // A phone's keyboard can move the page although it is locked. Not after going to another page: that one starts at its own place
    if (window.scrollY !== y && window.history.state?.key === entry) window.scrollTo(0, y);
  };
}

export interface OverlayProps {
  /** Escape and a click outside. Without it the box closes only by its own buttons (a long form: typed text is not lost). */
  onClose?: () => void;
  label?: string;
  id?: string;
  /** Where the box sits. */
  className: string;
  children: React.ReactNode;
}

/** Render it only while the box is open. The box itself is the child (relative, bg-surface). */
export const Overlay: React.FC<OverlayProps> = ({ onClose, label, id, className, children }) => {
  useEscape(onClose);
  useEffect(lockPage, []);
  return createPortal(
    <div id={id} data-overlay className={cx('fixed inset-0 z-50 flex', className)} role="dialog" aria-modal="true" aria-label={label}>
      {/* taller than the window: a phone's address bar or keyboard that slides away must not uncover the page */}
      <div data-overlay-backdrop className="absolute inset-x-0 -inset-y-[50vh] bg-backdrop" onClick={onClose} />
      {children}
    </div>,
    document.body
  );
};
