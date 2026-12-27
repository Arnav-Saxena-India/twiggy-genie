"use client";

import { useEffect, useState } from "react";

const SLOW_AFTER_MS = 10_000;

export function Activity() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <p className="waiting" role="status">
      {slow ? "Still working, this can take a minute" : "Genie is thinking"}
      <span className="dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </p>
  );
}
