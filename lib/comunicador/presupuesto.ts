import type { Presupuesto } from "./puertos";

export const presupuestoReal: Presupuesto = async (milisegundos, tarea) => {
  const controlador = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      new Promise<null>((resolver) => {
        timer = setTimeout(() => { controlador.abort(); resolver(null); }, milisegundos);
      }),
      Promise.resolve().then(() => tarea(controlador.signal)).catch(() => null),
    ]);
  } finally {
    clearTimeout(timer);
  }
};
