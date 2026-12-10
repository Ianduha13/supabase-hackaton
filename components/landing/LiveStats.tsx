"use client";

import { useEffect, useState } from "react";

type Props = {
  people: number;
  initialAnswered: number;
};

/**
 * Family counters. For now the "answered" count ticks up locally like the
 * design mock; swap this for a Supabase query + realtime subscription.
 */
export function LiveStats({ people, initialAnswered }: Props) {
  const [answered, setAnswered] = useState(initialAnswered);

  useEffect(() => {
    const timer = setInterval(() => {
      if (Math.random() < 0.35) setAnswered((n) => n + 1);
    }, 3500);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="stats">
      <div className="stat">
        <span className="stat-value">
          <span className="stat-dot hct-live" aria-hidden="true" />
          {people}
        </span>
        <span className="stat-label">personas en la familia ahora</span>
      </div>
      <div className="stat">
        <span className="stat-value">
          <span className="stat-dot hct-live" aria-hidden="true" />
          {answered}
        </span>
        <span className="stat-label">pedidos respondidos hoy</span>
      </div>
    </div>
  );
}
