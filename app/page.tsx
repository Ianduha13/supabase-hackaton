import Link from "next/link";
import { Picto, type PictoId } from "@/components/Picto";
import { Device } from "@/components/landing/Device";
import { JoinQr } from "@/components/landing/JoinQr";
import { LiveStats } from "@/components/landing/LiveStats";
import { FAMILY, NEEDS } from "@/components/landing/data";

const AUDIENCES = ["Chicos no verbales", "Después de un ACV", "Adultos mayores", "Pacientes intubados"];

const VOICES: { name: string; meta: string; avatar: PictoId; tone: string; phrase: string }[] = [
  { name: "Juli", meta: "8 años", avatar: "av-juli", tone: "butter", phrase: "“Ma, quiero agua fría”" },
  {
    name: "Abuela Marta",
    meta: "después del ACV",
    avatar: "av-abuela",
    tone: "lilac",
    phrase: "“Hija, ¿me traés un vaso de agua fresca?”",
  },
];

const PHOTOS: { photo: string; picto: PictoId; alt: string; name: string }[] = [
  { photo: "Foto de la taza", picto: "p-taza", alt: "Pictograma de la taza", name: "Mi taza" },
  { photo: "Foto del perro", picto: "p-perro", alt: "Pictograma del perro", name: "Toby, nuestro perro" },
];

function Arrow({ size = 22, down = false }: { size?: number; down?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={3.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="arrow-icon"
    >
      <path d={down ? "M12 4v15M6 13l6 6 6-6" : "M5 12h13M13 6l6 6-6 6"} />
    </svg>
  );
}

function StepArrow() {
  return (
    <span aria-hidden="true" className="step-arrow" style={{ color: "var(--cream)" }}>
      <Arrow />
    </span>
  );
}

function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <span className="logo-mark">
      <Picto id="p-dedo" size={size} />
    </span>
  );
}

export default function Home() {
  return (
    <div className="page">
      <header className="container site-header">
        <a href="#inicio" className="brand">
          <LogoMark />
          <span className="brand-name">Hablá con un toque</span>
        </a>
        <Link href="/cuidador" className="pill-btn header-cta">
          Sumate como familia
        </Link>
      </header>

      <main>
        {/* 1 · Hero */}
        <section id="inicio" className="container hero">
          <div className="hero-copy">
            <h1 className="hero-title">
              Hablá con
              <br />
              un <span className="hero-title-chip">toque</span>
            </h1>
            <p className="hero-sub">Para cuando alguien no puede decir lo que necesita.</p>
            <ul className="tags">
              {AUDIENCES.map((a) => (
                <li key={a} className="tag">
                  {a}
                </li>
              ))}
            </ul>
            <div className="hero-family">
              <span className="avatars">
                {FAMILY.map((f) => (
                  <Picto key={f.name} id={f.avatar} size={44} />
                ))}
              </span>
              <span>Un toque avisa a toda la familia.</span>
            </div>
          </div>
          <Device />
        </section>

        {/* 2 · Un toque, toda la familia */}
        <section className="demo band">
          <div className="container demo-inner">
            <h2 className="h2">Un toque. Toda la familia.</h2>
            <ol className="steps">
              <li className="step">
                <div className="step-head">
                  <span className="step-num">1</span>
                  <span className="step-title">Toca «Agua»</span>
                </div>
                <div className="step-body">
                  <div className="mini-phone">
                    <div className="mini-grid">
                      {NEEDS.map((n) => (
                        <div key={n.id} className="mini-tile" data-active={n.id === "agua"}>
                          <Picto id={n.icon} size={40} />
                          <span className="mini-label">{n.label}</span>
                        </div>
                      ))}
                    </div>
                    <Picto id="p-dedo" size={82} className="mini-finger" />
                  </div>
                </div>
                <StepArrow />
              </li>

              <li className="step">
                <div className="step-head">
                  <span className="step-num">2</span>
                  <span className="step-title">Suena en la familia</span>
                </div>
                <div className="step-body" style={{ gap: 22 }}>
                  <div className="bubble">
                    <Picto id="av-juli" size={36} />
                    Ma, tengo sed
                  </div>
                  <div className="family-row">
                    {FAMILY.map((f, i) => (
                      <div key={f.name} className="family-member">
                        <div className="phone hct-buzz" style={{ animationDelay: `${i * 0.12}s` }}>
                          <div className="phone-notif">
                            <Picto id="p-agua" size={30} />
                            Juli
                          </div>
                        </div>
                        <Picto id={f.avatar} size={36} />
                        {f.name}
                      </div>
                    ))}
                  </div>
                </div>
                <StepArrow />
              </li>

              <li className="step">
                <div className="step-head">
                  <span className="step-num" data-done="true">
                    3
                  </span>
                  <span className="step-title">Mamá dice «Voy»</span>
                </div>
                <div className="step-body" style={{ gap: 18 }}>
                  <div className="reply-banner">
                    <div className="reply-banner-inner">
                      <Picto id="av-mama" size={56} />
                      <span>
                        Viene Mamá <span className="check">✓✓</span>
                      </span>
                    </div>
                  </div>
                  <div className="reply-row">
                    <div className="reply-member">
                      <div className="reply-phone">
                        <span className="voy-dot">Voy</span>
                      </div>
                      Mamá
                    </div>
                    {["Papá", "Abuela"].map((name) => (
                      <div key={name} className="reply-member">
                        <div className="reply-phone">
                          <Picto id="av-mama" size={30} />
                          Lo agarró Mamá
                        </div>
                        {name}
                      </div>
                    ))}
                  </div>
                </div>
              </li>
            </ol>
          </div>
        </section>

        {/* 3 · Misma necesidad, distinta voz */}
        <section className="container voices">
          <h2 className="h2">Misma necesidad, distinta voz</h2>
          <p className="lead">Los mismos pictos. La frase suena como cada persona.</p>
          <div className="cards">
            {VOICES.map((v) => (
              <article key={v.name} className="voice-card" data-tone={v.tone}>
                <div className="voice-who">
                  <Picto id={v.avatar} size={72} />
                  <div>
                    <span className="voice-name">{v.name}</span>
                    <span className="voice-meta">{v.meta}</span>
                  </div>
                </div>
                <div className="combo">
                  <div className="combo-tile">
                    <Picto id="p-agua" size={64} />
                    Agua
                  </div>
                  <span className="combo-plus" aria-hidden="true">
                    +
                  </span>
                  <div className="combo-tile">
                    <Picto id="p-frio" size={64} />
                    Frío
                  </div>
                </div>
                <Arrow size={32} down />
                <p className="voice-phrase">{v.phrase}</p>
              </article>
            ))}
          </div>
        </section>

        {/* 4 · Tu mundo, en pictogramas */}
        <section className="world band">
          <div className="container world-inner">
            <h2 className="h2">Tu mundo, en pictogramas</h2>
            <p className="lead">Sacás una foto. Aparece su picto.</p>
            <div className="cards">
              {PHOTOS.map((p) => (
                <article key={p.name} className="photo-card">
                  <div className="photo-row">
                    <div className="photo-col">
                      <div className="photo-slot">{p.photo}</div>
                      Antes
                    </div>
                    <Arrow size={40} />
                    <div className="photo-col">
                      <div className="picto-slot">
                        <Picto id={p.picto} size="70%" label={p.alt} />
                      </div>
                      Después
                    </div>
                  </div>
                  <span className="photo-name">{p.name}</span>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 5 · QR + contadores */}
        <section id="familia" className="container join">
          <div className="join-card">
            <div className="qr-col">
              <JoinQr />
            </div>
            <div className="join-copy">
              <h2 className="join-title">Sumate a la familia de Juli y respondé primero</h2>
              <LiveStats people={12} initialAnswered={34} />
            </div>
          </div>
        </section>

        {/* 6 · CTAs */}
        <section className="container ctas">
          <a href="#dispositivo" className="pill-btn cta-big" data-tone="coral">
            <Picto id="p-dedo" size={44} />
            Probá el dispositivo
          </a>
          <Link href="/cuidador" className="pill-btn cta-big" data-tone="sage">
            <span className="avatars">
              <Picto id="av-mama" size={40} />
              <Picto id="av-papa" size={40} />
            </span>
            Sumate como familia
          </Link>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <span className="footer-brand">
            <LogoMark size={26} />
            Hablá con un toque
          </span>
          <span className="footer-note">Hecho con Supabase + Gemini · Pictogramas: ARASAAC (CC BY-NC-SA)</span>
        </div>
      </footer>
    </div>
  );
}
