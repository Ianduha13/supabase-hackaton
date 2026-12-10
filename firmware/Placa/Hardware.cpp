#include "Hardware.h"

#include <ESP_I2S.h>
#include <Wire.h>
#include <cmath>

namespace {
constexpr int pinSda = 15;
constexpr int pinScl = 14;
constexpr int pinResetTactil = 9;
constexpr int pinAmplificador = 46;
constexpr uint8_t direccionTactil = 0x38;
constexpr uint8_t direccionCodec = 0x18;
constexpr int frecuenciaMuestreo = 16000;
constexpr float dosPi = 6.28318530718f;

Arduino_ESP32QSPI busPantalla(12, 11, 4, 5, 6, 7);
Arduino_CO5300 oled(&busPantalla, 8, 0, anchoPantalla, altoPantalla, 22, 0, 0, 0);
I2SClass audio;
bool audioListo = false;

bool escribirCodec(uint8_t registro, uint8_t valor) {
  Wire.beginTransmission(direccionCodec);
  Wire.write(registro);
  Wire.write(valor);
  return Wire.endTransmission() == 0;
}

bool iniciarAudio() {
  pinMode(pinAmplificador, OUTPUT);
  digitalWrite(pinAmplificador, LOW);
  audio.setPins(41, 45, 40, -1, 16);
  if (!audio.begin(I2S_MODE_STD, frecuenciaMuestreo, I2S_DATA_BIT_WIDTH_16BIT,
                   I2S_SLOT_MODE_STEREO, I2S_STD_SLOT_BOTH)) return false;

  // ES8311 en modo esclavo, MCLK de 4,096 MHz, PCM estéreo de 16 bits. Solo se habilita el DAC.
  const uint8_t reinicio[][2] = {{0x00, 0x1f}, {0x00, 0x00}, {0x00, 0x80}};
  for (const auto &par : reinicio) {
    if (!escribirCodec(par[0], par[1])) return false;
    delay(2);
  }
  const uint8_t salida[][2] = {
      {0x01, 0x3f}, {0x02, 0x00}, {0x03, 0x10}, {0x04, 0x10},
      {0x05, 0x00}, {0x06, 0x03}, {0x07, 0x00}, {0x08, 0xff},
      {0x09, 0x0c}, {0x0d, 0x35}, {0x0e, 0x72}, {0x12, 0x00},
      {0x13, 0x10}, {0x31, 0x00}, {0x32, 0xbf}, {0x37, 0x08},
  };
  for (const auto &par : salida) {
    if (!escribirCodec(par[0], par[1])) return false;
  }
  delay(40);
  if (!escribirCodec(0x0d, 0x36)) return false;
  digitalWrite(pinAmplificador, HIGH);
  return true;
}

void tono(int frecuencia, int duracion) {
  constexpr size_t muestrasBloque = 96;
  int16_t pcm[muestrasBloque * 2];
  const int muestras = duracion * frecuenciaMuestreo / 1000;
  const float paso = dosPi * frecuencia / frecuenciaMuestreo;
  for (int inicio = 0; inicio < muestras; inicio += muestrasBloque) {
    const int cantidad = min(static_cast<int>(muestrasBloque), muestras - inicio);
    for (int indice = 0; indice < cantidad; ++indice) {
      const int t = inicio + indice;
      const float envolvente = min(1.0f, min(t, muestras - t - 1) / 64.0f);
      const int16_t muestra = 4800.0f * envolvente * sinf(t * paso);
      pcm[indice * 2] = muestra;
      pcm[indice * 2 + 1] = muestra;
    }
    audio.write(reinterpret_cast<uint8_t *>(pcm), cantidad * sizeof(int16_t) * 2);
  }
}
}  // namespace

Arduino_Canvas pantalla(anchoPantalla, altoPantalla, &oled);

bool iniciarHardware() {
  if (!pantalla.begin()) return false;
  pantalla.setTextWrap(false);
  pantalla.fillScreen(RGB565_BLACK);
  pantalla.flush();

  Wire.begin(pinSda, pinScl, 100000);
  pinMode(pinResetTactil, OUTPUT);
  digitalWrite(pinResetTactil, LOW);
  delay(20);
  digitalWrite(pinResetTactil, HIGH);
  delay(50);
  audioListo = iniciarAudio();
  Wire.beginTransmission(direccionTactil);
  const bool tactilListo = Wire.endTransmission() == 0;
  Serial.printf("Pantalla %dx%d; tactil %s; audio %s.\n", anchoPantalla, altoPantalla,
                tactilListo ? "listo" : "sin respuesta", audioListo ? "listo" : "sin respuesta");
  return true;
}

bool toqueNuevo(int &x, int &y) {
  static bool pulsado = false;
  static uint32_t ultimaLectura = 0;
  const uint32_t ahora = millis();
  if (ahora - ultimaLectura < 20) return false;
  ultimaLectura = ahora;

  // FT3168: número de contactos y coordenadas X/Y del primer dedo en una sola lectura.
  Wire.beginTransmission(direccionTactil);
  Wire.write(0x02);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(direccionTactil, uint8_t{5}) != 5) return false;
  const bool contacto = (Wire.read() & 0x0f) != 0;
  const int xAlta = Wire.read();
  const int xBaja = Wire.read();
  const int yAlta = Wire.read();
  const int yBaja = Wire.read();
  const bool nuevo = contacto && !pulsado && ((xAlta >> 6) != 1);
  pulsado = contacto;
  x = ((xAlta & 0x0f) << 8) | xBaja;
  y = ((yAlta & 0x0f) << 8) | yBaja;
  return nuevo && x < anchoPantalla && y < altoPantalla;
}

void sonar(Bip tipo) {
  if (!audioListo) return;
  switch (tipo) {
    case Bip::Toque: tono(920, 35); break;
    case Bip::Envio: tono(660, 65); break;
    case Bip::Llegada: tono(660, 100); tono(990, 160); break;
    case Bip::Mensaje: tono(880, 90); tono(740, 120); break;
  }
}
