import type { Concepto } from "./dominio";

export function crearInterpretacion(
  interpretar: (entrada: string | File) => Promise<unknown>,
  buscar: (palabra: string) => Promise<{ imagen: string }[]>,
  guardar: (texto: string, conceptos: Concepto[]) => Promise<void>,
) {
  return async (entrada: string | File) => {
    const valor = await interpretar(entrada);
    if (!valor || typeof valor !== "object" || !("texto" in valor) || !("palabras" in valor) ||
      typeof valor.texto !== "string" || !Array.isArray(valor.palabras)) return false;
    const texto = valor.texto.trim();
    const palabras: unknown[] = valor.palabras;
    if (!texto || [...texto].length > 300 || palabras.length < 2 || palabras.length > 5 ||
      !palabras.every((palabra): palabra is string => typeof palabra === "string" && /^\p{L}{1,40}$/u.test(palabra.trim()))) return false;

    const conceptos = await Promise.all(palabras.map(async (entrada) => {
      const palabra = entrada.trim().toLocaleLowerCase("es-AR");
      const candidatos = await buscar(palabra).catch(() => []);
      return { palabra, imagen: candidatos[0]?.imagen ?? null };
    }));
    await guardar(texto, conceptos);
    return true;
  };
}
