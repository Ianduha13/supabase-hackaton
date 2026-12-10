"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Picto } from "@/components/Picto";

const JOIN_PATH = "/cuidador";

/** Builds one SVG path with a 1×1 square per dark module, plus a 1-module margin. */
function qrPath(text: string) {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "H" });
  const size = modules.size;
  let d = "";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (modules.get(y, x)) d += `M${x + 1} ${y + 1}h1v1h-1z`;
    }
  }
  return { d, size: size + 2 };
}

/** Scannable QR that opens the caregiver screen on the visitor's phone. */
export function JoinQr() {
  // The origin is only known in the browser; render the frame first, the code after mount.
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => setUrl(new URL(JOIN_PATH, window.location.origin).toString()), []);

  const qr = useMemo(() => (url ? qrPath(url) : null), [url]);

  return (
    <a href={JOIN_PATH} className="qr-card">
      <div role="img" aria-label="Código QR para sumarte a la familia de Juli" className="qr">
        <svg viewBox={qr ? `0 0 ${qr.size} ${qr.size}` : "0 0 1 1"} shapeRendering="crispEdges" aria-hidden="true">
          {qr && <path d={qr.d} fill="#1F1B16" />}
        </svg>
        <span className="qr-badge">
          <Picto id="av-juli" size="84%" />
        </span>
      </div>
      Escaneá con tu celu
    </a>
  );
}
