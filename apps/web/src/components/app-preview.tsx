"use client";

import { motion, useReducedMotion } from "motion/react";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./app-preview.module.css";

export interface AppPreviewScreen {
  id: "browse" | "plan" | "reminders";
  title: string;
  description: string;
}

interface AppPreviewProps {
  screens: readonly AppPreviewScreen[];
  pauseLabel: string;
  playLabel: string;
  label: string;
  note: string;
  id?: string;
}

const ADVANCE_MS = 5000;

function alignedSlide(scroller: HTMLElement): number {
  const edge = scroller.getBoundingClientRect().left;
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < scroller.children.length; index += 1) {
    const child = scroller.children.item(index);
    if (!(child instanceof HTMLElement)) continue;
    const distance = Math.abs(child.getBoundingClientRect().left - edge);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  }
  return best;
}

function scrollToSlide(scroller: HTMLElement, index: number, smooth: boolean) {
  const slide = scroller.children.item(index);
  if (!(slide instanceof HTMLElement)) return;
  const delta =
    slide.getBoundingClientRect().left - scroller.getBoundingClientRect().left;
  if (Math.abs(delta) < 1) return;
  scroller.scrollBy({ left: delta, behavior: smooth ? "smooth" : "auto" });
}

function ScreenCapture({ screen }: { screen: AppPreviewScreen }) {
  return (
    <div className={styles.shot}>
      {(["light", "dark"] as const).map((theme) => (
        <Image
          key={theme}
          className={styles.image}
          data-capture-theme={theme}
          src={`/app-preview/${screen.id}${theme === "dark" ? "-dark" : ""}.png`}
          alt=""
          fill
          sizes="280px"
          draggable={false}
        />
      ))}
    </div>
  );
}

export function AppPreview({
  screens,
  label,
  note,
  id,
  pauseLabel,
  playLabel,
}: AppPreviewProps) {
  const reduce = useReducedMotion() === true;
  const scrollerRef = useRef<HTMLDivElement>(null);
  const hoverRef = useRef(false);
  const focusRef = useRef(false);
  const hiddenRef = useRef(false);
  const heldRef = useRef(false);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  // Stay stopped until the browser reports that motion is allowed, and stop
  // again if that preference changes. The motion hook reads the preference
  // once, so autoplay listens to the media query itself.
  const [motionOk, setMotionOk] = useState(false);
  const screen = screens[active] ?? screens[0];

  const publishPause = useCallback(() => {
    setPaused(
      heldRef.current ||
        hoverRef.current ||
        focusRef.current ||
        hiddenRef.current,
    );
  }, []);

  const toggleHold = () => {
    heldRef.current = !heldRef.current;
    setHeld(heldRef.current);
    publishPause();
  };

  useEffect(() => {
    const endGesture = () => publishPause();
    const onVisibility = () => {
      hiddenRef.current = document.hidden;
      publishPause();
    };
    window.addEventListener("pointerup", endGesture);
    window.addEventListener("pointercancel", endGesture);
    document.addEventListener("visibilitychange", onVisibility);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotion = () => setMotionOk(!motion.matches);
    onMotion();
    motion.addEventListener("change", onMotion);
    return () => {
      window.removeEventListener("pointerup", endGesture);
      window.removeEventListener("pointercancel", endGesture);
      document.removeEventListener("visibilitychange", onVisibility);
      motion.removeEventListener("change", onMotion);
    };
  }, [publishPause]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const sync = () => {
      const index = alignedSlide(scroller);
      const slide = scroller.children.item(index);
      if (!(slide instanceof HTMLElement)) return;
      const distance = Math.abs(
        slide.getBoundingClientRect().left -
          scroller.getBoundingClientRect().left,
      );
      if (distance > 2) return;
      setActive(index);
    };
    scroller.addEventListener("scroll", sync, { passive: true });
    scroller.addEventListener("scrollend", sync);
    return () => {
      scroller.removeEventListener("scroll", sync);
      scroller.removeEventListener("scrollend", sync);
    };
  }, []);

  useEffect(() => {
    if (!motionOk || paused || screens.length < 2) return;
    const timer = window.setInterval(() => {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const next = (alignedSlide(scroller) + 1) % screens.length;
      scrollToSlide(scroller, next, true);
      setActive(next);
    }, ADVANCE_MS);
    return () => window.clearInterval(timer);
  }, [motionOk, paused, screens.length]);

  if (!screen) return null;

  const select = (index: number, focusTab: boolean) => {
    const next = screens[index];
    if (!next) return;
    setActive(index);
    const scroller = scrollerRef.current;
    if (scroller) scrollToSlide(scroller, index, !reduce);
    if (focusTab) document.getElementById(`preview-tab-${next.id}`)?.focus();
  };

  return (
    <section
      id={id}
      className={styles.stage}
      aria-label={label}
      onPointerEnter={(event) => {
        if (event.pointerType !== "mouse") return;
        hoverRef.current = true;
        publishPause();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "mouse") return;
        hoverRef.current = false;
        publishPause();
      }}
      onFocusCapture={() => {
        focusRef.current = true;
        publishPause();
      }}
      onBlurCapture={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node && event.currentTarget.contains(next)) return;
        focusRef.current = false;
        publishPause();
      }}
    >
      <div className={styles.cluster}>
        <div className={styles.tabs} role="tablist" aria-label={label}>
          {screens.map((item, index) => (
            <button
              key={item.id}
              id={`preview-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={index === active}
              aria-controls="preview-panel"
              tabIndex={index === active ? 0 : -1}
              onClick={() => select(index, false)}
              onKeyDown={(event) => {
                const next =
                  event.key === "ArrowRight" || event.key === "ArrowDown";
                const previous =
                  event.key === "ArrowLeft" || event.key === "ArrowUp";
                if (!next && !previous) return;
                event.preventDefault();
                const delta = next ? 1 : -1;
                select((index + delta + screens.length) % screens.length, true);
              }}
            >
              {index === active ? (
                <motion.span
                  aria-hidden="true"
                  className={styles.tabThumb}
                  layoutId={reduce ? undefined : "preview-tab"}
                  transition={{
                    duration: reduce ? 0 : 0.32,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                />
              ) : null}
              <span className={styles.tabLabel}>{item.title}</span>
            </button>
          ))}
        </div>
        {motionOk && screens.length > 1 ? (
          <button
            type="button"
            className={styles.pause}
            aria-pressed={held}
            onClick={toggleHold}
          >
            {held ? playLabel : pauseLabel}
          </button>
        ) : null}
        <div
          id="preview-panel"
          role="tabpanel"
          aria-labelledby={`preview-tab-${screen.id}`}
          className={styles.panel}
        >
          <div className={styles.device} data-phone-device="">
            <div
              ref={scrollerRef}
              className={styles.viewport}
              data-phone-clip=""
              tabIndex={-1}
              onPointerDown={() => setPaused(true)}
            >
              {screens.map((item, index) => (
                <div
                  key={item.id}
                  className={styles.slide}
                  aria-hidden={index === active ? undefined : true}
                >
                  <ScreenCapture screen={item} />
                </div>
              ))}
            </div>
          </div>
        </div>
        <p className={styles.note}>{note}</p>
      </div>
    </section>
  );
}
