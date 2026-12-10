#include "Red.h"
#include "Contrato.h"

#include <Preferences.h>
#include <WebServer.h>
#include <WiFi.h>
#include <esp_random.h>
#include <time.h>

namespace {
constexpr uint32_t esperaAntesDelPortal = 12000;
constexpr uint32_t tiempoParaConectar = 16000;
constexpr uint32_t tiempoParaLeerRespuesta = 3500;

enum class Intento { Disponible, Agendado, Conectando, Conectado, Fallido };

struct Credenciales {
  char red[33] = {};
  char clave[65] = {};
};

WebServer portal(80);
Intento intento = Intento::Disponible;
Credenciales candidata;
String aviso;
char nombrePortal[24];
char clavePortal[12];
uint32_t sinConexionDesde;
uint32_t cambioEn;
bool activo = false;

String escapar(String valor) {
  valor.replace("&", "&amp;");
  valor.replace("<", "&lt;");
  valor.replace(">", "&gt;");
  valor.replace("\"", "&quot;");
  valor.replace("'", "&#39;");
  return valor;
}

void mostrarPortal() {
  if (portal.client().localIP() != WiFi.softAPIP()) {
    portal.send(404);
    return;
  }

  const bool pendiente = intento == Intento::Agendado || intento == Intento::Conectando;
  String html = F("<!doctype html><html lang=es><meta charset=utf-8>"
                  "<meta name=viewport content='width=device-width,initial-scale=1'>"
                  "<title>Wi-Fi de la placa</title>");
  if (pendiente) html += F("<meta http-equiv=refresh content=2>");
  html += F("<style>body{margin:24px auto;padding:0 16px;max-width:28rem;background:#fff6ea;color:#211810;font:18px system-ui}"
            "label{display:block;margin:1rem 0}input,button{box-sizing:border-box;width:100%;font:inherit;padding:.75rem;border:2px solid;border-radius:.5rem}"
            "button{background:#ffe169;font-weight:bold}</style><h1>Conectá la placa al Wi-Fi</h1>");
  if (aviso.length()) html += "<p role=status>" + escapar(aviso) + "</p>";
  if (!pendiente && intento != Intento::Conectado) {
    html += F("<p>Elegí una red de 2,4 GHz del mismo router que la computadora.</p>"
              "<form action='/conectar' method=post><label>Nombre de la red"
              "<input name=red list=redes maxlength=32 required></label><datalist id=redes>");
    const int cantidad = min(20, static_cast<int>(WiFi.scanComplete()));
    for (int indice = 0; indice < cantidad; ++indice) {
      const String red = WiFi.SSID(indice);
      if (red.length()) html += "<option value=\"" + escapar(red) + "\">";
    }
    html += F("</datalist><label>Contraseña de esa red<input type=password name=clave maxlength=64></label>"
              "<button>Conectar</button></form>");
  }
  portal.sendHeader("Cache-Control", "no-store");
  portal.send(200, "text/html; charset=utf-8", html);
}

void recibirCredenciales() {
  if (portal.client().localIP() != WiFi.softAPIP()) {
    portal.send(404);
    return;
  }
  if (intento == Intento::Disponible || intento == Intento::Fallido) {
    const String red = portal.arg("red");
    const String clave = portal.arg("clave");
    if (!red.length() || red.length() > 32 || clave.length() > 64 || (clave.length() && clave.length() < 8)) {
      aviso = "Revisá el nombre y la contraseña de la red.";
    } else {
      red.toCharArray(candidata.red, sizeof candidata.red);
      clave.toCharArray(candidata.clave, sizeof candidata.clave);
      intento = Intento::Agendado;
      cambioEn = millis();
      aviso = "Conectando la placa…";
    }
  }
  portal.sendHeader("Location", "/");
  portal.sendHeader("Cache-Control", "no-store");
  portal.send(303);
}

bool abrirPortal() {
  const uint32_t identificador = static_cast<uint32_t>(ESP.getEfuseMac());
  snprintf(nombrePortal, sizeof nombrePortal, "Habla-ESP-%04lX", static_cast<unsigned long>(identificador & 0xffff));
  snprintf(clavePortal, sizeof clavePortal, "J%08lX", static_cast<unsigned long>(esp_random()));
  if (!WiFi.mode(WIFI_AP_STA) || !WiFi.softAP(nombrePortal, clavePortal, 1, false, 1)) return false;
  WiFi.scanNetworks(true);
  portal.begin();
  aviso = "";
  intento = Intento::Disponible;
  activo = true;
  Serial.printf("Configuracion Wi-Fi: red %s, abre %s. Clave de acceso en pantalla.\n",
                nombrePortal, WiFi.softAPIP().toString().c_str());
  return true;
}

void cerrarPortal() {
  portal.stop();
  WiFi.scanDelete();
  WiFi.softAPdisconnect(true);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  candidata = {};
  activo = false;
  sinConexionDesde = millis();
}

bool guardarCredenciales() {
  Preferences memoria;
  return memoria.begin("habla-red", false) &&
         memoria.putBytes("wifi", &candidata, sizeof candidata) == sizeof candidata;
}
}  // namespace

void iniciarRed() {
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);

  Credenciales guardadas;
  Preferences memoria;
  if (memoria.begin("habla-red", true) && memoria.getBytesLength("wifi") == sizeof guardadas) {
    memoria.getBytes("wifi", &guardadas, sizeof guardadas);
  }
  guardadas.red[sizeof guardadas.red - 1] = 0;
  guardadas.clave[sizeof guardadas.clave - 1] = 0;

  if (guardadas.red[0]) WiFi.begin(guardadas.red, guardadas.clave);
  else if (wifiRed[0]) WiFi.begin(wifiRed, wifiClave);
  else WiFi.begin();
  configTime(0, 0, "time.cloudflare.com", "pool.ntp.org");

  portal.on("/", HTTP_GET, mostrarPortal);
  portal.on("/conectar", HTTP_POST, recibirCredenciales);
  portal.onNotFound(mostrarPortal);
  sinConexionDesde = millis();
}

bool atenderRed() {
  const uint32_t ahora = millis();
  if (!activo) {
    if (WiFi.status() == WL_CONNECTED) sinConexionDesde = ahora;
    else if (ahora - sinConexionDesde >= esperaAntesDelPortal) {
      sinConexionDesde = ahora;
      return abrirPortal();
    }
    return false;
  }

  portal.handleClient();
  if (intento == Intento::Agendado && ahora - cambioEn >= 300) {
    WiFi.scanDelete();
    WiFi.setAutoReconnect(false);
    WiFi.disconnect(false, false);
    WiFi.begin(candidata.red, candidata.clave);
    intento = Intento::Conectando;
    cambioEn = ahora;
  } else if (intento == Intento::Conectando) {
    if (WiFi.status() == WL_CONNECTED && WiFi.SSID() == candidata.red) {
      const bool guardada = guardarCredenciales();
      intento = Intento::Conectado;
      cambioEn = ahora;
      aviso = guardada ? "La placa está conectada. Volvé a tu Wi-Fi habitual."
                      : "La placa está conectada. La red no quedó guardada.";
      candidata = {};
      Serial.printf("Wi-Fi conectado: IP %s; red %s.\n", WiFi.localIP().toString().c_str(),
                    guardada ? "guardada" : "sin guardar");
    } else if (ahora - cambioEn >= tiempoParaConectar) {
      WiFi.disconnect(false, false);
      candidata = {};
      intento = Intento::Fallido;
      aviso = "La placa no pudo conectarse. Revisá la red y la contraseña.";
      WiFi.scanNetworks(true);
    }
  } else if ((intento == Intento::Conectado && ahora - cambioEn >= tiempoParaLeerRespuesta) ||
             ((intento == Intento::Disponible || intento == Intento::Fallido) && WiFi.status() == WL_CONNECTED)) {
    cerrarPortal();
    return true;
  }
  return false;
}

bool configurandoRed() { return activo; }
const char *nombreRedConfiguracion() { return nombrePortal; }
const char *claveRedConfiguracion() { return clavePortal; }
