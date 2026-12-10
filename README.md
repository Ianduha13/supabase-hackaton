# Hablá con un toque

El tablero de Juli abre en `/d/DEMO` y su círculo en `/c/DEMO`. La migración carga esos datos en Supabase y publica cambios de pedidos, mensajes y ajustes en Realtime.

## Entorno local

1. Instalá las dependencias con `npm ci`.
2. Iniciá Supabase con `supabase start`. Copiá `.env.example` a `.env.local` y completá la URL y las claves de proyecto que muestra `supabase status`.
3. Iniciá Next.js con `npm run dev`. Para probar una toma simultánea, abrí el círculo en dos perfiles de navegador y sumate con dos nombres distintos.
4. Configurá `OPENAI_API_KEY` en el servidor para probar frases compuestas, mensajes de texto o audio y generación de pictogramas. Si el modelo de frases no responde dentro de cuatro segundos, el pedido igual se guarda con las etiquetas juntas.

Si el proyecto local ya está iniciado, aplicá los cambios pendientes con `supabase migration up --local`. En un proyecto remoto, aplicá las migraciones y habilitá el acceso anónimo de Auth. El micrófono del navegador requiere HTTPS o localhost.

## Integración de la portada

`observarPortada("DEMO", actualizar, error)` de `lib/comunicador/web.ts` entrega `persona`, `rutaCirculo`, `rutaTablero`, `personasConectadas` y `pedidosRespondidosHoy`. La promesa devuelve una función de limpieza para desmontar la suscripción. El QR usa la ruta del círculo con el origen de la página.

## API de la placa

La configuración Wi-Fi, la compilación y la carga por USB están en [la guía del firmware](firmware/README.md).

Todas las operaciones llevan el encabezado `apikey` con la clave pública de Supabase. El código del tablero va en el segmento después de `/api/placa`.

| Método | Ruta de ejemplo | Resultado |
| --- | --- | --- |
| GET | `/api/placa/DEMO` | Tablero y pictogramas listos por zona. |
| POST | `/api/placa/DEMO/pedidos` | Con un cuerpo JSON `{"ids":["…"]}`, crea y devuelve el pedido. |
| GET | `/api/placa/DEMO/pedidos/123` | Estado del pedido e imagen de quien lo tomó. |
| GET | `/api/placa/DEMO/mensajes?desde=0` | Hasta 100 mensajes posteriores al identificador, en orden ascendente. |
