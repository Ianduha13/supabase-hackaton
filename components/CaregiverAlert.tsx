"use client";

import { useState } from "react";
import { Picto, type PictoId } from "@/components/Picto";

const AVAILABLE: { name: string; avatar: PictoId }[] = [
  { name: "Mamá", avatar: "av-mama" },
  { name: "Abuela", avatar: "av-abuela" },
  { name: "Tío Leo", avatar: "av-tio" },
];

/** Urgent alert as a family member sees it, with the one-tap «Voy» reply. */
export function CaregiverAlert() {
  const [going, setGoing] = useState(false);

  return (
    <div className="alert-page" data-going={going}>
      <main className="alert">
        <div className="alert-top">
          <span className="alert-badge">{going ? "RESPONDISTE" : "URGENTE"}</span>
          <span>Ahora</span>
        </div>

        <div className="alert-main">
          <div className="alert-picto">
            {!going && (
              <>
                <span className="alert-ring hct-ring" aria-hidden="true" />
                <span className="alert-ring hct-ring" aria-hidden="true" style={{ animationDelay: "0.9s" }} />
              </>
            )}
            <div className="alert-circle">
              <Picto id="p-ayuda" size={120} label="Pictograma Ayuda" />
            </div>
            <span className="alert-who">
              <Picto id="av-juli" size={54} />
            </span>
          </div>
          <h1 className="alert-heading">
            <span className="alert-heading-small">Juli necesita</span>
            <span className="alert-heading-big">AYUDA</span>
          </h1>
          <p className="alert-sub" aria-live="polite">
            {going ? "Juli ya ve «Viene Papá ✓✓». Avisamos al resto." : "Tocó «Ayuda» en su dispositivo"}
          </p>
        </div>

        <div className="alert-actions">
          {going ? (
            <button type="button" className="alert-go" data-state="going" onClick={() => setGoing(false)}>
              <span className="alert-go-title">Vas en camino ✓✓</span>
              <span className="alert-go-hint">Tocá para deshacer</span>
            </button>
          ) : (
            <button type="button" className="alert-go" data-state="alerting" onClick={() => setGoing(true)}>
              <svg
                width="52"
                height="52"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="13" cy="4" r="2" />
                <path d="M8 21l3-6 3 2v5M7 12l3-4 4 1 3 4M11 15l-1-4" />
              </svg>
              Voy
            </button>
          )}
        </div>

        <section className="alert-people" aria-label="Disponibles ahora">
          <div className="alert-people-head">
            <span className="online-dot" aria-hidden="true" />
            Disponibles ahora
          </div>
          <ul className="alert-people-list">
            {AVAILABLE.map((p) => (
              <li key={p.name} className="person">
                <span className="person-avatar">
                  <Picto id={p.avatar} size={56} />
                  <span className="online-dot" aria-hidden="true" />
                </span>
                {p.name}
              </li>
            ))}
            <li className="person">
              <span className="person-more">+8</span>
              más
            </li>
          </ul>
        </section>
      </main>
    </div>
  );
}
