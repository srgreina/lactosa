/* Motor de análisis de lactosa — criterio estricto (intolerancia a la lactosa).
 * Funciona en navegador (global Motor) y en Node (module.exports).
 * Principio: ROJO si hay lácteo sin declaración "sin lactosa"; VERDE solo con datos completos
 * y sin ninguna señal de duda; todo lo demás AMARILLO.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Motor = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---- Parámetros ajustables ----
  var DIAS_FICHA_ANTIGUA = 730; // ficha sin tocar en más de 2 años → amarillo

  // ---- Utilidades ----
  function norm(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/ß/g, 'ss')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  function limpia(s) { // quita puntuación, deja palabras separadas por un espacio
    return ' ' + norm(s).replace(/[^a-z0-9%<>]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  }
  function limpiaIng(s) { // como limpia(), pero marca con «|» la separación entre ingredientes: «leche, cacao» no es «leche de cacao»
    return ' ' + norm(s).replace(/[,;:.()\[\]{}\/|•·*+\n]+/g, ' | ').replace(/[^a-z0-9%<>|]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  }
  function unico(arr) { return arr.filter(function (x, i) { return arr.indexOf(x) === i; }); }

  // ---- Declaración "sin lactosa" ----
  var RE_CLAIM = /\b(sin|libre de|exento de|cero|free of|free from|sans|ohne|senza|sem)\s+(de\s+)?(lactosa|lactose|laktose|lattosio)\b|\b0%?\s+(de\s+)?(lactosa|lactose|laktose|lattosio)\b|\b(lactosa|lactose|laktose|lattosio)\s+(free|libre|frei|gratis)\b|\blaktosefrei\b|\bsenza lattosio\b|\bsans lactose\b|\bsin lactosa\b|\blactose[- ]?free\b/;
  var RE_CLAIM_G = new RegExp(RE_CLAIM.source, 'g');
  var RE_BAJO = /\b(bajo|baja|reducido|reducida|low|reduced|faible|pauvre)\s+(en|in|en)?\s*(lactosa|lactose|laktose)\b/;

  // ---- Frases vegetales que NO son lácteo (se eliminan antes de buscar) ----
  var VEG = '(coco|cocos|coconut|noix de coco|almendra\\w*|amande\\w*|almond\\w*|avena|avoine|oat\\w*|soja|soya|soy|arroz|riz|rice|anacardo\\w*|cashew\\w*|avellana\\w*|hazelnut\\w*|noisette\\w*|cacahuete\\w*|mani|peanut\\w*|cardo\\w*|thistle|chardon|nuez|nueces|nuts?|frutos secos|castana\\w*|macadamia|pistacho\\w*|pistachio\\w*|quinoa|canamo|hemp|guisante\\w*|pea|lupin\\w*|espelta|spelt|sesamo|girasol|sunflower|cacao|cocoa|karite|shea|tartaro|tartar|tartre|vegetal\\w*|vegetable|plant|vegano|vegan|vegana)';
  // En español, francés, italiano y portugués se exige el nexo («leche DE avena») o un adjetivo («queso vegano»): sin él son dos ingredientes
  var VEG_ADJ = '(vegetal\\w*|vegan\\w*|vegetable|plant)';
  var LAC_VEG = '(leche|lait|milk|latte|leite|mantequilla|manteca|butter|beurre|burro|manteiga|queso|cheese|fromage|formaggio|queijo|nata|cream|creme|crema|yogur|yogurt|yoghurt|yaourt|iogurte)';
  var RES_VEG = [
    new RegExp('\\b' + LAC_VEG + '\\s+(de |d |of |di |du )' + VEG + '\\b', 'g'),
    new RegExp('\\b' + LAC_VEG + '\\s+' + VEG_ADJ + '\\b', 'g'),
    new RegExp('\\b' + VEG + '\\s+(butter|milk|cream)\\b', 'g'),
    /\bcream of (tartar|coconut)\b/g,
    /\b\w*(kokos|mandel|hafer|soja|reis|nuss|cashew|dinkel)milch\w*/g,
    /\bmilchdistel\w*|\bmilchsaure\w*/g
  ];

  // ---- Léxico lácteo (texto ya normalizado) ----
  var LACTEOS = [
    // es / pt
    'leche', 'leches', 'lactosa', 'lacteo', 'lacteos', 'lactea', 'lacteas', 'suero', 'lactosuero',
    'caseina', 'caseinato', 'caseinatos', 'nata', 'natas', 'mantequilla', 'queso', 'quesos', 'yogur', 'yogures',
    'kefir', 'cuajada', 'requeson', 'ghee', 'mascarpone', 'ricotta', 'lactoalbumina', 'lactoglobulina',
    'lactoferrina', 'leite', 'manteiga', 'queijo', 'iogurte', 'soro de leite',
    // en
    'milk', 'lactose', 'whey', 'casein', 'caseinate', 'butter', 'cream', 'cheese', 'yogurt', 'yoghurt',
    'curd', 'curds', 'buttermilk', 'lactalbumin', 'lactoglobulin', 'dairy', 'lactoferrin',
    // fr
    'lait', 'lactoserum', 'caseine', 'beurre', 'creme', 'fromage', 'yaourt', 'babeurre', 'petit lait',
    // de
    'laktose', 'molke', 'molkenpulver', 'molkeneiweiss', 'kasein', 'sahne', 'rahm', 'kase', 'kaese',
    'joghurt', 'quark', 'milcheiweiss', 'milchzucker',
    // it
    'latte', 'lattosio', 'siero di latte', 'siero', 'burro', 'panna', 'formaggio', 'latticello',
    // ca, nl, pl, cs/sk, escandinavo, fi, ro, hu
    'llet', 'formatge', 'mantega', 'iogurt', 'xerigot', 'melk', 'melkpoeder', 'boter', 'kaas', 'karnemelk', 'mleko', 'mleka', 'mleczna', 'mleczny', 'serwatka',
    'mleko', 'mlieko', 'syrovatka', 'mjolk', 'mjolkpulver', 'maelk', 'maito', 'maitojauhe', 'lapte', 'tej', 'tejpor',
    // quesos y derivados que aparecen con su nombre propio
    'mozzarella', 'parmesano', 'parmesan', 'parmigiano', 'grana padano', 'pecorino', 'cheddar', 'emmental', 'emmentaler', 'gouda', 'edam', 'feta', 'brie',
    'camembert', 'roquefort', 'gorgonzola', 'manchego', 'provolone', 'burrata', 'gruyere', 'halloumi', 'skyr', 'bechamel', 'natillas', 'requesones', 'mantequillas',
    'caseinas', 'caseinates', 'lactoproteina', 'lactoproteinas', 'butterfett', 'butterreinfett', 'leitelho', 'yogurts', 'cheeses'
  ];
  var RE_LACTEOS = new RegExp('(?:^|\\s)(' + unico(LACTEOS).sort(function (a, b) { return b.length - a.length; }).join('|') + ')(?=\\s|$)', 'g');
  var RE_MILCH = /(?:^|\s)(\w*milch\w*)(?=\s|$)/g; // compuestos alemanes (vollmilch, milchpulver…)
  var TERM_LACTOSA = /^(lactosa|lactose|laktose|lattosio)$/;

  // Dudosos que ponen AMARILLO (no rojo)
  var RE_E966 = /\be ?966\b|\blactitol\b/;
  var RE_CREMA_AMBIGUA = /(?:^|\s)crema(?=\s|$)/;

  // Productos básicos de un solo ingrediente: no llevan lácteos aunque la ficha esté vacía o sea antigua.
  var PALABRAS_SIMPLES = {};
  ('aceite aceites oliva virgen extra girasol maiz soja colza coco sesamo pepita uva suave intenso arbequina picual hojiblanca cornicabra ' +
   'sal marina yodada fina gruesa escamas rosa himalaya ' +
   'agua mineral natural manantial ' +
   'azucar blanco moreno blanquilla glass cana ' +
   'vinagre vino tinto modena manzana jerez ' +
   'miel flores azahar romero eucalipto milflores ' +
   'arroz redondo largo basmati integral bomba ' +
   'huevo huevos cafe te en grano molido ' +
   'trigo harina semola durum pasta lentejas garbanzos alubias judias almendras nueces avellanas cacahuetes pistachos pipas ' +
   'pimienta pimenton oregano comino canela laurel tomate atun bonito ' +
   'zumo zumos exprimido naranja limon manzana pina melocoton uva uvas mosto fruta frutas concentrado concentrada base cerveza malta cebada lupulo ' +
   'de del la el y e a con').split(' ').forEach(function (w) { PALABRAS_SIMPLES[w] = 1; });
  var CATEGORIAS_SIMPLES = ['en:olive-oils', 'en:vegetable-oils', 'en:salts', 'en:waters', 'en:mineral-waters', 'en:spring-waters', 'en:sugars',
    'en:vinegars', 'en:honeys', 'en:rices', 'en:eggs', 'en:coffees', 'en:teas',
    'en:wines', 'en:beers', 'en:spirits', 'en:fruit-juices', 'en:orange-juices', 'en:fruit-and-vegetable-juices'];
  var RE_NO_SIMPLE = /sabor|aroma|mezcla|crema|cream|baileys|licor|smoothie|batido|salsa|mantequilla|queso|leche|nata|yogur|lact|chocolate|galleta|\bcon\b|milk|stout|latte|cap+uc+h?in|macchiato|cortado|manchado|\bmoka\b|\bmocc?a\b|mocha|frapp|chai|3 ?en ?1|risotto|bifrutas|liqueur|irish|ponche|advocaat|kinder|sorpresa/;
  var RE_SIN_DATO = /ver (el )?(envase|etiqueta|paquete)|consult\w* (el |la )?(envase|etiqueta)|no disponible|sin informacion|desconocid|see (pack|label)|not available|unknown/;
  function soloPalabrasSimples(t, crudo) {
    if (String(crudo).split(/[,;:.()\[\]]/).filter(function (x) { return /[a-z]/i.test(x); }).length > 1) return false; // un solo ingrediente
    var w = norm(t).split(/[^a-z]+/).filter(Boolean);
    return w.length > 0 && w.length <= 12 && w.every(function (x) { return PALABRAS_SIMPLES[x] === 1; });
  }
  // Categorías de OFF donde la lactosa oculta es frecuente
  var CATEGORIAS_DUDOSAS = ['en:cooked-hams', 'en:sausages', 'en:mortadella', 'en:sliced-breads', 'en:margarines', 'en:pates'];
  // Categorías lácteas: si la ficha no muestra lácteos ni «sin lactosa», está incompleta
  var CATEGORIAS_LACTEAS = ['en:dairies', 'en:cheeses', 'en:yogurts', 'en:milks', 'en:butters', 'en:dairy-desserts'];

  // Tokens para etiquetas de ingredientes de OFF
  var TAG_LACTEO = ['milk', 'lactose', 'whey', 'casein', 'caseinate', 'butter', 'cream', 'cheese', 'yogurt', 'yoghurt', 'dairy', 'ghee', 'buttermilk', 'lactalbumin', 'lactoglobulin', 'curd', 'curds'];
  var TAG_VEG = ['cocoa', 'cacao', 'shea', 'coconut', 'almond', 'soy', 'soya', 'oat', 'rice', 'peanut', 'nut', 'nuts', 'hazelnut', 'cashew', 'tartar', 'vegetable', 'plant', 'sunflower', 'vegan', 'pea', 'hemp', 'lupin', 'quinoa', 'spelt', 'thistle', 'sesame', 'macadamia', 'pistachio', 'chestnut', 'based', 'substitute'];

  function tagEsLacteo(tag) {
    var parte = String(tag).split(':').slice(1).join(':') || String(tag);
    var t = parte.split('-');
    var hay = t.some(function (x) { return TAG_LACTEO.indexOf(x) >= 0; });
    var veg = t.some(function (x) { return TAG_VEG.indexOf(x) >= 0; });
    return hay && !veg;
  }

  // ---- Frases de trazas ----
  var RE_TRAZAS = /(puede contener|pueden contener|podria contener|podrian contener|contiene trazas|trazas?\b|(?:elaborad|fabricad|producid|envasad)[oa]s? en (?:un |una |el |la |las |unas )?(?:fabrica|instalacion|planta|linea|obrador)|may contain|can contain|might contain|traces? of|peut contenir|des traces de|traces? de|kann spuren|spuren von|puo contenere|tracce di|pode conter|vestigios de)[^.]*/g;

  function buscaLacteos(textoLimpio) {
    var t = textoLimpio;
    RES_VEG.forEach(function (re) { t = t.replace(re, ' '); });
    var hallados = [], m;
    RE_LACTEOS.lastIndex = 0;
    while ((m = RE_LACTEOS.exec(t)) !== null) { hallados.push(m[1]); RE_LACTEOS.lastIndex = m.index + m[0].length - 1; }
    RE_MILCH.lastIndex = 0;
    while ((m = RE_MILCH.exec(t)) !== null) hallados.push(m[1]);
    if (RE_EXTRA) {
      RE_EXTRA.lastIndex = 0;
      while ((m = RE_EXTRA.exec(t)) !== null) { hallados.push(m[1]); RE_EXTRA.lastIndex = m.index + m[0].length - 1; }
    }
    return unico(hallados);
  }

  // ---- Palabras lácteas propias (las añade el usuario cuando aparece algo nuevo) ----
  var RE_EXTRA = null;
  function setExtras(lista) {
    var t = (lista || []).map(function (x) { return limpia(x).trim(); }).filter(function (x) { return x.length >= 3; });
    t = unico(t).sort(function (a, b) { return b.length - a.length; });
    RE_EXTRA = t.length ? new RegExp('(?:^|\\s)(' + t.map(function (x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')(?=\\s|$)', 'g') : null;
    return t.length;
  }

  // ---- Tolerancia a fallos de lectura de foto (OCR): palabra a 1 letra de una clave láctea ----
  var CLAVES_OCR = ['leche', 'lactosa', 'lactosuero', 'suero', 'caseina', 'caseinato', 'mantequilla', 'queso', 'yogur', 'lactoalbumina',
    'lactoglobulina', 'butter', 'cream', 'cheese', 'yogurt', 'casein', 'lactose', 'beurre', 'fromage', 'laktose', 'molke', 'sahne', 'latte', 'burro', 'lattosio', 'buttermilk'];
  var NO_OCR = { lactasa: 1, lactato: 1, lactico: 1, lactica: 1, lactitol: 1, lactatos: 1, crema: 1, cremas: 1, cremoso: 1, cremosa: 1, lactobacillus: 1 };
  var SET_LACTEOS = {}; LACTEOS.forEach(function (x) { SET_LACTEOS[x] = 1; });
  function lev(a, b) {
    var p = [], i, j;
    for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++) {
      var prev = p[0]; p[0] = i;
      for (j = 1; j <= b.length; j++) {
        var tmp = p[j];
        p[j] = Math.min(p[j] + 1, p[j - 1] + 1, prev + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
        prev = tmp;
      }
    }
    return p[b.length];
  }
  function sospechosas(textoLimpio) {
    var out = [];
    textoLimpio.trim().split(' ').forEach(function (t) {
      if (t.length < 5 || t.length > 14 || SET_LACTEOS[t] || NO_OCR[t]) return;
      for (var i = 0; i < CLAVES_OCR.length; i++) {
        var d = CLAVES_OCR[i];
        if (Math.abs(d.length - t.length) <= 1 && lev(t, d) === 1) { out.push('«' + t + '» (¿' + d + '?)'); break; }
      }
    });
    return unico(out);
  }

  /** Escala de grises + estirado de contraste (percentiles 1 %–99 %) sobre datos RGBA. Mejora la lectura y no cuesta tiempo. */
  function aGrisContraste(d) {
    var n = d.length >> 2, i, g = new Uint8Array(n), h = new Uint32Array(256);
    for (i = 0; i < n; i++) { var v = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8; g[i] = v; h[v]++; }
    var cor = n * 0.01, acc = 0, lo = 0, hi = 255;
    for (i = 0; i < 256; i++) { acc += h[i]; if (acc >= cor) { lo = i; break; } }
    acc = 0; for (i = 255; i >= 0; i--) { acc += h[i]; if (acc >= cor) { hi = i; break; } }
    var rango = Math.max(hi - lo, 32);
    for (i = 0; i < n; i++) {
      var x = Math.round((g[i] - lo) * 255 / rango); x = x < 0 ? 0 : x > 255 ? 255 : x;
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = x; d[i * 4 + 3] = 255;
    }
    return d;
  }

  /** Une los textos de ingredientes de todos los idiomas que traiga la ficha. */
  function textosIngredientes(p, ordenado) {
    var claves = Object.keys(p || {}).filter(function (k) { return /^ingredients_text(_[a-z]{2})?$/.test(k); });
    if (ordenado) claves.sort(); // la API no garantiza el orden de los campos
    var v = claves.map(function (k) { return p[k]; }).filter(function (x) { return x && String(x).trim(); });
    return unico(v);
  }

  /**
   * analiza(producto, opciones) → { nivel, titulo, motivos[], avisos[], hallazgos[], hash }
   *  producto: objeto de Open Food Facts (o equivalente manual); null si no hay ficha.
   *  opciones: { ahora (ms), manual (bool), claimManual (bool), marca ({estado, ingHash}) }
   */
  function analiza(p, opciones) {
    opciones = opciones || {};
    var ahora = opciones.ahora || Date.now();
    var motivos = [], avisos = [], amarillos = [];
    var res = { nivel: 'amarillo', titulo: '', motivos: motivos, avisos: avisos, hallazgos: [], hash: '' };

    if (!p) {
      res.titulo = 'Sin ficha';
      motivos.push('El producto no está en Open Food Facts. Teclea los ingredientes del envase para analizarlos.');
      var mk = opciones.marca;
      if (mk && mk.estado === 'vetado') {
        res.nivel = 'rojo'; res.titulo = 'Vetado por vosotros';
        motivos.unshift('Está en vuestra lista de vetados.');
      } else if (mk && mk.estado === 'verificado' && mk.manual) {
        res.nivel = 'verde'; res.titulo = 'Verificado por vosotros (sin ficha online)';
        motivos.unshift('Lo comprobasteis a mano con el envase' + (mk.fecha ? ' (' + mk.fecha + ')' : '') + '.');
      }
      return res;
    }

    // 1) Texto de ingredientes y trazas
    var textos = textosIngredientes(p);
    var crudo = norm(textos.join(' . '));
    var trazasTxt = [];
    var sinTrazas = crudo.replace(RE_TRAZAS, function (m) { trazasTxt.push(m); return ' . '; });
    var ingLimpio = limpiaIng(sinTrazas);
    // «-», «ver envase» o un alfabeto que no se sabe leer no son una lista de ingredientes
    var hayTexto = /[a-z]{2}/.test(crudo) && !(crudo.length < 80 && RE_SIN_DATO.test(crudo));
    res.hash = hash(limpia(textosIngredientes(p, true).join(' . ')));
    res.hashAnterior = hash(limpia(crudo)); // forma usada hasta la v2.7: mantiene válidas las verificaciones ya guardadas

    // 2) Declaración "sin lactosa" a nivel de producto
    var etiquetas = (p.labels_tags || []).join(' ');
    var cabecera = limpia([p.product_name, p.generic_name, p.labels, p.brands].join(' '));
    var claim = !!opciones.claimManual ||
      /en:(no-lactose|lactose-free)\b/.test(etiquetas) ||
      RE_CLAIM.test(cabecera);

    // El claim dentro del texto se quita para no marcarlo como lactosa
    var ingSinClaim = ingLimpio.replace(RE_CLAIM_G, ' ');

    // 3) Lácteos en el texto, en etiquetas de ingredientes y en alérgenos
    var enTexto = buscaLacteos(ingSinClaim);
    var enTags = (p.ingredients_tags || []).filter(tagEsLacteo).map(function (t) { return String(t).split(':').pop(); });
    var alergenoLeche = (p.allergens_tags || []).some(function (t) { return /(^|:)milk$/.test(t); }) ||
      /\b(leche|milk|lait|lacteos?|lactosa|milch|latte)\b/.test(limpia(p.allergens || '').replace(RE_CLAIM_G, ' ').replace(/\b(sin|sans|free of|free from) (leche|milk|lait|lacteos?)\b|\bmilk free\b/g, ' '));
    var hallazgos = unico(enTexto.concat(enTags));
    if (alergenoLeche && hallazgos.length === 0) hallazgos.push('alérgeno «leche» declarado');
    res.hallazgos = hallazgos;

    // 4) Trazas
    var trazasTags = (p.traces_tags || []).some(function (t) { return /(^|:)milk$/.test(t); });
    var trazasLeche = trazasTags || trazasTxt.some(function (z) { return buscaLacteos(limpiaIng(z)).length > 0; }) || /\b(leche|milk|lait)\b/.test(limpia(p.traces || ''));

    // 5) Veredicto
    var hayLacteo = hallazgos.length > 0;

    // Nombre o categoría lácteos sin lácteos en la ficha: la ficha está incompleta
    var nombreLacteo = !hayLacteo && !claim ? buscaLacteos(limpiaIng([p.product_name, p.generic_name].filter(Boolean).join(' . '))) : [];
    var catLactea = !hayLacteo && !claim && (p.categories_tags || []).some(function (c) { return CATEGORIAS_LACTEAS.indexOf(c) >= 0; });

    if (hayLacteo && !claim) {
      res.nivel = 'rojo';
      res.titulo = 'Contiene lactosa';
      motivos.push('Lácteos detectados: ' + hallazgos.join(', ') + '.');
      return aplicaMarca(res, opciones, p);
    }

    // A partir de aquí: sin lácteos, o lácteos con declaración "sin lactosa"
    if (hayLacteo && claim) {
      avisos.push('Lleva ingredientes lácteos (' + hallazgos.join(', ') + ') pero el producto se declara «sin lactosa». Comprueba la etiqueta en el envase.');
      if (enTexto.some(function (x) { return TERM_LACTOSA.test(x); })) {
        amarillos.push('Se declara «sin lactosa» pero «lactosa» aparece como ingrediente: contradictorio, revisa el envase.');
      }
    } else if (claim) {
      avisos.push('Se declara «sin lactosa» (en España, menos de 0,01 %). Comprueba el envase.');
    }

    if (nombreLacteo.length) amarillos.push('El nombre menciona un lácteo (' + nombreLacteo.join(', ') + ') que no aparece en los ingredientes de la ficha: puede estar incompleta.');
    else if (catLactea) amarillos.push('Está clasificado como lácteo, pero la ficha no lista ningún ingrediente lácteo: puede estar incompleta.');

    var tagsCat = p.categories_tags || [], nombreSimple = norm([p.product_name, p.generic_name].join(' '));
    var catSimple = tagsCat.some(function (c) { return CATEGORIAS_SIMPLES.indexOf(c) >= 0; }) &&
      !tagsCat.some(function (c) { return CATEGORIAS_DUDOSAS.indexOf(c) >= 0; }) && nombreSimple.trim() !== '' && !RE_NO_SIMPLE.test(nombreSimple);
    var basico = hayTexto ? soloPalabrasSimples(ingSinClaim, sinTrazas) : catSimple; // lista simple, o ficha vacía de un producto básico por categoría
    if (!hayTexto) {
      if (catSimple) avisos.push('La ficha no trae ingredientes, pero es un producto básico (aceite, vinagre, vino, cerveza, destilado, zumo, sal, agua, azúcar, miel, arroz, huevos, café o té). Si lleva aromas o mezclas, mira el envase.');
      else amarillos.push('La ficha no tiene lista de ingredientes.');
    }
    var estados = p.states_tags || [];
    if (estados.indexOf('en:ingredients-to-be-completed') >= 0 || estados.indexOf('en:to-be-completed') >= 0 && !hayTexto) {
      amarillos.push('Ingredientes marcados como «por completar» en la ficha.');
    }
    if (trazasLeche) amarillos.push('Puede contener trazas de leche.');
    if (/galacto ?oligosac|galacto-oligosac|\bgos\b/.test(ingLimpio)) amarillos.push('Contiene galactooligosacáridos (GOS), que se obtienen de la lactosa y pueden llevar restos.');
    if (RE_E966.test(ingLimpio)) amarillos.push('Contiene lactitol / E966 (derivado de la lactosa).');
    if (RE_BAJO.test(cabecera) || RE_BAJO.test(ingLimpio)) amarillos.push('«Bajo en lactosa» no es «sin lactosa».');
    if (RE_CREMA_AMBIGUA.test(ingSinClaim)) amarillos.push('Ingrediente «crema» sin detallar (puede ser de leche).');
    if (!opciones.manual && p.last_modified_t && !basico) {
      var dias = (ahora / 1000 - Number(p.last_modified_t)) / 86400;
      if (dias > DIAS_FICHA_ANTIGUA) amarillos.push('Ficha sin actualizar desde hace ' + Math.round(dias / 365 * 10) / 10 + ' años: la receta pudo cambiar.');
    }
    if (tagsCat.indexOf('en:wines') >= 0) avisos.push('Vino: la leche o la caseína usadas como clarificante solo deben declararse si se detectan en el vino final, así que pueden quedar sin indicar. Comprueba que la etiqueta no diga «leche», «productos lácteos» ni «caseína».');
    var cats = tagsCat.filter(function (c) { return CATEGORIAS_DUDOSAS.indexOf(c) >= 0; });
    if (cats.length) amarillos.push('Categoría con lactosa oculta frecuente (jamón cocido, embutido, pan de molde, margarina…): revisa el envase.');
    if (/aroma|sabor|flavou?r|arome/.test(ingLimpio)) {
      avisos.push('Lleva aromas. Por ley, si contuvieran leche aparecería declarada, así que no cambian el semáforo.');
    }

    if (opciones.ocr) { // el texto viene de una foto: se desconfía de lecturas dudosas
      sospechosas(ingSinClaim).forEach(function (s) { amarillos.push('Palabra dudosa en la lectura de la foto: ' + s + '. Corrígela en el texto.'); });
      if (ingSinClaim.replace(/\|/g, '').trim().length < 25) amarillos.push('El texto leído es muy corto: ¿se ha leído toda la lista?');
      if (opciones.ocrConf != null && opciones.ocrConf < 80) amarillos.push('Lectura poco fiable (' + Math.round(opciones.ocrConf) + ' %): compara el texto con el envase.');
    }

    if (amarillos.length) {
      res.nivel = 'amarillo';
      res.titulo = 'Dudoso: comprueba el envase';
      amarillos.forEach(function (x) { motivos.push(x); });
    } else {
      res.nivel = 'verde';
      res.titulo = hayLacteo ? 'Apto (declarado sin lactosa)' : 'Sin lácteos en la ficha';
      motivos.push(hayLacteo ? 'Declarado sin lactosa y sin otras señales de duda.' : (!hayTexto ? 'Producto básico de un solo ingrediente, sin señales de lácteos.' : 'Ingredientes completos, sin lácteos ni trazas.'));
    }
    return aplicaMarca(res, opciones, p);
  }

  /** Lista propia: vetado manda siempre; verificado solo vale mientras la ficha no cambie. */
  function aplicaMarca(res, opciones, p) {
    var m = opciones.marca;
    if (!m) return res;
    if (m.estado === 'vetado') {
      var previo = res.nivel;
      res.nivel = 'rojo';
      res.titulo = 'Vetado por vosotros';
      res.motivos.unshift('Está en vuestra lista de vetados.');
      if (previo !== 'rojo') res.avisos.push('El análisis automático lo habría dado como ' + previo.toUpperCase() + '.');
      return res;
    }
    if (m.estado === 'verificado') {
      if (!m.manual && m.ingHash && res.hash && m.ingHash !== res.hash && m.ingHash !== res.hashAnterior) {
        res.nivel = res.nivel === 'rojo' ? 'rojo' : 'amarillo';
        res.titulo = 'Receta cambiada desde que lo verificasteis';
        res.motivos.unshift('Los ingredientes de la ficha ya no son los de la verificación. Vuelve a comprobar el envase.');
        return res;
      }
      if (res.nivel === 'rojo') {
        res.avisos.unshift('Lo marcasteis como verificado, pero el análisis automático detecta lácteos (' + res.hallazgos.join(', ') + '). Revisa el envase.');
        res.titulo = 'Verificado, pero con lácteos en la ficha';
        res.nivel = 'amarillo';
        return res;
      }
      res.nivel = 'verde';
      res.titulo = 'Verificado por vosotros';
      res.motivos.unshift('Está en vuestra lista de verificados' + (m.fecha ? ' (' + m.fecha + ')' : '') + '.');
    }
    return res;
  }

  function hash(s) { // hash simple y estable (djb2)
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  function digitoControl(datos) {
    var suma = 0;
    datos.split('').reverse().forEach(function (x, i) { suma += Number(x) * (i % 2 === 0 ? 3 : 1); });
    return String((10 - (suma % 10)) % 10);
  }
  function controlOK(c) { return digitoControl(c.slice(0, -1)) === c.slice(-1); }
  /** Valida EAN-13, EAN-8, UPC-A (12) y GTIN-14 (se convierte al EAN-13 de la unidad). Devuelve el código normalizado o null. */
  function validaEAN(entrada) {
    var c = String(entrada || '').replace(/\D/g, '');
    if (c.length === 14) return controlOK(c) ? c.slice(1, 13) + digitoControl(c.slice(1, 13)) : null;
    if (c.length === 12) c = '0' + c;
    return (c.length === 13 || c.length === 8) && controlOK(c) ? c : null;
  }

  return { CATEGORIAS_SIMPLES: CATEGORIAS_SIMPLES, CATEGORIAS_FICHA: CATEGORIAS_SIMPLES.concat(CATEGORIAS_DUDOSAS, CATEGORIAS_LACTEAS), analiza: analiza, validaEAN: validaEAN, hash: hash, setExtras: setExtras, aGrisContraste: aGrisContraste, _sospechosas: sospechosas, DIAS_FICHA_ANTIGUA: DIAS_FICHA_ANTIGUA, _buscaLacteos: buscaLacteos, _limpia: limpia };
});
