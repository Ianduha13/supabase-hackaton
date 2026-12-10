#pragma once

#include <Arduino_GFX_Library.h>

constexpr int anchoPantalla = 410;
constexpr int altoPantalla = 502;

extern Arduino_Canvas pantalla;

enum class Bip { Toque, Envio, Llegada, Mensaje };

bool iniciarHardware();
bool toqueNuevo(int &x, int &y);
void sonar(Bip tipo);
