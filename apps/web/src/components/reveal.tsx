"use client";

import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import styles from "./reveal.module.css";

/**
 * Fades a block in the first time it enters the viewport. The first paint
 * stays visible, so a failed script cannot hide the page. Content that has
 * arrived stays put, so scrolling back does not blank a section you can read.
 */
export function Reveal({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(true);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(true);
      return;
    }
    const rect = node.getBoundingClientRect();
    const inView = rect.top < window.innerHeight * 0.92 && rect.bottom > 64;
    if (inView) {
      setShown(true);
      return;
    }
    setShown(false);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setShown(true);
        observer.disconnect();
      },
      { threshold: 0.14, rootMargin: "0px 0px -8% 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={shown ? styles.shown : styles.hidden}>
      {children}
    </div>
  );
}
