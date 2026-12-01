"use client";

import { useEffect } from "react";

// Hace aparecer suavemente las secciones de la página de inicio a medida
// que se baja. Sin JavaScript, o con "reducir movimiento", todo se ve
// normal desde el principio: la clase que las oculta solo se pone aquí.
export default function RevelarAlBajar() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof IntersectionObserver === "undefined") return;
    const raiz = document.querySelector(".landing");
    if (!raiz) return;
    const elementos = Array.from(raiz.querySelectorAll<HTMLElement>("[data-revelar]"));
    raiz.classList.add("landing--revelar");
    const io = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas) {
          if (e.isIntersecting) {
            e.target.classList.add("revelado");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 }
    );
    elementos.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return null;
}
