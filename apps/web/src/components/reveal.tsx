"use client";

import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import styles from "./reveal.module.css";

/**
 * Fades a block in when it enters the viewport and out when it leaves, so
 * scrolling back up plays the entrance again. The first paint stays visible,
 * so a failed script cannot hide the page. Reduced motion stays fully shown.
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
    const visible = () => {
      const rect = node.getBoundingClientRect();
      return rect.top < window.innerHeight * 0.92 && rect.bottom > 64;
    };
    setShown(visible());
    const observer = new IntersectionObserver(
      ([entry]) => {
        setShown(Boolean(entry?.isIntersecting));
      },
      { threshold: 0, rootMargin: "0px 0px -8% 0px" },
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
