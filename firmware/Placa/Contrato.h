#pragma once

#include <Arduino.h>
#include <array>
#include <memory>
#include <vector>

#if __has_include("Configuracion.h")
#include "Configuracion.h"
#else
#include "Configuracion.example.h"
#endif

constexpr size_t maxSeleccion = 3;
constexpr size_t ladoImagen = 112;

struct Picto {
  String id;
  String etiqueta;
  String imagen;
  bool urgente = false;
};

struct Tablero {
  String persona;
  std::array<Picto, 4> nucleo;
  std::array<Picto, 6> contenido;
  std::array<Picto, 3> emociones;
};

enum class EstadoPedido { Enviado, Visto, Voy };

struct Pedido {
  uint64_t id = 0;
  EstadoPedido estado = EstadoPedido::Enviado;
  String frase;
  String fuente;
  String nombre;
  String imagen;
};

struct Concepto {
  String palabra;
  String imagen;
};

struct Mensaje {
  uint64_t id = 0;
  String texto;
  std::vector<Concepto> conceptos;
};

enum class Evento {
  TableroActualizado,
  PedidoCreado,
  PedidoActualizado,
  MensajeNuevo,
  ErrorAlEnviar,
  ProblemaTablero,
};

struct Respuesta {
  Evento evento;
  Tablero tablero;
  Pedido pedido;
  Mensaje mensaje;
  String error;
};

struct Imagen {
  String url;
  std::unique_ptr<uint16_t, decltype(&free)> pixeles{nullptr, &free};
};

bool iniciarConexion(uint64_t ultimoPedido, uint64_t ultimoMensaje);
bool enviarSeleccion(const std::vector<Picto> &seleccion);
std::unique_ptr<Respuesta> respuestaDisponible();
bool pedirImagen(const String &url, bool prioritaria);
std::unique_ptr<Imagen> imagenDisponible();
