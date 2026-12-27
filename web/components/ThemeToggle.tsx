"use client";

import { useEffect, useState } from "react";

// Follows the device until the user picks one. app/layout.tsx applies the saved choice before the page shows.
export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const { theme } = document.documentElement.dataset;
    setDark(theme ? theme === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches);
  }, []);

  function toggle() {
    const theme = dark ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    setDark(!dark);
    try {
      localStorage.setItem("theme", theme);
    } catch {} // storage is blocked, so it only lasts until a reload
  }

  return (
    <button className="plain" onClick={toggle}>
      {dark ? "Light mode" : "Dark mode"}
    </button>
  );
}
