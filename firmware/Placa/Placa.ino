#include "Contrato.h"
#include "Hardware.h"
#include "Red.h"

#include <Preferences.h>

namespace {
constexpr uint32_t duracionAviso = 8000;
constexpr uint32_t reintentoImagen = 15000;
constexpr size_t limiteCache = 24;
constexpr uint16_t fondo = 0xff9b;
constexpr uint16_t tinta = 0x20e3;
constexpr uint16_t linea = 0xc595;
constexpr uint16_t amarillo = 0xff0b;
constexpr uint16_t rojo = 0xab09;
constexpr uint16_t verde = 0x230e;

struct Rect {
  int x, y, ancho, alto;
  bool contiene(int px, int py) const {
    return px >= x && px < x + ancho && py >= y && py < y + alto;
  }
};

struct Recurso {
  String url;
  std::unique_ptr<Imagen> imagen;
  uint32_t usadoEn;
  uint32_t reintentarEn;
  bool pendiente;
};

enum class Aviso { Ninguno, Llegada, Mensaje };

const Rect areaEnvio{16, 418, 378, 40};
constexpr int seleccionY = 390;
constexpr int seleccionAncho = 108;
constexpr int seleccionPaso = 114;

Tablero tablero;
Pedido pedido;
Pedido llegadaPendiente;
Mensaje mensajePendiente;
Mensaje mensajeVisible;
Pedido llegadaVisible;
std::vector<Picto> seleccion;
std::vector<Recurso> recursos;
Preferences memoria;
Aviso aviso = Aviso::Ninguno;
uint32_t avisoHasta = 0;
uint64_t ultimaLlegada = 0;
uint64_t ultimoMensaje = 0;
String errorTablero;
String errorEnvio;
bool enviando = false;
bool dibujar = true;

Rect celda(int indice, int columnas, int y, int alto) {
  const int ancho = (378 - (columnas - 1) * 6) / columnas;
  return {16 + indice % columnas * (ancho + 6), y + indice / columnas * (alto + 6), ancho, alto};
}

Rect fichaSeleccion(size_t indice) {
  return {16 + static_cast<int>(indice) * seleccionPaso, seleccionY, seleccionAncho, 24};
}

String sinTildes(String frase) {
  const char *acentos[] = {"á", "é", "í", "ó", "ú", "ü", "ñ", "Á", "É", "Í", "Ó", "Ú", "Ü", "Ñ", "¿", "¡"};
  const char *ascii[] = {"a", "e", "i", "o", "u", "u", "n", "A", "E", "I", "O", "U", "U", "N", "", ""};
  for (size_t i = 0; i < std::size(acentos); ++i) frase.replace(acentos[i], ascii[i]);
  String visible;
  visible.reserve(frase.length());
  for (unsigned char c : frase) {
    if (c >= 32 && c <= 126) visible += static_cast<char>(c);
    else if (c == '\n' || c == '\r' || c == '\t') visible += ' ';
    else if (c >= 192) visible += '?';
  }
  return visible;
}

std::vector<String> envolver(String texto, int caracteres) {
  std::vector<String> lineas;
  texto.trim();
  const unsigned int maximo = max(1, caracteres);
  while (texto.length() > maximo) {
    int corte = texto.lastIndexOf(' ', maximo);
    if (corte <= 0) corte = maximo;
    lineas.push_back(texto.substring(0, corte));
    texto.remove(0, corte);
    texto.trim();
  }
  if (texto.length()) lineas.push_back(texto);
  return lineas;
}

void rotulo(const String &texto, Rect area, int tamano, int minimo, uint16_t color = tinta) {
  const String plana = sinTildes(texto);
  auto lineas = envolver(plana, area.ancho / (6 * tamano));
  while (tamano > minimo && int(lineas.size()) * 8 * tamano > area.alto) {
    --tamano;
    lineas = envolver(plana, area.ancho / (6 * tamano));
  }
  const int capacidad = area.alto / (8 * tamano);
  if (capacidad < 1) return;
  if (int(lineas.size()) > capacidad) {
    lineas.resize(capacidad);
    String &ultima = lineas.back();
    ultima = ultima.substring(0, max(0, area.ancho / (6 * tamano) - 3)) + "...";
  }
  pantalla.setTextSize(tamano);
  pantalla.setTextColor(color);
  int y = area.y + (area.alto - lineas.size() * 8 * tamano) / 2;
  for (const auto &linea : lineas) {
    pantalla.setCursor(area.x + (area.ancho - linea.length() * 6 * tamano) / 2, y);
    pantalla.print(linea);
    y += 8 * tamano;
  }
}

Recurso *buscarRecurso(const String &url) {
  const auto recurso = std::find_if(recursos.begin(), recursos.end(), [&](const Recurso &dato) { return dato.url == url; });
  return recurso == recursos.end() ? nullptr : &*recurso;
}

void prepararImagen(const String &url, bool prioritaria) {
  if (!url.startsWith("https://")) return;
  const uint32_t ahora = millis();
  Recurso *recurso = buscarRecurso(url);
  if (!recurso) {
    if (recursos.size() == limiteCache) {
      const auto viejo = std::min_element(recursos.begin(), recursos.end(),
          [](const Recurso &a, const Recurso &b) { return a.usadoEn < b.usadoEn; });
      if (viejo->pendiente) return;
      recursos.erase(viejo);
    }
    recursos.push_back({url, nullptr, ahora, ahora, false});
    recurso = &recursos.back();
  }
  recurso->usadoEn = ahora;
  if (!recurso->pendiente && !recurso->imagen && static_cast<int32_t>(ahora - recurso->reintentarEn) >= 0) {
    recurso->pendiente = pedirImagen(url, prioritaria);
    recurso->reintentarEn = ahora + (recurso->pendiente ? reintentoImagen : 1000);
  }
}

bool pintarImagen(const String &url, Rect area) {
  Recurso *recurso = buscarRecurso(url);
  if (!recurso || !recurso->imagen) return false;
  const int lado = min(static_cast<int>(ladoImagen), min(area.ancho, area.alto));
  const int x = area.x + (area.ancho - lado) / 2;
  const int y = area.y + (area.alto - lado) / 2;
  if (lado == ladoImagen) {
    pantalla.draw16bitRGBBitmap(x, y, recurso->imagen->pixeles.get(), lado, lado);
  } else {
    uint16_t fila[ladoImagen];
    for (int dy = 0; dy < lado; ++dy) {
      const uint16_t *origen = recurso->imagen->pixeles.get() + (dy * ladoImagen / lado) * ladoImagen;
      for (int dx = 0; dx < lado; ++dx) fila[dx] = origen[dx * ladoImagen / lado];
      pantalla.draw16bitRGBBitmap(x, y + dy, fila, lado, 1);
    }
  }
  return true;
}

int buscarSeleccion(const String &id) {
  const auto entrada = std::find_if(seleccion.begin(), seleccion.end(), [&](const Picto &picto) { return picto.id == id; });
  return entrada == seleccion.end() ? -1 : entrada - seleccion.begin();
}

void pintarPicto(const Picto &picto, Rect area) {
  if (!picto.id.length()) {
    pantalla.drawRoundRect(area.x, area.y, area.ancho, area.alto, 10, linea);
    return;
  }
  const bool marcado = buscarSeleccion(picto.id) >= 0;
  pantalla.fillRoundRect(area.x, area.y, area.ancho, area.alto, 10, RGB565_WHITE);
  const uint16_t borde = marcado ? tinta : picto.urgente ? rojo : linea;
  const int grosor = marcado ? 4 : 2;
  for (int i = 0; i < grosor; ++i) {
    pantalla.drawRoundRect(area.x + i, area.y + i, area.ancho - i * 2, area.alto - i * 2, 10 - i, borde);
  }
  Rect imagen{area.x + 5, area.y + 5, area.ancho - 10, area.alto - 34};
  Rect etiqueta{area.x + 5, area.y + area.alto - 31, area.ancho - 10, 26};
  if (!pintarImagen(picto.imagen, imagen)) {
    rotulo(picto.etiqueta, {area.x + 6, area.y + 6, area.ancho - 12, area.alto - 12}, 3, 2);
  } else {
    rotulo(picto.etiqueta, etiqueta, 2, 1);
  }
  if (marcado) pantalla.fillCircle(area.x + area.ancho - 10, area.y + 10, 4, amarillo);
}

template <size_t N>
void pintarZona(const std::array<Picto, N> &zona, int columnas, int y, int alto) {
  for (size_t i = 0; i < N; ++i) pintarPicto(zona[i], celda(i, columnas, y, alto));
}

void tilde(int x, int y) {
  pantalla.drawLine(x, y + 4, x + 3, y + 7, verde);
  pantalla.drawLine(x + 3, y + 7, x + 9, y, verde);
  pantalla.drawLine(x, y + 5, x + 3, y + 8, verde);
  pantalla.drawLine(x + 3, y + 8, x + 9, y + 1, verde);
}

void pintarConfiguracionRed() {
  pantalla.fillScreen(fondo);
  rotulo("Conecta la placa", {16, 32, 378, 72}, 4, 3);
  rotulo("Desde el celular, elegi esta red Wi-Fi", {20, 110, 370, 68}, 3, 2);
  pantalla.fillRoundRect(20, 178, 370, 132, 14, amarillo);
  rotulo(nombreRedConfiguracion(), {28, 191, 354, 53}, 4, 3);
  rotulo(String("Clave: ") + claveRedConfiguracion(), {28, 245, 354, 54}, 3, 2);
  rotulo("Abri en el navegador", {20, 325, 370, 46}, 3, 2);
  rotulo("192.168.4.1", {20, 371, 370, 73}, 5, 3);
}

void pintarTablero() {
  pantalla.fillScreen(fondo);
  if (!tablero.persona.length()) {
    rotulo(errorTablero.length() ? errorTablero : "Conectando el tablero...",
           {25, 110, 360, 280}, 4, 2);
  } else {
    pintarZona(tablero.nucleo, 4, 8, 66);
    pintarZona(tablero.contenido, 3, 80, 115);
    pintarZona(tablero.emociones, 3, 322, 64);

    for (size_t i = 0; i < seleccion.size(); ++i) {
      const Rect area = fichaSeleccion(i);
      pantalla.fillRoundRect(area.x, area.y, area.ancho, area.alto, 6, RGB565_WHITE);
      pantalla.drawRoundRect(area.x, area.y, area.ancho, area.alto, 6, linea);
      rotulo(seleccion[i].etiqueta + " x", area, 2, 1);
    }
    rotulo(String(seleccion.size()) + "/3", {352, seleccionY, 44, 24}, 2, 2);
    pantalla.fillRoundRect(areaEnvio.x, areaEnvio.y, areaEnvio.ancho, areaEnvio.alto, 10,
                           seleccion.empty() || enviando ? linea : amarillo);
    rotulo(enviando ? "Enviando..." : "Enviar", areaEnvio, 3, 3);
    if (errorEnvio.length() || errorTablero.length()) {
      rotulo(errorEnvio.length() ? errorEnvio : errorTablero, {16, 460, 378, 26}, 2, 1, rojo);
    } else if (pedido.id) {
      tilde(24, 469);
      if (pedido.estado != EstadoPedido::Enviado) tilde(36, 469);
      const char *fuente = pedido.fuente == "pictograma" ? "Pictograma"
                         : pedido.fuente == "modelo" ? "Modelo" : "Palabras juntas";
      const String estado = pedido.estado == EstadoPedido::Voy ? "Viene " + pedido.nombre
                          : pedido.estado == EstadoPedido::Visto ? "Visto" : "Enviado";
      rotulo(estado + " - " + pedido.frase + " - " + fuente, {48, 461, 342, 30}, 2, 1);
    }
  }
  rotulo("Pictogramas: ARASAAC, Gobierno de Aragon. Sergio Palao.",
         {25, 485, 360, 8}, 1, 1);
  rotulo("CC BY-NC-SA - arasaac.org", {25, 493, 360, 8}, 1, 1);
}

void pintarAviso() {
  if (aviso == Aviso::Llegada) {
    pantalla.fillScreen(verde);
    pantalla.fillRoundRect(130, 64, 150, 150, 16, RGB565_WHITE);
    if (!pintarImagen(llegadaVisible.imagen, {130, 64, 150, 150})) {
      rotulo(sinTildes(llegadaVisible.nombre).substring(0, 1), {130, 64, 150, 150}, 9, 9, verde);
    }
    rotulo("Viene " + llegadaVisible.nombre, {20, 226, 370, 220}, 6, 3, RGB565_WHITE);
    return;
  }
  pantalla.fillScreen(amarillo);
  const int cantidad = mensajeVisible.conceptos.size();
  for (int i = 0; i < cantidad; ++i) {
    const int columnas = cantidad > 3 ? 3 : cantidad;
    const int fila = i / columnas;
    const int enFila = min(columnas, cantidad - fila * columnas);
    const int ancho = min(114, (378 - (enFila - 1) * 6) / enFila);
    const int x = (anchoPantalla - enFila * ancho - (enFila - 1) * 6) / 2 + i % columnas * (ancho + 6);
    const int y = 20 + fila * 112;
    const Concepto &concepto = mensajeVisible.conceptos[i];
    pantalla.fillRoundRect(x, y, ancho, 104, 10, RGB565_WHITE);
    if (!pintarImagen(concepto.imagen, {x + 5, y + 2, ancho - 10, 75})) {
      rotulo(concepto.palabra, {x + 5, y + 4, ancho - 10, 96}, 3, 2);
    } else {
      rotulo(concepto.palabra, {x + 5, y + 77, ancho - 10, 24}, 2, 1);
    }
  }
  const int y = cantidad > 3 ? 243 : 143;
  rotulo(mensajeVisible.texto, {18, y, 374, 486 - y}, 4, 2);
}

template <size_t N>
const Picto *buscarToque(const std::array<Picto, N> &zona, int columnas, int inicio, int alto, int x, int y) {
  for (size_t i = 0; i < N; ++i) {
    if (zona[i].id.length() && celda(i, columnas, inicio, alto).contiene(x, y)) return &zona[i];
  }
  return nullptr;
}

void tocar(int x, int y) {
  if (aviso != Aviso::Ninguno || enviando || !tablero.persona.length()) return;
  if (areaEnvio.contiene(x, y) && !seleccion.empty()) {
    enviando = enviarSeleccion(seleccion);
    errorEnvio = enviando ? "" : "No pudimos enviar.";
    dibujar = true;
    if (enviando) sonar(Bip::Envio);
    return;
  }
  for (size_t i = 0; i < seleccion.size(); ++i) {
    if (fichaSeleccion(i).contiene(x, y)) {
      seleccion.erase(seleccion.begin() + i);
      errorEnvio = "";
      dibujar = true;
      sonar(Bip::Toque);
      return;
    }
  }
  const Picto *picto = buscarToque(tablero.nucleo, 4, 8, 66, x, y);
  if (!picto) picto = buscarToque(tablero.contenido, 3, 80, 115, x, y);
  if (!picto) picto = buscarToque(tablero.emociones, 3, 322, 64, x, y);
  if (!picto) return;
  const int indice = buscarSeleccion(picto->id);
  if (indice >= 0) seleccion.erase(seleccion.begin() + indice);
  else if (seleccion.size() < maxSeleccion) seleccion.push_back(*picto);
  else {
    errorEnvio = "Hasta tres dibujos.";
    dibujar = true;
    return;
  }
  errorEnvio = "";
  dibujar = true;
  sonar(Bip::Toque);
}

void recibir(Respuesta &respuesta) {
  switch (respuesta.evento) {
    case Evento::TableroActualizado:
      tablero = std::move(respuesta.tablero);
      errorTablero = "";
      break;
    case Evento::PedidoCreado:
      enviando = false;
      seleccion.clear();
      errorEnvio = "";
      pedido = std::move(respuesta.pedido);
      memoria.putULong64("pedido", pedido.id);
      break;
    case Evento::PedidoActualizado:
      if (pedido.id == respuesta.pedido.id && pedido.estado >= respuesta.pedido.estado) return;
      pedido = std::move(respuesta.pedido);
      if (pedido.estado == EstadoPedido::Voy && pedido.id > ultimaLlegada) llegadaPendiente = pedido;
      break;
    case Evento::MensajeNuevo:
      if (respuesta.mensaje.id <= ultimoMensaje || respuesta.mensaje.id <= mensajePendiente.id) return;
      mensajePendiente = std::move(respuesta.mensaje);
      break;
    case Evento::ErrorAlEnviar:
      enviando = false;
      errorEnvio = respuesta.error;
      break;
    case Evento::ProblemaTablero:
      if (errorTablero == respuesta.error) return;
      errorTablero = respuesta.error;
      break;
  }
  dibujar = true;
}

void actualizarAviso() {
  const uint32_t ahora = millis();
  if (aviso != Aviso::Ninguno && static_cast<int32_t>(ahora - avisoHasta) >= 0) {
    aviso = Aviso::Ninguno;
    dibujar = true;
  }
  if (aviso == Aviso::Ninguno && llegadaPendiente.id) {
    llegadaVisible = std::move(llegadaPendiente);
    llegadaPendiente = {};
    ultimaLlegada = llegadaVisible.id;
    memoria.putULong64("llegada", ultimaLlegada);
    aviso = Aviso::Llegada;
    avisoHasta = ahora + duracionAviso;
    prepararImagen(llegadaVisible.imagen, true);
    sonar(Bip::Llegada);
    dibujar = true;
  } else if (aviso != Aviso::Llegada && mensajePendiente.id) {
    mensajeVisible = std::move(mensajePendiente);
    mensajePendiente = {};
    ultimoMensaje = mensajeVisible.id;
    memoria.putULong64("mensaje", ultimoMensaje);
    aviso = Aviso::Mensaje;
    avisoHasta = ahora + duracionAviso;
    for (const auto &concepto : mensajeVisible.conceptos) prepararImagen(concepto.imagen, true);
    sonar(Bip::Mensaje);
    dibujar = true;
  }
}

void precargar() {
  static uint32_t ultima = 0;
  if (millis() - ultima < 750) return;
  ultima = millis();
  if (aviso == Aviso::Llegada) prepararImagen(llegadaVisible.imagen, true);
  if (aviso == Aviso::Mensaje) {
    for (const auto &concepto : mensajeVisible.conceptos) prepararImagen(concepto.imagen, true);
  }
  for (const auto &picto : tablero.nucleo) prepararImagen(picto.imagen, false);
  for (const auto &picto : tablero.contenido) prepararImagen(picto.imagen, false);
  for (const auto &picto : tablero.emociones) prepararImagen(picto.imagen, false);
}
}  // namespace

void setup() {
  Serial.begin(115200);
  if (!iniciarHardware()) {
    Serial.println("No se pudo iniciar la pantalla. Revisa que OPI PSRAM este habilitada.");
    return;
  }
  uint32_t clave = 2166136261u;
  for (const char *c : {direccion, codigoTablero}) {
    for (; *c; ++c) clave = (clave ^ static_cast<uint8_t>(*c)) * 16777619u;
  }
  char nombreMemoria[16];
  snprintf(nombreMemoria, sizeof nombreMemoria, "habla%08lx", static_cast<unsigned long>(clave));
  memoria.begin(nombreMemoria, false);
  ultimaLlegada = memoria.getULong64("llegada");
  ultimoMensaje = memoria.getULong64("mensaje");
  if (!iniciarConexion(memoria.getULong64("pedido"), ultimoMensaje)) errorTablero = "No pudimos iniciar la conexion.";
}

void loop() {
  if (!pantalla.getFramebuffer()) { delay(1000); return; }
  if (atenderRed()) dibujar = true;
  while (auto respuesta = respuestaDisponible()) recibir(*respuesta);
  while (auto imagen = imagenDisponible()) {
    Recurso *recurso = buscarRecurso(imagen->url);
    if (!recurso) continue;
    recurso->pendiente = false;
    if (!imagen->pixeles) continue;
    recurso->imagen = std::move(imagen);
    dibujar = true;
  }
  actualizarAviso();
  precargar();
  int x, y;
  if (!configurandoRed() && toqueNuevo(x, y)) tocar(x, y);
  if (dibujar) {
    if (configurandoRed()) pintarConfiguracionRed();
    else if (aviso == Aviso::Ninguno) pintarTablero();
    else pintarAviso();
    pantalla.flush();
    dibujar = false;
  }
  delay(5);
}
