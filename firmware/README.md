# Firmware para Waveshare ESP32-S3-Touch-AMOLED-2.06

El firmware usa la pantalla CO5300 de 410×502, el táctil FT3168 y la salida por el códec ES8311. La especificación y el código de referencia de los periféricos están en el repositorio de Waveshare. [Documentación del fabricante](https://github.com/waveshareteam/ESP32-S3-Touch-AMOLED-2.06)

## Configuración

Copiá `Placa/Configuracion.example.h` a `Placa/Configuracion.h` y completá la dirección base de Next.js, el código del tablero y la clave publicable de Supabase. En la red local, indicá la IP del equipo que sirve Next.js. Los pictogramas se descargan por HTTPS y la placa sincroniza el reloj por NTP para validar los certificados.

La placa intenta usar el Wi-Fi guardado. Si no se conecta en unos 12 segundos, muestra una red temporal y su clave en la pantalla.

1. Conectá el celular a la red `Habla-ESP-…` que muestra la placa.
2. Abrí `http://192.168.4.1` desde ese celular y elegí una red de 2,4 GHz del mismo router que la computadora.
3. Ingresá la contraseña de esa red y tocá **Conectar**. La placa guarda la red cuando la conexión funciona. Después podés volver al Wi-Fi habitual del celular.

También podés configurar un Wi-Fi inicial en `Configuracion.h` antes de compilar.

## Compilación

La compilación usa Arduino-ESP32 3.3.13, la versión de Arduino_GFX 1.6.0 incluida por Waveshare y PNGdec 1.1.7. Si Arduino CLI ya encuentra Arduino_GFX en el sketchbook, omití la línea `--library`. El tamaño del búfer de PNG permite leer tanto dibujos de ARASAAC como PNG generados de 1024×1024.

```sh
arduino-cli lib install PNGdec@1.1.7
arduino-cli compile \
  --fqbn 'esp32:esp32:esp32s3:FlashSize=32M,PartitionScheme=app5M_little24M_32MB,PSRAM=opi,CDCOnBoot=cdc' \
  --library /ruta/al/repositorio/Waveshare/examples/arduino/libraries/Arduino_GFX \
  --build-property 'compiler.cpp.extra_flags=-DPNG_MAX_BUFFERED_PIXELS=16448' \
  --build-property 'compiler.c.extra_flags=-DPNG_MAX_BUFFERED_PIXELS=16448' \
  --output-dir /tmp/habla-placa \
  firmware/Placa
```

## Carga

Usá el puerto de la placa que muestra `arduino-cli board list`. El comando carga la compilación del paso anterior y reemplaza el firmware que está en la placa.

```sh
arduino-cli upload \
  --port /dev/cu.usbmodem31101 \
  --fqbn 'esp32:esp32:esp32s3:FlashSize=32M,PartitionScheme=app5M_little24M_32MB,PSRAM=opi,CDCOnBoot=cdc' \
  --input-dir /tmp/habla-placa \
  firmware/Placa
```

El tablero se actualiza cada 20 segundos. La placa consulta su último pedido y los mensajes nuevos cada 3 segundos. Guarda ambos identificadores en el dispositivo al recibir un envío confirmado o mostrar un mensaje.

La consola USB a 115200 informa si el táctil y el códec respondieron al arrancar, el estado del Wi-Fi y el código HTTP de cada lectura del tablero.

```sh
arduino-cli monitor --port /dev/cu.usbmodem31101 --config baudrate=115200
```
