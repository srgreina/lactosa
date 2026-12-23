(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var VERSION_APP = '2.8.0', FECHA_APP = '23/12/2026';
  var K = { marcas: 'lac.marcas', hist: 'lac.hist', cache: 'lac.cache', extras: 'lac.extras', fallos: 'lac.fallos', aj: 'lac.aj', intro: 'lac.intro' };
  var CAMPOS = ['code','product_name','generic_name','brands','labels','labels_tags','ingredients_text','ingredients_text_es','ingredients_text_en','ingredients_text_fr','ingredients_text_de','ingredients_text_it','ingredients_text_pt','ingredients_tags','allergens','allergens_tags','traces','traces_tags','categories_tags','states_tags','last_modified_t','image_front_small_url','image_ingredients_url'].join(',');
  var estado = nuevoEstado(null);

  // ---------- almacenamiento ----------
  function leer(k, def) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function escribe(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function guardar(k, v) { // memoria llena: se libera lo más antiguo de la base propia para no perder nunca vetados ni verificados
    if (escribe(k, v)) return true;
    var c = cacheBD(), q = prescindibles(c);
    q.slice(0, Math.ceil(q.length / 2)).forEach(function (x) { delete c[x]; });
    return escribe(K.cache, c) && (k === K.cache || escribe(k, v));
  }
  function prescindibles(c, salvo) { // fichas descargadas que no son vuestras, de más antigua a más nueva
    var marcas = leer(K.marcas, {});
    return Object.keys(c).filter(function (x) { return !marcas[x] && !c[x].p._manual && x !== salvo; }).sort(function (a, b) { return c[a].t - c[b].t; });
  }
  var CACHE_BD = null; // la base se lee una vez y se mantiene en memoria
  function cacheBD() { return CACHE_BD || (CACHE_BD = leer(K.cache, {})); }
  function fechaES(t) { return new Date(t).toLocaleDateString('es-ES'); }
  function horaES(t) { return new Date(t).toLocaleString('es-ES', { hourCycle: 'h23', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }

  function irArriba() { window.scrollTo({ top: 0, behavior: 'smooth' }); }

  // ---------- registro de fallos (solo en este móvil; no se envía a ningún sitio) ----------
  var MAX_FALLOS = 200;
  var TIPOS = {
    error_js: 'Error interno', red_off: 'Open Food Facts no responde', sin_ficha: 'Producto sin ficha', camara: 'Cámara',
    lectura_dudosa: 'Lectura de código dudosa', foto_codigo: 'Foto del código ilegible', ocr_fallo: 'OCR fallido', ocr_baja: 'OCR poco seguro', ocr_vacio: 'OCR sin texto',
    alt_fallo: 'Alternativas: fallo de red', alt_vacio: 'Alternativas: sin resultados', falso_verde: 'Falso verde (debería ser más estricto)',
    falso_rojo: 'Falso rojo (demasiado estricto)'
  };
  function reg(tipo, det, ean, extra) {
    try {
      var l = leer(K.fallos, []), ahora = Date.now(), u = l[l.length - 1];
      det = String(det == null ? '' : det).slice(0, 300);
      if (u && u.tipo === tipo && u.ean === (ean || null) && u.det === det && ahora - u.t < 60000) { u.n = (u.n || 1) + 1; u.t = ahora; }
      else { var e = { t: ahora, tipo: tipo, ean: ean || null, det: det, n: 1 }; if (extra) Object.keys(extra).forEach(function (k) { e[k] = String(extra[k] == null ? '' : extra[k]).slice(0, 700); }); l.push(e); }
      if (l.length > MAX_FALLOS) l = l.slice(l.length - MAX_FALLOS);
      guardar(K.fallos, l);
    } catch (e) {}
  }
  window.addEventListener('error', function (e) { reg('error_js', (e && e.message || 'error') + (e && e.lineno ? ' (línea ' + e.lineno + ')' : '')); });
  window.addEventListener('unhandledrejection', function (e) { reg('error_js', 'promesa: ' + (e && e.reason && (e.reason.message || e.reason) || 'rechazada')); });
  function textoFallos() {
    var l = leer(K.fallos, []), t = ['Registro de fallos · Lactosa v' + VERSION_APP + ' · ' + horaES(Date.now()), 'Navegador: ' + (navigator.userAgent || '').slice(0, 160), 'Entradas: ' + l.length, ''];
    l.slice().reverse().forEach(function (f) {
      t.push(horaES(f.t) + ' · ' + (TIPOS[f.tipo] || f.tipo) + (f.n > 1 ? ' (×' + f.n + ')' : '') + (f.ean ? ' · EAN ' + f.ean : '') + (f.det ? ' · ' + f.det : ''));
      if (f.nombre) t.push('    Producto: ' + f.nombre);
      if (f.nivel) t.push('    Resultado de la app: ' + f.nivel);
      if (f.ing) t.push('    Ingredientes: ' + f.ing);
    });
    return t.join('\n');
  }

  // ---------- navegación ----------
  document.querySelectorAll('nav button').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('nav button').forEach(function (x) { x.classList.toggle('on', x === b); });
      document.querySelectorAll('.vista').forEach(function (v) { v.classList.toggle('activa', v.id === b.dataset.v); });
      if (b.dataset.v !== 'v-scan') detenerCamara();
      if (b.dataset.v === 'v-lista') pintaListas();
      if (b.dataset.v === 'v-copia') { $('copiaMsg').textContent = ''; pintaFallos(); }
    });
  });
  var reanudar = false; // iPhone: al volver de otra app la cámara se reanuda sola si estaba en escaneo continuo
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { reanudar = !!camStream && $('chkCont').checked; detenerCamara(); }
    else if (reanudar) { reanudar = false; if ($('v-scan').classList.contains('activa')) iniciarCamara(); }
  });

  // ---------- ajustes de escaneo (se recuerdan en el móvil) y leyenda de colores ----------
  (function () {
    var aj = leer(K.aj, {});
    $('chkCont').checked = aj.cont !== false; $('chkAuto').checked = !!aj.auto;
    function guardaAj() { guardar(K.aj, { cont: $('chkCont').checked, auto: $('chkAuto').checked }); }
    $('chkCont').addEventListener('change', guardaAj); $('chkAuto').addEventListener('change', guardaAj);
    if (!leer(K.intro, false)) $('intro').classList.remove('oculto');
    $('btnIntro').addEventListener('click', function () { guardar(K.intro, true); $('intro').classList.add('oculto'); });
    $('btnLeyenda').addEventListener('click', function () { $('intro').classList.remove('oculto'); irArriba(); });
  })();

  // ---------- cámara (lector nativo si existe; ZXing de respaldo) ----------
  var camStream = null, camToken = 0, camTimer = null, camIdle = null, reader = null, ultimo = { ean: null, t: 0 };
  function camMsg(t) { $('camMsg').textContent = t || ''; }
  function cargaZX() { return typeof ZXing !== 'undefined' ? Promise.resolve() : cargaScript('zxing.min.js?v=' + VERSION_APP); }
  function nuevoReader() {
    var hints = new Map();
    hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8, ZXing.BarcodeFormat.UPC_A]);
    hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
    return new ZXing.BrowserMultiFormatReader(hints, 150);
  }
  function detectorNativo() {
    try { return ('BarcodeDetector' in window) ? new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a'] }) : null; } catch (e) { return null; }
  }
  function detenerCamara() {
    camToken++; clearTimeout(camTimer); clearTimeout(camIdle); camTimer = null; // clearTimeout también anula los setInterval
    if (camStream) { try { camStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} camStream = null; }
    try { $('video').srcObject = null; } catch (e) {}
    $('camBox').style.display = 'none';
    $('camBox').parentNode.insertBefore($('btnCam'), $('camBox')); $('btnCam').textContent = 'Activar cámara';
  }
  function programaInactividad() {
    clearTimeout(camIdle);
    camIdle = setTimeout(function () { detenerCamara(); camMsg('Cámara parada tras 90 s sin lecturas, para ahorrar batería.'); }, 90000);
  }
  var visto = { ean: null, t: 0 };
  function alDetectar(txt) {
    var ean = Motor.validaEAN(txt); if (!ean) return;
    var ahora = Date.now();
    // Una lectura aislada puede ser un error de la cámara aunque el dígito de control cuadre: se exigen dos lecturas iguales seguidas
    if (ean !== visto.ean || ahora - visto.t > 2500) {
      if (visto.ean && ean !== visto.ean && visto.ean !== ultimo.ean && ahora - visto.t <= 2500) reg('lectura_dudosa', 'lecturas distintas seguidas: ' + visto.ean + ' y ' + ean);
      visto = { ean: ean, t: ahora }; return;
    }
    if (ean === ultimo.ean && ahora - ultimo.t < 6000) { ultimo.t = ahora; return; } // el mismo producto, aún delante de la cámara
    if (ultimo.ean && ahora - ultimo.t < 1000) return; // enfriamiento entre lecturas distintas
    ultimo = { ean: ean, t: ahora };
    try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) {}
    if ($('chkCont').checked) { camMsg('Leído ' + ean + '. Apunta al siguiente producto…'); programaInactividad(); }
    else { detenerCamara(); camMsg(''); }
    buscar(ean);
  }
  function bucleNativo(det, v, token) {
    var ocupado = false;
    camTimer = setInterval(function () {
      if (ocupado || token !== camToken || v.readyState < 2) return;
      ocupado = true;
      det.detect(v).then(function (r) { ocupado = false; if (token === camToken && r && r.length) alDetectar(r[0].rawValue); })
        .catch(function () { ocupado = false; if (token !== camToken) return; clearInterval(camTimer); usaZXing(v, token); }); // el nativo falla: se pasa a ZXing
    }, 120);
  }
  function decodifica(cv) { // código de barras de un lienzo, o null
    try {
      if (!reader) reader = nuevoReader();
      var r = reader.decodeBitmap(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(new ZXing.HTMLCanvasElementLuminanceSource(cv))));
      return r ? r.getText() : null;
    } catch (e) { return null; }
  }
  // Lectura propia sobre fotogramas (decodeFromStream no leía en iPhone): recorte central a buena resolución y fotograma completo, alternados
  function usaZXing(v, token) {
    return cargaZX().then(function () {
      var cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true }), n = 0;
      function intento(sx, sy, sw, sh, maxAncho) {
        var k = Math.min(1, maxAncho / sw); cv.width = Math.round(sw * k); cv.height = Math.round(sh * k);
        cx.drawImage(v, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
        return decodifica(cv);
      }
      function paso() {
        if (token !== camToken) return;
        var t0 = Date.now(), W = v.videoWidth, H = v.videoHeight;
        if (v.readyState >= 2 && W) {
          var t = n++ % 2 === 0 ? intento(W * 0.06, H * 0.2, W * 0.88, H * 0.6, 1600) : intento(0, 0, W, H, 1280);
          if (t) alDetectar(t);
        }
        if (token === camToken) camTimer = setTimeout(paso, Math.max(60, Date.now() - t0)); // descansa tanto como trabaja: la pantalla no se atasca en móviles lentos
      }
      paso();
    }).catch(function () { if (token === camToken) { detenerCamara(); camMsg('No se pudo cargar el lector de códigos. Escribe el código a mano.'); } });
  }
  function errorCamara(e) {
    detenerCamara();
    var n = e && e.name; reg('camara', n || 'error');
    if (n === 'NotAllowedError' || n === 'SecurityError') camMsg('Permiso de cámara denegado. En iPhone: Ajustes › Safari › Cámara › Permitir (o Ajustes › la app › Cámara).');
    else if (n === 'NotFoundError' || n === 'OverconstrainedError') camMsg('No se encuentra ninguna cámara.');
    else camMsg('No se pudo iniciar la cámara (' + (n || 'error') + '). Escribe el código a mano o usa «Foto del código».');
  }
  function iniciarCamara() {
    detenerCamara();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { camMsg('Este navegador no permite usar la cámara. Escribe el código a mano o usa «Foto del código».'); return; }
    var token = ++camToken; ultimo = { ean: null, t: 0 };
    $('camBox').style.display = 'block'; $('intro').classList.add('oculto'); $('camBox').appendChild($('btnCam')); $('btnCam').textContent = 'Parar cámara'; // encima del vídeo para no empujar el resultado
    camMsg('Iniciando cámara…'); irArriba();
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } }).then(function (stream) {
      if (token !== camToken) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      camStream = stream;
      var v = $('video'); v.muted = true; v.setAttribute('playsinline', '');
      camMsg('Apunta al código de barras…'); programaInactividad();
      v.srcObject = stream; var pr = v.play(); if (pr && pr.catch) pr.catch(function () {});
      try { stream.getVideoTracks()[0].applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(function () {}); } catch (e) {}
      var det = detectorNativo();
      if (det) bucleNativo(det, v, token); else return usaZXing(v, token);
    }).catch(errorCamara);
  }
  $('btnCam').addEventListener('click', function () {
    if ($('camBox').style.display === 'block') { detenerCamara(); camMsg(''); } else iniciarCamara();
  });
  if ($('chkAuto').checked) setTimeout(function () { if ($('v-scan').classList.contains('activa') && !camStream) iniciarCamara(); }, 300);

  // Código de barras desde una foto (por si la cámara en vivo no enfoca)
  function leerCodigoDeFoto(file) {
    if (!file) return;
    camMsg('Leyendo el código de la foto…');
    var det = detectorNativo(), url = URL.createObjectURL(file);
    var nativo = det && window.createImageBitmap ? createImageBitmap(file).then(function (b) { return det.detect(b); }).then(function (r) { return r && r.length ? r[0].rawValue : null; }).catch(function () { return null; }) : Promise.resolve(null);
    nativo.then(function (txt) {
      if (txt) return txt;
      return cargaZX().then(function () {
        return new Promise(function (ok, ko) {
          var im = new Image();
          im.onload = function () {
            try {
              var s = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas');
              cv.width = Math.round(im.naturalWidth * s); cv.height = Math.round(im.naturalHeight * s);
              cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
              ok(decodifica(cv));
            } catch (e) { ko(e); }
          };
          im.onerror = ko; im.src = url;
        });
      });
    }).then(function (txt) {
      var ean = Motor.validaEAN(txt); if (!ean) throw new Error('ean');
      camMsg(''); buscar(ean);
    }).catch(function () {
      reg('foto_codigo', 'no se pudo leer el código');
      camMsg('No se ha podido leer el código de la foto. Acércate, enfoca bien y repite, o escríbelo a mano.');
    }).then(function () { URL.revokeObjectURL(url); });
  }
  $('btnFotoCod').addEventListener('click', function () { detenerCamara(); $('fotoCod').value = ''; $('fotoCod').click(); });
  $('fotoCod').addEventListener('change', function (e) { leerCodigoDeFoto(e.target.files && e.target.files[0]); });

  // ---------- base propia: fichas guardadas en el móvil ----------
  // Se guarda la FICHA (no el veredicto): así las palabras lácteas nuevas se aplican también a lo ya guardado.
  var MAX_BD = 2500;
  function compacta(p) {
    var o = {};
    function lista(k, re) { return (Array.isArray(p[k]) ? p[k] : []).map(String).filter(function (t) { return !re || re.test(t); }); }
    function pon(k, l) { if (l.length) o[k] = l; }
    ['product_name', 'generic_name', 'brands', 'labels', 'allergens', 'traces', 'image_front_small_url', 'image_ingredients_url'].forEach(function (k) { if (p[k]) o[k] = String(p[k]).slice(0, 300); });
    Object.keys(p).forEach(function (k) { if (/^ingredients_text(_[a-z]{2})?$/.test(k) && p[k]) o[k] = String(p[k]).slice(0, 5000); });
    pon('allergens_tags', lista('allergens_tags')); pon('traces_tags', lista('traces_tags'));
    pon('labels_tags', lista('labels_tags', /lactose/)); pon('states_tags', lista('states_tags', /to-be-completed/));
    pon('ingredients_tags', lista('ingredients_tags', /milk|lact|whey|casein|butter|cream|chees|yogh?urt|dairy|ghee|curd/));
    pon('cat', p.cat ? lista('cat') : lista('categories_tags').slice(-4).filter(function (t) { return /^[a-z]{2}:[a-z0-9-]+$/.test(t); }));
    pon('categories_tags', lista('categories_tags').filter(function (t) { return Motor.CATEGORIAS_FICHA.indexOf(t) >= 0; }));
    o.last_modified_t = p.last_modified_t;
    if (p._manual) { o._manual = true; o._ocr = !!p._ocr; o._conf = (p._conf == null ? null : p._conf); }
    return o;
  }
  function guardaCache(ean, p) {
    var c = cacheBD();
    c[ean] = { t: Date.now(), p: compacta(p) };
    var exceso = Object.keys(c).length - MAX_BD;
    if (exceso > 0) prescindibles(c, ean).slice(0, exceso).forEach(function (x) { delete c[x]; });
    guardar(K.cache, c);
  }

  // ---------- Open Food Facts ----------
  // OFF limita las lecturas (15/min por IP) y a veces está saturado: se reintenta con espera creciente y se distingue la causa
  var ESPERAS = window.__lactosaEsperas || [1000, 3000];
  function obtener(ean) {
    function una() {
      var ctl = new AbortController(), to = setTimeout(function () { ctl.abort(); }, 8000);
      return fetch('https://world.openfoodfacts.org/api/v2/product/' + ean + '.json?fields=' + CAMPOS, { signal: ctl.signal })
        .then(function (r) {
          if (r.status === 429 || r.status >= 500) { var e = new Error('http ' + r.status); e.motivo = 'saturado'; throw e; }
          if (r.status === 404) return null; // no existe
          if (!r.ok) { var e2 = new Error('http ' + r.status); e2.motivo = 'otro'; e2.sinReintento = true; throw e2; }
          return r.json();
        })
        .then(function (j) { clearTimeout(to); return { p: (j && j.status === 1 && j.product) ? j.product : null }; }, function (e) { clearTimeout(to); throw e; });
    }
    function intento(n) {
      return una().catch(function (e) {
        var sinRed = navigator.onLine === false;
        if (sinRed || e.sinReintento || n >= ESPERAS.length) return { error: true, motivo: sinRed ? 'sinred' : (e.motivo || 'red') };
        return new Promise(function (ok) { setTimeout(ok, ESPERAS[n]); }).then(function () { return intento(n + 1); });
      });
    }
    return intento(0);
  }

  // Veredicto actual a partir del estado (ficha de la base, ficha online o texto manual)
  function analizarEstado() {
    var marca = estado.ean ? leer(K.marcas, {})[estado.ean] : null, o = { marca: marca };
    if (estado.manual) {
      o.manual = true; o.claimManual = estado.claim;
      if (estado.ocrTxt != null) { o.ocr = true; if (estado.manualTxt === estado.ocrTxt) o.ocrConf = estado.ocrConf; }
      return Motor.analiza({ product_name: estado.nombre, ingredients_text: estado.manualTxt }, o);
    }
    var p = estado.p;
    if (p && p._manual) { o.manual = true; if (p._ocr) { o.ocr = true; if (p._conf != null) o.ocrConf = p._conf; } }
    return Motor.analiza(p, o);
  }

  // ---------- flujo principal ----------
  function nuevoEstado(ean) { return { ean: ean, p: null, res: null, manualTxt: null, manual: false, ocrTxt: null, ocrConf: null }; }
  var FRESCA = window.__lactosaFresca != null ? window.__lactosaFresca : 24 * 3600 * 1000; // una ficha descargada hace menos de un día no se vuelve a pedir (OFF limita las consultas)
  function buscar(ean) {
    var est = estado = nuevoEstado(ean);
    $('manual').classList.add('oculto');
    $('ingManual').value = ''; $('nomManual').value = ''; $('claimManual').checked = false; estadoOCR('');
    var c = cacheBD()[ean], nivel0 = null, fresca = c && !c.p._manual && Date.now() - c.t < FRESCA;
    if (c) { // respuesta inmediata desde la base propia
      estado.p = c.p; estado.res = analizarEstado(); nivel0 = estado.res.nivel;
      estado.res.avisos.unshift(c.p._manual ? 'Producto de vuestra base, añadido a mano el ' + fechaES(c.t) + '.' : 'Respuesta inmediata de la base propia (datos del ' + fechaES(c.t) + ').' + (fresca ? '' : ' Comprobando novedades…'));
      pintaResultado(); apuntaHistorial();
      if (fresca) return;
    } else {
      $('resultado').innerHTML = '<div class="card">Consultando ' + ean + '…</div>';
    }
    obtener(ean).then(function (o) {
      if (estado !== est || estado.manual) return; // mientras tanto se escaneó otro o se analizó a mano
      if (o.error) {
        reg('red_off', (o.motivo || 'red') + ' · ' + (c ? 'usada la base propia' : 'sin datos guardados'), ean);
        if (c) { estado.res = analizarEstado(); estado.res.avisos.unshift((o.motivo === 'saturado' ? 'Open Food Facts está saturado' : 'Sin conexión') + ': datos de la base propia del ' + fechaES(c.t) + '.'); pintaResultado(true); }
        else muestraError(ean, o.motivo);
        return;
      }
      if (c && c.p._manual) { // la versión a mano manda sobre la de Open Food Facts
        estado.res = analizarEstado();
        estado.res.avisos.unshift(o.p ? 'Se usa vuestra versión manual (Open Food Facts también tiene ficha de este producto).' : 'Producto de vuestra base, añadido a mano el ' + fechaES(c.t) + '.');
        pintaResultado(true); return;
      }
      if (o.p) { guardaCache(ean, o.p); estado.p = o.p; } else if (!c) { estado.p = null; reg('sin_ficha', 'no está en Open Food Facts', ean); }
      estado.res = analizarEstado();
      if (c && estado.res.nivel !== nivel0) estado.res.avisos.unshift('Actualizado: antes ' + nivel0.toUpperCase() + ', ahora ' + estado.res.nivel.toUpperCase() + ' (la ficha ha cambiado).');
      pintaResultado(!!c);
      apuntaHistorial();
      if (!estado.p) abreManual();
    });
  }
  function muestraError(ean, motivo) {
    var r = $('resultado'); r.innerHTML = '';
    var b = div('banner amarillo'); var ic = div('ico'); ic.appendChild(icono('amarillo')); b.appendChild(ic); b.appendChild(el('h2', motivo === 'saturado' ? 'Servidor ocupado' : (motivo === 'sinred' ? 'Sin conexión' : 'No se pudo consultar'))); r.appendChild(b);
    var c = div('card');
    c.appendChild(el('p', (motivo === 'saturado' ? 'Open Food Facts está saturado (límite de consultas). Espera un minuto y reintenta.' : (motivo === 'sinred' ? 'El móvil no tiene conexión.' : 'Open Food Facts no responde.')) + ' No hay datos guardados de este producto. Mientras tanto, lee el envase.'));
    var bt = el('button', 'Reintentar'); bt.className = 'btn'; bt.onclick = function () { buscar(ean); };
    c.appendChild(bt);
    var bm = el('button', 'Analizar ingredientes a mano'); bm.className = 'btn sec'; bm.style.marginTop = '8px'; bm.onclick = abreManual;
    c.appendChild(bm); r.appendChild(c);
  }

  // ---------- pintado ----------
  var ICONOS = {
    verde: 'M5 13l4 4L19 7', rojo: 'M6 6l12 12M18 6L6 18', amarillo: 'M12 4L2.8 20h18.4L12 4zM12 10v4.5M12 17.5h.01',
    bandera: 'M5 21V4M5 5h12l-2 4 2 4H5', ok: 'M5 13l4 4L19 7'
  };
  function icono(n) {
    var NS = 'http://www.w3.org/2000/svg', sv = document.createElementNS(NS, 'svg'), pa = document.createElementNS(NS, 'path');
    sv.setAttribute('viewBox', '0 0 24 24'); sv.setAttribute('class', 'i'); sv.setAttribute('aria-hidden', 'true'); sv.setAttribute('focusable', 'false');
    pa.setAttribute('d', ICONOS[n]); sv.appendChild(pa); return sv;
  }
  function el(tag, txt) { var e = document.createElement(tag); if (txt != null) e.textContent = txt; return e; }
  function div(cls, txt) { var e = el('div', txt); e.className = cls || ''; return e; }
  var TXT = { verde: 'APTO', amarillo: 'DUDOSO', rojo: 'NO APTO' };

  function pintaResultado(sinScroll) {
    var res = estado.res, p = estado.p, box = $('resultado');
    var abierto = sinScroll && !!box.querySelector('details.mas[open]'); box.innerHTML = ''; // un repintado no cierra «Más opciones»
    var b = div('banner ' + res.nivel);
    var ic = div('ico'); ic.appendChild(icono(res.nivel)); b.appendChild(ic);
    b.appendChild(el('h2', TXT[res.nivel] + ' · ' + res.titulo));
    box.appendChild(b);

    var c = div('card');
    var nombre = (p && (p.product_name || p.generic_name)) || (estado.manual && estado.nombre) || 'Producto sin nombre';
    var prod = div('prod');
    if (p && /^https:\/\//.test(p.image_front_small_url || '')) { var im = el('img'); im.src = p.image_front_small_url; im.alt = ''; im.onerror = function () { im.remove(); }; prod.appendChild(im); }
    var tx = div(''); var nb = el('b', nombre); tx.appendChild(nb);
    tx.appendChild(el('small', ((p && p.brands) ? p.brands + ' · ' : '') + (estado.ean || 'sin código')));
    prod.appendChild(tx); c.appendChild(prod);

    var ul = el('ul'); ul.className = 'mot';
    res.motivos.forEach(function (m) { ul.appendChild(el('li', m)); });
    c.appendChild(ul);
    res.avisos.forEach(function (a) { var pp = el('p', a); pp.className = 'aviso'; c.appendChild(pp); });
    if (!p && !estado.manual && estado.ean) {
      var ad = el('a', 'Completar o añadir en Open Food Facts'); ad.className = 'btn sec enlace';
      ad.href = 'https://world.openfoodfacts.org/product/' + estado.ean; ad.target = '_blank'; ad.rel = 'noopener noreferrer';
      c.appendChild(ad);
    }

    var mas = el('details'); mas.className = 'mas'; mas.open = abierto; mas.appendChild(el('summary', 'Más opciones'));
    if (p && /^https:\/\//.test(p.image_ingredients_url || '')) {
      var bf = el('button', 'Ver foto de los ingredientes'); bf.className = 'btn sec'; bf.style.marginTop = '8px';
      bf.onclick = function () {
        var ex = c.querySelector('.fotoIng'); if (ex) { ex.remove(); bf.textContent = 'Ver foto de los ingredientes'; return; }
        var f = el('img'); f.className = 'fotoIng'; f.src = p.image_ingredients_url; f.alt = 'Ingredientes del envase'; mas.appendChild(f); bf.textContent = 'Ocultar foto';
      };
      mas.appendChild(bf);
    }
    if (p && p._manual && estado.ean) {
      var bo = el('button', 'Olvidar la versión manual'); bo.className = 'btn sec'; bo.style.marginTop = '8px';
      bo.onclick = function () { var cc = cacheBD(); delete cc[estado.ean]; guardar(K.cache, cc); buscar(estado.ean); };
      mas.appendChild(bo);
    }
    if (p) {
      var bt = el('button', 'Corregir / pegar ingredientes a mano'); bt.className = 'btn sec'; bt.style.marginTop = '8px'; bt.onclick = abreManual; mas.appendChild(bt);
    }
    var cats = catsDe(p);
    if (res.nivel !== 'verde' && cats.length && navigator.onLine !== false) {
      var ba = el('button', 'Buscar alternativas sin lactosa'); ba.className = 'btn'; ba.style.marginTop = '8px';
      var zona = (altEan === estado.ean && altZona) ? altZona : div('alts'); altZona = zona; altEan = estado.ean; // sobrevive a los repintados
      ba.disabled = altBusy === estado.ean;
      ba.onclick = function () { var e = estado.ean; altBusy = e; ba.disabled = true; buscaAlternativas(p, e, zona).then(function () { if (altBusy !== e) return; altBusy = null; if (estado.ean === e) pintaResultado(true); }); };
      c.appendChild(ba); c.appendChild(zona);
    }
    var inf = div('fila'); inf.style.marginTop = '8px';
    [['falso_verde', 'Debería ser más estricto'], ['falso_rojo', 'Es demasiado estricto']].forEach(function (x) {
      var bi = el('button', x[1]); bi.className = 'btn sec peq'; bi.insertBefore(icono('bandera'), bi.firstChild); bi.setAttribute('aria-label', 'Informar de fallo: ' + x[1]);
      bi.onclick = function () {
        var txt = (p && (p.ingredients_text_es || p.ingredients_text)) || estado.manualTxt || '';
        reg(x[0], 'marcado a mano', estado.ean, { nombre: nombre, nivel: res.nivel + ' · ' + res.titulo, ing: txt });
        bi.textContent = 'Anotado en el registro'; bi.insertBefore(icono('ok'), bi.firstChild); bi.disabled = true;
        var o = c.querySelector('.fila.inf'); if (o) o.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
      };
      inf.appendChild(bi);
    });
    inf.classList.add('inf'); mas.appendChild(inf); c.appendChild(mas);
    box.appendChild(c);

    if (estado.ean) {
      var marca = leer(K.marcas, {})[estado.ean];
      var a = div('card');
      a.appendChild(el('b', 'Vuestra lista' + (marca ? ': ' + (marca.estado === 'vetado' ? 'vetado' : 'verificado') + ' (' + fechaES(marca.t) + ')' : '')));
      var fila = div('fila');
      var bv = el('button', 'Verificado'); bv.className = 'btn sec'; bv.onclick = function () { marcar('verificado'); };
      var bx = el('button', 'Vetar'); bx.className = 'btn sec'; bx.onclick = function () { marcar('vetado'); };
      fila.appendChild(bv); fila.appendChild(bx); a.appendChild(fila);
      if (marca) { var bq = el('button', 'Quitar de la lista'); bq.className = 'btn sec'; bq.onclick = function () { quitar(estado.ean); }; a.appendChild(bq); }
      box.appendChild(a);
    }
    if (!sinScroll) irArriba(); // el botón de escanear y el resultado quedan arriba
  }

  function marcar(est) {
    if (!estado.ean) return;
    var m = leer(K.marcas, {});
    var nombre = (estado.p && (estado.p.product_name || estado.p.generic_name)) || estado.nombre || '';
    m[estado.ean] = { estado: est, nombre: String(nombre).slice(0, 120), t: Date.now(), ingHash: estado.res.hash || '', manual: !estado.p || estado.manual || !!estado.p._manual };
    guardar(K.marcas, m);
    reanaliza();
  }
  function quitar(ean) { var m = leer(K.marcas, {}); delete m[ean]; guardar(K.marcas, m); if (estado.ean === ean) reanaliza(); else pintaListas(); }
  function reanaliza() { estado.res = analizarEstado(); pintaResultado(true); }

  // ---------- análisis manual ----------
  function abreManual() {
    if (!$('nomManual').value && estado.p) $('nomManual').value = estado.p.product_name || estado.p.generic_name || '';
    $('manual').classList.remove('oculto'); if (!camStream) $('manual').scrollIntoView({ behavior: 'smooth' });
  }
  $('btnManual').addEventListener('click', function () {
    var txt = $('ingManual').value.trim();
    estado.manual = true; estado.manualTxt = txt; estado.nombre = $('nomManual').value.trim(); estado.claim = $('claimManual').checked;
    estado.res = analizarEstado();
    pintaResultado();
    if (estado.ean && txt) { // el producto nuevo se incorpora a la base propia
      var igual = estado.ocrTxt != null && txt === estado.ocrTxt;
      guardaCache(estado.ean, { product_name: estado.nombre, ingredients_text: txt, labels_tags: estado.claim ? ['en:no-lactose'] : [], last_modified_t: Math.floor(Date.now() / 1000), _manual: true, _ocr: estado.ocrTxt != null, _conf: igual ? estado.ocrConf : null });
      apuntaHistorial();
    }
  });

  // Producto básico marcado a mano (aceite, vino, vinagre, zumo…): se guarda como ficha propia y sale verde la próxima vez
  $('btnBasico').addEventListener('click', function () {
    var sel = $('tipoBasico'), tag = sel.value, nombre = $('nomManual').value.trim() || sel.options[sel.selectedIndex].text;
    var ficha = { product_name: nombre, ingredients_text: '', categories_tags: [tag], last_modified_t: Math.floor(Date.now() / 1000), _manual: true };
    estado.p = ficha; estado.manual = false; estado.nombre = nombre;
    if (estado.ean) guardaCache(estado.ean, ficha);
    estado.res = analizarEstado();
    $('manual').classList.add('oculto');
    pintaResultado(); apuntaHistorial();
  });

  // ---------- entrada manual del código ----------
  $('formEan').addEventListener('submit', function (e) {
    e.preventDefault();
    var ean = Motor.validaEAN($('ean').value);
    if (!ean) { camMsg('Código no válido: revisa los dígitos (13 u 8, con dígito de control correcto).'); return; }
    camMsg(''); $('ean').blur(); detenerCamara(); buscar(ean);
  });

  // ---------- historial y listas ----------
  function apuntaHistorial() {
    if (!estado.ean) return;
    var h = leer(K.hist, []).filter(function (x) { return x.ean !== estado.ean; });
    var nombre = (estado.p && (estado.p.product_name || estado.p.generic_name)) || estado.nombre || '';
    h.unshift({ ean: estado.ean, nombre: String(nombre).slice(0, 120), nivel: estado.res.nivel, t: Date.now() });
    guardar(K.hist, h.slice(0, 30));
  }
  function pulsable(e, fn) { // tocable y también accesible con teclado o lector de pantalla
    e.classList.add('puls'); e.setAttribute('role', 'button'); e.tabIndex = 0; e.onclick = fn;
    e.onkeydown = function (k) { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); fn(); } };
  }
  function filas(cont, items, conQuitar, vacio) {
    cont.innerHTML = '';
    if (!items.length) { var v = el('p', vacio); v.className = 'aviso'; cont.appendChild(v); return; }
    items.forEach(function (it) {
      var f = div('item'); f.appendChild(div('dot ' + (it.nivel || 'nada')));
      var t = div('t'); t.appendChild(el('b', it.nombre || 'Producto sin nombre')); t.appendChild(el('small', it.ean + ' · ' + fechaES(it.t)));
      pulsable(t, function () { document.querySelector('nav button[data-v="v-scan"]').click(); buscar(it.ean); });
      f.appendChild(t);
      if (conQuitar) { var q = el('button', 'Quitar'); q.className = 'btn sec mini'; q.onclick = function () { quitar(it.ean); pintaListas(); }; f.appendChild(q); }
      cont.appendChild(f);
    });
  }
  function pintaListas() {
    var m = leer(K.marcas, {});
    var arr = Object.keys(m).map(function (e) { return { ean: e, nombre: m[e].nombre, t: m[e].t, estado: m[e].estado, nivel: m[e].estado === 'vetado' ? 'rojo' : 'verde' }; })
      .sort(function (a, b) { return b.t - a.t; });
    filas($('l-vetados'), arr.filter(function (x) { return x.estado === 'vetado'; }), true, 'Aún no hay productos vetados. Se vetan desde el resultado de un producto.');
    filas($('l-verificados'), arr.filter(function (x) { return x.estado === 'verificado'; }), true, 'Aún no hay productos verificados. Se marcan desde el resultado de un producto.');
    filas($('l-hist'), leer(K.hist, []), false, 'Aún no habéis escaneado ningún producto.');
    pintaExtras();
  }

  // ---------- palabras propias y base propia ----------
  function pintaExtras() {
    var ex = leer(K.extras, []), c = $('l-extras'); c.innerHTML = '';
    ex.forEach(function (x) {
      var f = div('item'), t = div('t'); t.appendChild(el('b', x)); f.appendChild(t);
      var q = el('button', 'Quitar'); q.className = 'btn sec mini';
      q.onclick = function () { var l = leer(K.extras, []).filter(function (y) { return y !== x; }); guardar(K.extras, l); Motor.setExtras(l); pintaExtras(); };
      f.appendChild(q); c.appendChild(f);
    });
    var bd = cacheBD(), k = Object.keys(bd), man = k.filter(function (x) { return bd[x].p._manual; }).length;
    var m = leer(K.marcas, {}), mk = Object.keys(m);
    $('bdInfo').textContent = k.length + ' productos guardados (' + man + ' añadidos a mano) · ' +
      mk.filter(function (x) { return m[x].estado === 'vetado'; }).length + ' vetados · ' +
      mk.filter(function (x) { return m[x].estado === 'verificado'; }).length + ' verificados · ' + ex.length + ' palabras propias. Los productos guardados responden al instante y sin conexión.';
  }
  $('formExtra').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = $('extraTxt').value.trim().toLowerCase().slice(0, 40);
    if (v.length < 3) return;
    var l = leer(K.extras, []); if (l.indexOf(v) < 0) l.push(v);
    guardar(K.extras, l); Motor.setExtras(l); $('extraTxt').value = ''; pintaExtras();
  });

  // ---------- lectura de ingredientes por foto (OCR en el propio móvil) ----------
  var ocrW = null, ocrIdle = null, LADO_FOTO = 1800;
  function soportaSimd() { try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch (e) { return false; } }
  function cargaScript(src) { return new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { ko(new Error('script')); }; document.head.appendChild(s); }); }
  function estadoOCR(t) { $('ocrEstado').textContent = t || ''; }
  function motorOCR() { // se precalienta al pulsar el botón, mientras haces la foto
    if (window.__ocrMock) return Promise.resolve(window.__ocrMock);
    if (ocrW) return ocrW;
    ocrW = (typeof Tesseract !== 'undefined' ? Promise.resolve() : cargaScript('tesseract.min.js')).then(function () {
      var base = new URL('./', location.href).href;
      return Tesseract.createWorker('spa', 1, {
        workerPath: base + 'worker.min.js',
        corePath: base + (soportaSimd() ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js'),
        langPath: base.slice(0, -1), gzip: true,
        logger: function (m) { if (m.status === 'recognizing text') estadoOCR('Leyendo… ' + Math.round(m.progress * 100) + ' %'); }
      });
    }).then(function (w) {
      return w.setParameters({ tessedit_pageseg_mode: '6', user_defined_dpi: '300' }).then(function () { return w; });
    });
    ocrW.catch(function () { ocrW = null; });
    return ocrW;
  }
  function libera() { // libera la memoria del lector tras un rato sin usarlo
    if (!ocrW || window.__ocrMock) return;
    var p = ocrW; ocrW = null; p.then(function (w) { w.terminate(); }).catch(function () {});
  }
  function programaLibera(ms) { clearTimeout(ocrIdle); ocrIdle = setTimeout(libera, ms); }
  function prepararFoto(file) { // reduce el tamaño y mejora el contraste: lo que más acelera la lectura
    return new Promise(function (ok, ko) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        try {
          var w = im.naturalWidth, h = im.naturalHeight, s = Math.min(1, LADO_FOTO / Math.max(w, h));
          var cv = document.createElement('canvas'); cv.width = Math.round(w * s); cv.height = Math.round(h * s);
          var cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0, cv.width, cv.height);
          var id = cx.getImageData(0, 0, cv.width, cv.height); Motor.aGrisContraste(id.data); cx.putImageData(id, 0, 0);
          URL.revokeObjectURL(url);
          cv.toBlob(function (b) { b ? ok(b) : ko(new Error('blob')); }, 'image/jpeg', 0.92);
        } catch (e) { ko(e); }
      };
      im.onerror = function () { URL.revokeObjectURL(url); ko(new Error('imagen')); };
      im.src = url;
    });
  }
  function limpiaOCR(t) { return String(t || '').replace(/-\s*\n\s*/g, '').replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim(); }
  function leerFoto(file) {
    if (!file) return;
    var t0 = Date.now(), est = estado;
    estadoOCR('Preparando foto…'); $('manual').classList.remove('oculto');
    Promise.all([window.__ocrMock ? Promise.resolve(file) : prepararFoto(file), motorOCR()]).then(function (r) {
      estadoOCR('Leyendo…');
      return r[1].recognize(r[0]);
    }).then(function (res) {
      programaLibera(90000);
      if (estado !== est) return; // mientras se leía se buscó otro producto: estos ingredientes no son suyos
      var txt = limpiaOCR(res.data.text), conf = res.data.confidence;
      $('ingManual').value = txt; estado.ocrTxt = txt; estado.ocrConf = conf;
      if (!txt) reg('ocr_vacio', 'confianza ' + Math.round(conf || 0) + ' %', estado.ean); else if (conf < 80) reg('ocr_baja', 'confianza ' + Math.round(conf) + ' %', estado.ean);
      estadoOCR(txt ? 'Leído en ' + ((Date.now() - t0) / 1000).toFixed(1).replace('.', ',') + ' s · confianza ' + Math.round(conf) + ' %. Si hay errores, corrige el texto y pulsa Analizar.' : 'No se ha leído texto. Acércate más a la lista de ingredientes y repite la foto.');
      if (txt) $('btnManual').click(); // analiza ya; el texto sigue editable
    }).catch(function (e) {
      reg('ocr_fallo', e && e.message || 'error', est.ean);
      if (estado !== est) return;
      estadoOCR('No se pudo leer la foto. La primera vez necesita conexión para descargar el lector. Alternativa: copia el texto de la foto con Texto en vivo y pégalo aquí.');
    });
  }
  function pideFoto(id) {
    detenerCamara(); // si no, se reanudaría al volver de la foto y podría cambiar de producto
    motorOCR().catch(function () {}); programaLibera(180000);
    $(id).value = ''; $(id).click();
  }
  $('btnFoto').addEventListener('click', function () { // foto sin código de barras: se empieza de cero
    estado = nuevoEstado(null); $('resultado').innerHTML = '';
    $('ingManual').value = ''; $('nomManual').value = ''; $('claimManual').checked = false; estadoOCR('');
    $('manual').classList.remove('oculto'); pideFoto('fotoCam');
  });
  $('btnFotoManual').addEventListener('click', function () { pideFoto('fotoCam'); });
  $('btnFotoGal').addEventListener('click', function () { pideFoto('fotoGal'); });
  ['fotoCam', 'fotoGal'].forEach(function (id) { $(id).addEventListener('change', function (e) { leerFoto(e.target.files && e.target.files[0]); }); });

  // ---------- copia de seguridad ----------
  function jsonCopia() {
    var c = cacheBD(), man = {};
    Object.keys(c).forEach(function (e) { if (c[e].p._manual) man[e] = c[e]; });
    return JSON.stringify({ app: 'lactosa', v: 2, marcas: leer(K.marcas, {}), extras: leer(K.extras, []), manuales: man });
  }
  function msgCopia(t) { $('copiaMsg').textContent = t; }
  $('btnCopiar').addEventListener('click', function () {
    var j = jsonCopia();
    var ok = function () { msgCopia('Copiado. Pégalo en una nota o mensaje para guardarlo.'); };
    var plan = function () { $('detImportar').open = true; $('txtCopia').value = j; $('txtCopia').select(); msgCopia('Selecciona y copia el texto de arriba.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(j).then(ok, plan); else plan();
  });
  $('btnCompartir').addEventListener('click', function () {
    var j = jsonCopia(), nombre = 'lactosa-copia-' + new Date().toISOString().slice(0, 10) + '.json';
    try {
      var f = new File([j], nombre, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f], title: 'Copia Lactosa' }).catch(function () {}); return; }
    } catch (e) {}
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([j], { type: 'application/json' })); a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
    msgCopia('Si no se descarga, usa «Copiar copia».');
  });
  $('btnImportar').addEventListener('click', function () {
    var d;
    try { d = JSON.parse($('txtCopia').value); } catch (e) { msgCopia('El texto no es una copia válida.'); return; }
    if (!d || d.app !== 'lactosa' || !d.marcas || typeof d.marcas !== 'object') { msgCopia('El texto no es una copia de esta app.'); return; }
    var m = leer(K.marcas, {}), nuevos = 0, act = 0;
    Object.keys(d.marcas).forEach(function (e) {
      var x = d.marcas[e];
      if (!/^\d{8,13}$/.test(e) || !x || (x.estado !== 'vetado' && x.estado !== 'verificado')) return;
      var limpio = { estado: x.estado, nombre: String(x.nombre || '').slice(0, 120), t: Number(x.t) || Date.now(), ingHash: String(x.ingHash || '').slice(0, 20), manual: !!x.manual };
      if (!m[e]) { m[e] = limpio; nuevos++; } else if (limpio.t > m[e].t) { m[e] = limpio; act++; }
    });
    guardar(K.marcas, m);
    var ex = leer(K.extras, []);
    (Array.isArray(d.extras) ? d.extras : []).forEach(function (x) { x = String(x).trim().toLowerCase().slice(0, 40); if (x.length >= 3 && ex.indexOf(x) < 0) ex.push(x); });
    guardar(K.extras, ex); Motor.setExtras(ex);
    var nm = 0, man = d.manuales && typeof d.manuales === 'object' ? d.manuales : {};
    Object.keys(man).forEach(function (e) {
      var x = man[e], cc = cacheBD();
      if (!/^\d{8,13}$/.test(e) || !x || !x.p || x.p._manual !== true || (x.p.ingredients_text != null && typeof x.p.ingredients_text !== 'string')) return; // los productos básicos no llevan texto
      if (!cc[e] || !cc[e].p._manual) { guardaCache(e, x.p); nm++; }
    });
    msgCopia('Importado: ' + nuevos + ' nuevos, ' + act + ' actualizados, ' + nm + ' productos manuales.');
  });

  // ---------- alternativas sin lactosa (misma categoría, declaradas «sin lactosa») ----------
  // Cada candidato pasa por el MISMO análisis estricto: la etiqueta «sin lactosa» no basta para salir en verde.
  var altZona = null, altEan = null, altBusy = null;
  var TIENDA = 'mercadona'; // etiqueta de tienda en Open Food Facts
  function catsDe(p) { return p ? (p.cat || (p.categories_tags || []).slice(-4)) : []; }
  function pedirJSON(url) {
    var ctl = new AbortController(), to = setTimeout(function () { ctl.abort(); }, 12000);
    return fetch(url, { signal: ctl.signal }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (j) { clearTimeout(to); return j; }, function (e) { clearTimeout(to); throw e; });
  }
  function buscaAlternativas(p, ean, destino) {
    var cats = catsDe(p).slice(-3).reverse(), // las 3 más concretas: OFF admite 10 búsquedas por minuto
      marcas = leer(K.marcas, {}), vistos = {}, salida = [];
    destino.innerHTML = ''; destino.appendChild(el('p', 'Buscando alternativas sin lactosa…')).className = 'aviso';
    function verdes() { return salida.filter(function (x) { return x.r.nivel === 'verde'; }).length; }
    // Primero lo que se vende en vuestra tienda habitual (Mercadona), después el resto de España
    var consultas = cats.map(function (c) { return { cat: c, tienda: true }; }).concat(cats.map(function (c) { return { cat: c, tienda: false }; }));
    var fallos = 0;
    function intento(i) {
      if (i >= consultas.length || verdes() >= 5) return Promise.resolve();
      var q = consultas[i];
      var url = 'https://world.openfoodfacts.org/api/v2/search?categories_tags=' + encodeURIComponent(q.cat) + '&labels_tags=en:no-lactose&countries_tags=en:spain' + (q.tienda ? '&stores_tags=' + TIENDA : '') + '&page_size=30&fields=' + CAMPOS;
      return pedirJSON(url).then(function (j) {
        (j.products || []).forEach(function (x) {
          var c = Motor.validaEAN(x.code); if (!c || c === ean || vistos[c]) return; vistos[c] = 1;
          var r = Motor.analiza(x, { marca: marcas[c] });
          if (r.nivel !== 'rojo') salida.push({ ean: c, p: x, r: r, tienda: q.tienda });
        });
      }).then(function () { return intento(i + 1); }, function (e) { fallos++; if (fallos >= consultas.length) throw e; return intento(i + 1); });
    }
    return intento(0).then(function () {
      destino.innerHTML = '';
      salida.sort(function (a, b) { return ((a.r.nivel === 'verde' ? 0 : 2) + (a.tienda ? 0 : 1)) - ((b.r.nivel === 'verde' ? 0 : 2) + (b.tienda ? 0 : 1)); });
      if (!salida.length) { reg('alt_vacio', (cats[cats.length - 1] || ''), ean); destino.appendChild(el('p', 'No hay alternativas declaradas sin lactosa en esta categoría en Open Food Facts.')).className = 'aviso'; return; }
      destino.appendChild(el('p', 'Alternativas (toca una para verla completa). Mercadona no publica listas de alérgenos: confirma siempre en la etiqueta del envase.')).className = 'aviso';
      salida.slice(0, 8).forEach(function (x) {
        var f = div('item'); f.appendChild(div('dot ' + x.r.nivel));
        var t = div('t'); t.appendChild(el('b', x.p.product_name || x.p.generic_name || 'Producto sin nombre'));
        t.appendChild(el('small', (x.p.brands ? x.p.brands + ' · ' : '') + (x.tienda ? 'Mercadona · ' : '') + (x.r.nivel === 'verde' ? 'apto según la ficha' : 'dudoso: ' + (x.r.motivos[0] || 'revisa el envase'))));
        f.appendChild(t); pulsable(f, function () { buscar(x.ean); });
        destino.appendChild(f);
      });
    }).catch(function () {
      reg('alt_fallo', 'sin respuesta', ean);
      destino.innerHTML = ''; destino.appendChild(el('p', 'No se pudo consultar Open Food Facts (¿sin conexión?). Prueba más tarde.')).className = 'aviso';
    });
  }

  // ---------- registro de fallos: vista ----------
  function pintaFallos() {
    var l = leer(K.fallos, []), z = $('fallosLista'); z.innerHTML = '';
    $('fallosN').textContent = l.length ? l.length + ' anotados' : 'Sin fallos anotados';
    l.slice(-8).reverse().forEach(function (f) {
      var d = div('item'); var t = div('t');
      t.appendChild(el('b', (TIPOS[f.tipo] || f.tipo) + (f.n > 1 ? ' ×' + f.n : '')));
      t.appendChild(el('small', horaES(f.t) + (f.ean ? ' · ' + f.ean : '') + (f.det ? ' · ' + f.det : '')));
      d.appendChild(t); z.appendChild(d);
    });
    if (l.length > 8) z.appendChild(el('p', '… y ' + (l.length - 8) + ' más (se ven al copiar el registro).')).className = 'aviso';
  }
  function msgFallos(t) { $('fallosMsg').textContent = t; }
  $('btnFallosCopiar').addEventListener('click', function () {
    var j = textoFallos();
    var plan = function () { $('txtFallos').value = j; $('txtFallos').classList.remove('oculto'); $('txtFallos').select(); msgFallos('Selecciona y copia el texto de arriba.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(j).then(function () { msgFallos('Copiado. Pégalo en un mensaje para enviarlo a quien mantiene la app.'); }, plan); else plan();
  });
  $('btnFallosVaciar').addEventListener('click', function () {
    if (!leer(K.fallos, []).length) return;
    if ($('btnFallosVaciar').dataset.sure !== '1') { $('btnFallosVaciar').dataset.sure = '1'; $('btnFallosVaciar').textContent = 'Pulsa otra vez para vaciar'; setTimeout(function () { $('btnFallosVaciar').dataset.sure = ''; $('btnFallosVaciar').textContent = 'Vaciar registro'; }, 4000); return; }
    $('btnFallosVaciar').dataset.sure = ''; $('btnFallosVaciar').textContent = 'Vaciar registro';
    guardar(K.fallos, []); pintaFallos(); msgFallos('Registro vaciado.');
  });

  // ---------- arranque ----------
  Motor.setExtras(leer(K.extras, []));
  if (navigator.storage && navigator.storage.persist) { try { navigator.storage.persist(); } catch (e) {} }
  $('ver').textContent = 'v' + VERSION_APP + ' · ' + FECHA_APP;
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    var habiaSW = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (habiaSW) $('avisoV').classList.remove('oculto'); habiaSW = true; });
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      reg.update().catch(function () {});
      document.addEventListener('visibilitychange', function () { if (!document.hidden) reg.update().catch(function () {}); });
    }).catch(function () {});
  }
  $('btnRecargar').addEventListener('click', function () { location.reload(); });
  window.__lactosa = { buscar: buscar, estado: function () { return estado; }, reg: reg, textoFallos: textoFallos }; // para pruebas
})();
