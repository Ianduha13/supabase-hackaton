"use client";

import { useState } from "react";
import { Picto } from "@/components/Picto";
import { ANSWERS, NEEDS, type Need } from "./data";

/** Interactive mock of the communication device in the hero. */
export function Device() {
  const [selected, setSelected] = useState<string | null>(null);
  const current = [...NEEDS, ...ANSWERS].find((n) => n.id === selected);

  const toggle = (need: Need) => setSelected((prev) => (prev === need.id ? null : need.id));

  return (
    <div id="dispositivo" className="device-wrap">
      <div className="device-stage">
        <div aria-hidden="true" className="device-backdrop" />
        <div aria-hidden="true" className="device-button" />
        <div className="device-frame">
          <div className="device-screen">
            <div className="device-status">
              <Picto id="av-juli" size={40} />
              <span aria-live="polite" className="device-status-text" data-active={current ? "true" : "false"}>
                {current ? `«${current.phrase}» · avisando a la familia` : "Tocá un pictograma"}
              </span>
            </div>

            <div className="tile-grid">
              {NEEDS.map((need) => (
                <button
                  key={need.id}
                  type="button"
                  className="tile"
                  data-variant={need.id === "ayuda" ? "ayuda" : undefined}
                  aria-pressed={need.id === selected}
                  onClick={() => toggle(need)}
                >
                  <Picto id={need.icon} size={68} />
                  <span className="tile-label">{need.label}</span>
                </button>
              ))}
            </div>

            <div className="device-divider" />

            <div className="tile-grid">
              {ANSWERS.map((answer) => (
                <button
                  key={answer.id}
                  type="button"
                  className="answer"
                  data-variant={answer.id}
                  aria-pressed={answer.id === selected}
                  onClick={() => toggle(answer)}
                >
                  <Picto id={answer.icon} size={36} />
                  {answer.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
