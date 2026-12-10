#include "Contrato.h"
#include "Red.h"

#include <HTTPClient.h>
#include <NetworkClientSecure.h>
#include <PNGdec.h>
#include <WiFi.h>
#include <cJSON.h>
#include <esp_heap_caps.h>
#include <time.h>

namespace {
constexpr uint32_t intervaloRespuestas = 3000;
constexpr uint32_t intervaloTablero = 20000;
constexpr size_t limiteJson = 128 * 1024;
constexpr size_t limitePng = 4 * 1024 * 1024;
constexpr size_t maxAnchoPng = 2048;

QueueHandle_t entradas;
QueueHandle_t salidas;
QueueHandle_t imagenesPendientes;
QueueHandle_t imagenesTerminadas;
uint64_t idPedido;
uint64_t idMensaje;

class Descarga : public Stream {
 public:
  explicit Descarga(size_t limite) : limite(limite) {}
  ~Descarga() override { free(datos); }
  Descarga(const Descarga &) = delete;
  Descarga &operator=(const Descarga &) = delete;

  size_t write(uint8_t byte) override { return write(&byte, 1); }
  size_t write(const uint8_t *bytes, size_t cantidad) override {
    if (cantidad > limite - longitud) return 0;
    if (longitud + cantidad > capacidad) {
      size_t nueva = min(limite, max(longitud + cantidad, max(capacidad * 2, size_t{4096})));
      auto *memoria = static_cast<uint8_t *>(heap_caps_realloc(datos, nueva, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT));
      if (!memoria) return 0;
      datos = memoria;
      capacidad = nueva;
    }
    memcpy(datos + longitud, bytes, cantidad);
    longitud += cantidad;
    return cantidad;
  }

  int available() override { return 0; }
  int read() override { return -1; }
  int peek() override { return -1; }
  uint8_t *datos = nullptr;
  size_t longitud = 0;

 private:
  size_t capacidad = 0;
  const size_t limite;
};

bool consultar(const String &url, Descarga &descarga, int &estado, const String *cuerpo = nullptr, bool api = false) {
  estado = 0;
  if (WiFi.status() != WL_CONNECTED) return false;
  NetworkClient plana;
  NetworkClientSecure segura;
  HTTPClient http;
  if (url.startsWith("https://")) {
    if (time(nullptr) < 1700000000) return false;
    segura.useBuiltinCACertBundle();
    segura.setHandshakeTimeout(4);
    if (!http.begin(segura, url)) return false;
  } else if (api && url.startsWith("http://")) {
    if (!http.begin(plana, url)) return false;
  } else {
    return false;
  }

  http.setConnectTimeout(2500);
  http.setTimeout(cuerpo ? 6500 : 3500);
  if (api) http.addHeader("apikey", clavePublicable);
  if (cuerpo) http.addHeader("Content-Type", "application/json");
  estado = cuerpo ? http.POST(*cuerpo) : http.GET();
  if (estado != (cuerpo ? 201 : 200)) return false;
  return http.writeToStream(&descarga) > 0;
}

String urlApi(const String &ruta) {
  String base(direccion);
  while (base.endsWith("/")) base.remove(base.length() - 1);
  return base + "/api/placa/" + codigoTablero + ruta;
}

using Json = std::unique_ptr<cJSON, decltype(&cJSON_Delete)>;

Json leerApi(const String &ruta, int &estado, const String *cuerpo = nullptr) {
  Descarga descarga(limiteJson);
  if (!consultar(urlApi(ruta), descarga, estado, cuerpo, true)) return {nullptr, &cJSON_Delete};
  return {cJSON_ParseWithLength(reinterpret_cast<char *>(descarga.datos), descarga.longitud), &cJSON_Delete};
}

const cJSON *campo(const cJSON *objeto, const char *nombre) {
  return cJSON_GetObjectItemCaseSensitive(objeto, nombre);
}

String texto(const cJSON *objeto, const char *nombre) {
  const char *valor = cJSON_GetStringValue(campo(objeto, nombre));
  return valor ? String(valor) : String();
}

uint64_t id(const cJSON *objeto) {
  double valor = cJSON_GetNumberValue(campo(objeto, "id"));
  if (!(valor > 0 && valor <= 9007199254740991.0)) return 0;
  auto entero = static_cast<uint64_t>(valor);
  return valor == entero ? entero : 0;
}

String idTexto(uint64_t valor) {
  char digitos[24];
  snprintf(digitos, sizeof digitos, "%llu", static_cast<unsigned long long>(valor));
  return String(digitos);
}

template <size_t N>
void leerZona(const cJSON *json, std::array<Picto, N> &destino, bool posicionFija) {
  size_t indice = 0;
  const cJSON *item = nullptr;
  cJSON_ArrayForEach(item, json) {
    if (texto(item, "estado") != "listo") continue;
    if (posicionFija) {
      const cJSON *posicion = campo(item, "posicion");
      if (!cJSON_IsNumber(posicion) || posicion->valueint < 0 || posicion->valueint >= N) continue;
      indice = posicion->valueint;
    }
    if (indice >= N) break;
    destino[indice] = {texto(item, "id"), texto(item, "etiqueta"), texto(item, "imagen"),
                       cJSON_IsTrue(campo(item, "urgente"))};
    if (!posicionFija) ++indice;
  }
}

bool leerPedido(const cJSON *json, Pedido &pedido) {
  const String estado = texto(json, "estado");
  if (estado == "enviado") pedido.estado = EstadoPedido::Enviado;
  else if (estado == "visto") pedido.estado = EstadoPedido::Visto;
  else if (estado == "voy") pedido.estado = EstadoPedido::Voy;
  else return false;
  pedido.id = id(json);
  pedido.frase = texto(json, "frase");
  pedido.fuente = texto(json, "fuente");
  pedido.nombre = texto(json, "tomadoNombre");
  pedido.imagen = texto(json, "tomadoImagen");
  return pedido.id && pedido.frase.length();
}

void emitir(std::unique_ptr<Respuesta> respuesta) {
  auto *enCola = respuesta.get();
  if (xQueueSend(salidas, &enCola, portMAX_DELAY) == pdTRUE) respuesta.release();
}

void problema(Evento evento, const char *mensaje) {
  auto respuesta = std::make_unique<Respuesta>();
  respuesta->evento = evento;
  respuesta->error = mensaje;
  emitir(std::move(respuesta));
}

bool actualizarTablero() {
  int estado;
  auto json = leerApi("", estado);
  Serial.printf("Tablero HTTP %d (Wi-Fi %s)\n", estado, WiFi.status() == WL_CONNECTED ? "conectado" : "sin conexion");
  const cJSON *zonas = campo(json.get(), "zonas");
  const String persona = texto(campo(json.get(), "tablero"), "persona");
  if (!cJSON_IsObject(zonas) || !persona.length()) {
    problema(Evento::ProblemaTablero, WiFi.status() != WL_CONNECTED ? "Buscando Wi-Fi..."
            : estado == 404 ? "No esta esta familia."
            : (estado == 401 || estado == 403) ? "Revisa la clave del proyecto."
            : "No pudimos cargar el tablero.");
    return false;
  }
  auto respuesta = std::make_unique<Respuesta>();
  respuesta->evento = Evento::TableroActualizado;
  respuesta->tablero.persona = persona;
  leerZona(campo(zonas, "nucleo"), respuesta->tablero.nucleo, true);
  leerZona(campo(zonas, "contenido"), respuesta->tablero.contenido, false);
  leerZona(campo(zonas, "emocion"), respuesta->tablero.emociones, true);
  emitir(std::move(respuesta));
  return true;
}

void enviar(const std::vector<Picto> &seleccion) {
  Json json(cJSON_CreateObject(), &cJSON_Delete);
  cJSON *ids = json ? cJSON_AddArrayToObject(json.get(), "ids") : nullptr;
  if (ids) {
    for (const auto &picto : seleccion) cJSON_AddItemToArray(ids, cJSON_CreateString(picto.id.c_str()));
  }
  std::unique_ptr<char, decltype(&cJSON_free)> datos(ids ? cJSON_PrintUnformatted(json.get()) : nullptr, &cJSON_free);
  int estado = 0;
  String cuerpo(datos ? datos.get() : "");
  auto resultado = datos ? leerApi("/pedidos", estado, &cuerpo) : Json(nullptr, &cJSON_Delete);
  auto respuesta = std::make_unique<Respuesta>();
  if (!leerPedido(resultado.get(), respuesta->pedido) || respuesta->pedido.estado != EstadoPedido::Enviado) {
    problema(Evento::ErrorAlEnviar, estado == 400 || estado == 422 ? "Revisa la seleccion." : "No llego. Podes reintentar.");
    return;
  }
  idPedido = respuesta->pedido.id;
  respuesta->evento = Evento::PedidoCreado;
  emitir(std::move(respuesta));
}

void actualizarPedido() {
  if (!idPedido) return;
  int estado;
  auto json = leerApi("/pedidos/" + idTexto(idPedido), estado);
  auto respuesta = std::make_unique<Respuesta>();
  if (!leerPedido(json.get(), respuesta->pedido) || respuesta->pedido.id != idPedido) return;
  respuesta->evento = Evento::PedidoActualizado;
  emitir(std::move(respuesta));
}

bool leerMensaje(const cJSON *json, Mensaje &mensaje) {
  mensaje.id = id(json);
  mensaje.texto = texto(json, "texto");
  const cJSON *conceptos = campo(json, "conceptos");
  const int cantidad = cJSON_GetArraySize(conceptos);
  if (!mensaje.id || !mensaje.texto.length() || !cJSON_IsArray(conceptos) || cantidad < 2 || cantidad > 5) return false;
  const cJSON *concepto = nullptr;
  cJSON_ArrayForEach(concepto, conceptos) {
    String palabra = texto(concepto, "palabra");
    if (!palabra.length()) return false;
    mensaje.conceptos.push_back({palabra, texto(concepto, "imagen")});
  }
  return true;
}

void actualizarMensajes() {
  // Una lectura inicial puede traer varias páginas. Mostramos solo el último de cada tanda de consultas.
  Mensaje ultimo;
  for (int pagina = 0; pagina < 5; ++pagina) {
    int estado;
    auto json = leerApi("/mensajes?desde=" + idTexto(max(idMensaje, ultimo.id)), estado);
    if (!cJSON_IsArray(json.get())) break;
    const cJSON *item = nullptr;
    cJSON_ArrayForEach(item, json.get()) {
      if (id(item) <= max(idMensaje, ultimo.id)) continue;
      Mensaje nuevo;
      if (leerMensaje(item, nuevo)) ultimo = std::move(nuevo);
    }
    if (!ultimo.id || cJSON_GetArraySize(json.get()) < 100) break;
  }
  if (!ultimo.id) return;
  idMensaje = ultimo.id;
  auto respuesta = std::make_unique<Respuesta>();
  respuesta->evento = Evento::MensajeNuevo;
  respuesta->mensaje = std::move(ultimo);
  emitir(std::move(respuesta));
}

void cicloConexion(void *) {
  uint32_t proximoTablero = millis();
  uint32_t proximasRespuestas = millis();
  for (;;) {
    std::vector<Picto> *entrada = nullptr;
    if (xQueueReceive(entradas, &entrada, pdMS_TO_TICKS(100)) == pdTRUE) {
      std::unique_ptr<std::vector<Picto>> seleccion(entrada);
      enviar(*seleccion);
    }
    const uint32_t ahora = millis();
    if (static_cast<int32_t>(ahora - proximoTablero) >= 0) {
      proximoTablero = ahora + (actualizarTablero() ? intervaloTablero : intervaloRespuestas);
    }
    if (static_cast<int32_t>(ahora - proximasRespuestas) >= 0) {
      proximasRespuestas = ahora + intervaloRespuestas;
      actualizarPedido();
      actualizarMensajes();
    }
  }
}

struct EscalaPng {
  PNG &png;
  uint16_t *pixeles;
  int ancho;
  int alto;
};

int escalarLinea(PNGDRAW *linea) {
  auto &destino = *static_cast<EscalaPng *>(linea->pUser);
  static uint16_t fila[maxAnchoPng];
  const int alto = destino.png.getHeight();
  const int inicio = (linea->y * destino.alto + alto - 1) / alto;
  const int fin = ((linea->y + 1) * destino.alto + alto - 1) / alto;
  if (inicio == fin) return 1;
  destino.png.getLineAsRGB565(linea, fila, PNG_RGB565_LITTLE_ENDIAN, 0x00ffffff);
  for (int y = inicio; y < fin; ++y) {
    auto *salida = destino.pixeles + (y + (ladoImagen - destino.alto) / 2) * ladoImagen + (ladoImagen - destino.ancho) / 2;
    for (int x = 0; x < destino.ancho; ++x) salida[x] = fila[x * linea->iWidth / destino.ancho];
  }
  return 1;
}

void descargarImagen(Imagen &imagen, PNG &png) {
  Descarga descarga(limitePng);
  int estado;
  if (!consultar(imagen.url, descarga, estado)
      || png.openRAM(descarga.datos, descarga.longitud, escalarLinea) != PNG_SUCCESS) return;

  const int ancho = png.getWidth();
  const int alto = png.getHeight();
  if (ancho < 1 || ancho > maxAnchoPng || alto < 1 || alto > maxAnchoPng) {
    png.close();
    return;
  }
  imagen.pixeles.reset(static_cast<uint16_t *>(ps_malloc(ladoImagen * ladoImagen * sizeof(uint16_t))));
  if (imagen.pixeles) {
    memset(imagen.pixeles.get(), 0xff, ladoImagen * ladoImagen * sizeof(uint16_t));
    const int ladoMayor = max(ancho, alto);
    EscalaPng escala{png, imagen.pixeles.get(), max(1, ancho * int(ladoImagen) / ladoMayor),
                    max(1, alto * int(ladoImagen) / ladoMayor)};
    if (png.decode(&escala, PNG_CHECK_CRC) != PNG_SUCCESS) imagen.pixeles.reset();
  }
  png.close();
}

void cicloImagenes(void *) {
  void *memoriaPng = ps_malloc(sizeof(PNG));
  PNG *png = memoriaPng ? new (memoriaPng) PNG() : nullptr;
  for (;;) {
    Imagen *enCola = nullptr;
    if (xQueueReceive(imagenesPendientes, &enCola, portMAX_DELAY) != pdTRUE) continue;
    std::unique_ptr<Imagen> imagen(enCola);
    if (png) descargarImagen(*imagen, *png);
    if (xQueueSend(imagenesTerminadas, &enCola, portMAX_DELAY) == pdTRUE) imagen.release();
  }
}

template <typename T>
std::unique_ptr<T> retirar(QueueHandle_t cola) {
  T *valor = nullptr;
  if (cola) xQueueReceive(cola, &valor, 0);
  return std::unique_ptr<T>(valor);
}
}  // namespace

bool iniciarConexion(uint64_t ultimoPedido, uint64_t ultimoMensaje) {
  idPedido = ultimoPedido;
  idMensaje = ultimoMensaje;
  entradas = xQueueCreate(1, sizeof(void *));
  salidas = xQueueCreate(12, sizeof(void *));
  imagenesPendientes = xQueueCreate(24, sizeof(void *));
  imagenesTerminadas = xQueueCreate(12, sizeof(void *));
  if (!entradas || !salidas || !imagenesPendientes || !imagenesTerminadas) return false;

  iniciarRed();

  return xTaskCreatePinnedToCore(cicloConexion, "API", 10240, nullptr, 2, nullptr, 0) == pdPASS
      && xTaskCreatePinnedToCore(cicloImagenes, "Imagenes", 10240, nullptr, 1, nullptr, 0) == pdPASS;
}

bool enviarSeleccion(const std::vector<Picto> &seleccion) {
  if (!entradas) return false;
  auto copia = std::make_unique<std::vector<Picto>>(seleccion);
  auto *enCola = copia.get();
  if (xQueueSend(entradas, &enCola, 0) != pdTRUE) return false;
  copia.release();
  return true;
}

std::unique_ptr<Respuesta> respuestaDisponible() {
  return retirar<Respuesta>(salidas);
}

bool pedirImagen(const String &url, bool prioritaria) {
  if (!imagenesPendientes || !url.startsWith("https://")) return false;
  auto imagen = std::make_unique<Imagen>();
  imagen->url = url;
  auto *enCola = imagen.get();
  auto resultado = prioritaria ? xQueueSendToFront(imagenesPendientes, &enCola, 0) : xQueueSend(imagenesPendientes, &enCola, 0);
  if (resultado != pdTRUE) return false;
  imagen.release();
  return true;
}

std::unique_ptr<Imagen> imagenDisponible() {
  return retirar<Imagen>(imagenesTerminadas);
}
