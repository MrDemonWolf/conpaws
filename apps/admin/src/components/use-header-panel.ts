"use client";

import { usePathname } from "next/navigation";
import { useEffect, useEffectEvent, useRef } from "react";

/** Close on navigation or leaving the panel. Only Escape takes focus back. */
export function useHeaderPanel<T extends HTMLElement>(
  close: (panel: T, restoreFocus: boolean) => void,
) {
  const panel = useRef<T>(null);
  const pathname = usePathname();
  const previousPath = useRef(pathname);
  const dismiss = useEffectEvent(
    (event?: KeyboardEvent | PointerEvent | FocusEvent) => {
      const root = panel.current;
      if (!root) return;
      if (event instanceof KeyboardEvent) {
        if (event.key === "Escape") close(root, true);
      } else if (!event || !root.contains(event.target as Node)) {
        close(root, false);
      }
    },
  );

  useEffect(() => {
    if (pathname === previousPath.current) return;
    previousPath.current = pathname;
    dismiss();
  }, [pathname]);

  useEffect(() => {
    document.addEventListener("keydown", dismiss);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("keydown", dismiss);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, []);
  return panel;
}
