"use client";

import { ArrowUp } from "@gravity-ui/icons";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { IconButton } from "./icon-button";

/**
 * The "back to top" arrow in the bottom right corner (task back-to-top-button).
 * It is in the layout, so every page has it, but it shows up only after the page
 * has been scrolled down by more than one window height: a short page such as
 * Settings never shows it.
 *
 * After the press the button disappears, so focus moves to `<main>`; otherwise
 * it would fall back to `<body>` and a keyboard user would lose their place.
 */
export function BackToTop() {
  const t = useTranslations("Nav");
  const [isVisible, setVisible] = useState(false);

  useEffect(() => {
    const update = () => setVisible(window.scrollY > window.innerHeight);
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  if (!isVisible) return null;

  const scrollToTop = () => {
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    const main = document.querySelector("main");
    if (main) {
      main.tabIndex = -1;
      main.focus({ preventScroll: true });
    }
  };

  return (
    <div className="fixed right-4 bottom-4 z-40 sm:right-6 sm:bottom-6">
      <IconButton
        variant="secondary"
        label={t("backToTop")}
        onPress={scrollToTop}
        className="shadow-md"
      >
        <ArrowUp />
      </IconButton>
    </div>
  );
}
