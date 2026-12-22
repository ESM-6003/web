/**
 * Google Apps Script Backend - ESM Salta PWA
 * 
 * Este script gestiona:
 * - Autenticación de usuarios
 * - Validación de fichajes
 * - Almacenamiento en Google Sheets
 * - Configuración de establecimientos y terminales
 * 
 * URL de despliegue: https://script.google.com/macros/d/{SCRIPT_ID}/useless
 */

// ============================================================================
// CONFIGURACIÓN
// ============================================================================

const SPREADSHEET_ID = '1OD2GvuvSvU2BOr2D-1-uBq1fG3Z6nOi3HzKVTvtn1TI';
const TIMEZONE = 'America/Argentina/Salta';

// Rango de coordenadas de la institución
// Av. Lucrecia Barquet esq. Benjamín Ávila, Salta
const INSTITUTION = {
  lat: -24.783,
  lng: -65.410,
  radius: 100, // metros
  name: 'Escuela Superior de Música de Salta'
};

// ============================================================================
// UTILIDADES
// ============================================================================

/**
 * Obtener hora actual en zona horaria local
 */
function getNowTimestamp() {
  return new Date().toLocaleString('es-AR', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

/**
 * Obtener hora actual ISO8601 para almacenamiento
 */
function getNowISO() {
  const now = new Date();
  const offset = getTimezoneOffset(TIMEZONE);
  const utcDate = new Date(now.getTime() - offset * 60000);
  return utcDate.toISOString().slice(0, 19);
}

/**
 * Obtener offset de zona horaria en minutos
 */
function getTimezoneOffset(tz) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });

  const now = new Date();
  const utcDate = new Date(now.toLocaleString('en-US', { timeZone: 'UTC' }));
  const tzDate = new Date(now.toLocaleString('en-US', { timeZone: tz }));
  
  return (utcDate - tzDate) / 60000;
}

/**
 * Obtener ID único
 */
function generateId() {
  return Utilities.getUuid();
}

/**
 * Hash SHA256 (para validaciones)
 */
function hashSHA256(input) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, input);
}

// ============================================================================
// GESTIÓN DE HOJAS
// ============================================================================

/**
 * Obtener o crear hoja
 */
function getOrCreateSheet(sheetName) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sheet = ss.getSheetByName(sheetName);
  
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  
  return sheet;
}

/**
 * Obtener rango de datos
 */
function getSheetData(sheetName) {
  const sheet = getOrCreateSheet(sheetName);
  const data = sheet.getDataRange().getValues();
  return data.length > 0 ? data : [[]];
}

/**
 * Encontrar usuario en la hoja de usuarios
 */
function findUser(dni) {
  const data = getSheetData('usuarios');
  
  for (let i = 1; i < data.length; i++) {
    if (data[i][1] && String(data[i][1]).trim() === String(dni).trim()) {
      return {
        rowIndex: i + 1,
        id: data[i][0],
        dni: data[i][1],
        nombre: data[i][2],
        apellido: data[i][3],
        email: data[i][4],
        rol: data[i][5],
        estado: data[i][6],
        pin: data[i][7] // Hash del PIN
      };
    }
  }
  
  return null;
}

/**
 * Encontrar terminal en la hoja de terminales
 */
function findTerminal(terminalId) {
  const data = getSheetData('terminales');
  
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] && String(data[i][0]).trim() === String(terminalId).trim()) {
      return {
        rowIndex: i + 1,
        id: data[i][0],
        nombre: data[i][1],
        ubicacion: data[i][2],
        estado: data[i][3],
        ultimoUso: data[i][4],
        ipAutorizada: data[i][5]
      };
    }
  }
  
  return null;
}

// ============================================================================
// AUTENTICACIÓN
// ============================================================================

/**
 * Validar credenciales del usuario
 * POST /auth/validate
 */
function validateCredentials(dni, pin, terminalId = null) {
  const providedPin = pin == null ? '' : String(pin);
  if (!/^\d{6}$/.test(providedPin)) {
    return {
      success: false,
      error: 'El PIN debe tener seis dígitos',
      code: 'INVALID_PIN_FORMAT'
    };
  }

  const user = findUser(dni);
  
  if (!user) {
    return {
      success: false,
      error: 'Usuario no encontrado',
      code: 'USER_NOT_FOUND'
    };
  }
  
  if (user.estado !== 'activo') {
    return {
      success: false,
      error: 'Usuario inactivo',
      code: 'USER_INACTIVE'
    };
  }
  
  // Sheets puede devolver un PIN numérico aunque el cliente lo envíe como texto.
  const storedPin = user.pin == null ? '' : String(user.pin).trim();
  if (storedPin !== providedPin) {
    // Registrar intento fallido
    logFailedAttempt(dni, terminalId);
    
    return {
      success: false,
      error: 'Credenciales inválidas',
      code: 'INVALID_CREDENTIALS',
      attempts: getFailedAttempts(dni)
    };
  }
  
  // Validar terminal si se proporciona
  if (terminalId) {
    const terminal = findTerminal(terminalId);
    if (!terminal) {
      return {
        success: false,
        error: 'Terminal no autorizada',
        code: 'TERMINAL_NOT_FOUND'
      };
    }
    if (terminal.estado !== 'activa') {
      return {
        success: false,
        error: 'Terminal inactiva',
        code: 'TERMINAL_INACTIVE'
      };
    }
  }
  
  return {
    success: true,
    user: {
      id: user.id,
      dni: user.dni,
      nombre: user.nombre,
      apellido: user.apellido,
      email: user.email,
      rol: user.rol
    },
    sessionToken: generateSessionToken(user.id)
  };
}

/**
 * Generar token de sesión
 */
function generateSessionToken(userId) {
  const payload = {
    userId: userId,
    timestamp: Date.now(),
    expires: Date.now() + (24 * 60 * 60 * 1000) // 24 horas
  };
  
  return Utilities.base64Encode(JSON.stringify(payload));
}

/**
 * Registrar intento fallido
 */
function logFailedAttempt(dni, terminalId = null) {
  const sheet = getOrCreateSheet('intentos-fallidos');
  sheet.appendRow([
    generateId(),
    dni,
    terminalId || 'web',
    getNowISO(),
    new Date()
  ]);
}

/**
 * Obtener intentos fallidos
 */
function getFailedAttempts(dni) {
  const sheet = getOrCreateSheet('intentos-fallidos');
  const data = sheet.getDataRange().getValues();
  
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  let count = 0;
  
  for (let i = 1; i < data.length; i++) {
    if (data[i][1] === dni) {
      const timestamp = new Date(data[i][3]);
      if (timestamp > oneHourAgo) {
        count++;
      }
    }
  }
  
  return count;
}

// ============================================================================
// FICHAJE
// ============================================================================

/**
 * Registrar fichaje
 * POST /fichaje/registrar
 */
function registrarFichaje(params) {
  const { dni, pin, tipo, origen, lat, lng, accuracy, terminalId, sessionToken } = params;
  
  // Validar entrada
  if (!dni || !pin || !tipo || !origen) {
    return {
      success: false,
      error: 'Parámetros requeridos faltantes',
      code: 'MISSING_PARAMS'
    };
  }
  
  if (!['ingreso', 'salida'].includes(tipo)) {
    return {
      success: false,
      error: 'Tipo de marcación inválido',
      code: 'INVALID_TYPE'
    };
  }
  
  // Validar credenciales
  const authResult = validateCredentials(dni, pin, terminalId);
  if (!authResult.success) {
    return authResult;
  }
  
  // Validar geolocalización (si viene del celular)
  if (origen === 'celular' && (lat !== null && lng !== null)) {
    const geoValidation = validateGeolocation(lat, lng, accuracy);
    if (!geoValidation.valid) {
      return {
        success: false,
        error: 'Ubicación fuera del rango permitido',
        code: 'GEOLOCATION_OUT_OF_RANGE',
        details: geoValidation
      };
    }
  }
  
  // Crear registro de fichaje
  const fichajeId = generateId();
  const timestamp = getNowISO();
  const timestampLocal = getNowTimestamp();
  
  const fichajeData = [
    fichajeId,
    timestamp,
    timestampLocal,
    dni,
    authResult.user.id,
    authResult.user.nombre,
    authResult.user.apellido,
    tipo,
    origen === 'terminal' ? 'PIN (Terminal)' : 'PIN (Celular)',
    origen,
    terminalId || '',
    lat || '',
    lng || '',
    accuracy || '',
    'validado',
    ''
  ];
  
  // Guardar en hoja de fichajes
  const sheet = getOrCreateSheet('fichajes');
  sheet.appendRow(fichajeData);
  
  // Registrar en log de auditoría
  logAuditAction('fichaje_registrado', authResult.user.id, {
    fichajeId: fichajeId,
    tipo: tipo,
    origen: origen
  });
  
  return {
    success: true,
    fichajeId: fichajeId,
    timestamp: timestamp,
    usuario: authResult.user.nombre + ' ' + authResult.user.apellido,
    tipo: tipo,
    origen: origen,
    message: `${tipo.charAt(0).toUpperCase() + tipo.slice(1)} registrado correctamente`
  };
}

/**
 * Validar geolocalización
 */
function validateGeolocation(lat, lng, accuracy) {
  const distance = calculateDistance(lat, lng, INSTITUTION.lat, INSTITUTION.lng);
  
  return {
    valid: distance <= INSTITUTION.radius,
    distance: Math.round(distance),
    maxDistance: INSTITUTION.radius,
    accuracy: accuracy || 0
  };
}

/**
 * Calcular distancia Haversine entre dos puntos
 */
function calculateDistance(lat1, lng1, lat2, lng2) {
  const R = 6371000; // Radio de la Tierra en metros
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  
  return R * c;
}

/**
 * Obtener historial de fichajes de un usuario
 * GET /fichaje/historial/{dni}
 */
function getFichajeHistorial(dni, days = 30) {
  const data = getSheetData('fichajes');
  const historial = [];
  
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  
  for (let i = 1; i < data.length; i++) {
    if (data[i][3] === dni) {
      const timestamp = new Date(data[i][1]);
      
      if (timestamp >= startDate) {
        historial.push({
          id: data[i][0],
          timestamp: data[i][1],
          tipo: data[i][7],
          origen: data[i][9],
          terminal: data[i][10],
          estado: data[i][14],
          observaciones: data[i][15]
        });
      }
    }
  }
  
  return historial.reverse(); // Más recientes primero
}

// ============================================================================
// AUDITORÍA
// ============================================================================

/**
 * Registrar acción en log de auditoría
 */
function logAuditAction(action, userId, details = {}) {
  const sheet = getOrCreateSheet('auditoria');
  sheet.appendRow([
    generateId(),
    getNowISO(),
    action,
    userId,
    JSON.stringify(details),
    new Date()
  ]);
}

// ============================================================================
// DOGET - ENDPOINT GET
// ============================================================================

function doGet(e) {
  const path = e.parameter.path || '';
  const dni = e.parameter.dni || '';
  const days = parseInt(e.parameter.days) || 30;
  
  try {
    if (path === 'historial') {
      const historial = getFichajeHistorial(dni, days);
      return ContentService
        .createTextOutput(JSON.stringify({
          success: true,
          data: historial
        }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    
    return ContentService
      .createTextOutput(JSON.stringify({
        success: false,
        error: 'Endpoint no encontrado'
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    return ContentService
      .createTextOutput(JSON.stringify({
        success: false,
        error: error.message
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// ============================================================================
// DOPOST - ENDPOINT POST
// ============================================================================

function doPost(e) {
  const path = e.parameter.path || '';
  
  try {
    const payload = JSON.parse(e.postData.contents);
    
    if (path === 'auth/validate') {
      const result = validateCredentials(payload.dni, payload.pin, payload.terminalId);
      return ContentService
        .createTextOutput(JSON.stringify(result))
        .setMimeType(ContentService.MimeType.JSON);
    }
    
    if (path === 'fichaje/registrar') {
      const result = registrarFichaje(payload);
      return ContentService
        .createTextOutput(JSON.stringify(result))
        .setMimeType(ContentService.MimeType.JSON);
    }
    
    return ContentService
      .createTextOutput(JSON.stringify({
        success: false,
        error: 'Endpoint no encontrado'
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    return ContentService
      .createTextOutput(JSON.stringify({
        success: false,
        error: error.message
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// ============================================================================
// FUNCIONES DE INICIALIZACIÓN
// ============================================================================

/**
 * Crear estructura de hojas iniciales
 * Ejecutar una vez para configurar la hoja
 */
function initializeSpreadsheet() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  
  // Crear hoja de usuarios
  const usersSheet = getOrCreateSheet('usuarios');
  if (usersSheet.getLastRow() === 0) {
    usersSheet.appendRow([
      'ID', 'DNI', 'Nombre', 'Apellido', 'Email', 
      'Rol', 'Estado', 'PIN Hash'
    ]);
  }
  
  // Crear hoja de fichajes
  const fichajeSheet = getOrCreateSheet('fichajes');
  if (fichajeSheet.getLastRow() === 0) {
    fichajeSheet.appendRow([
      'ID Fichaje', 'Timestamp ISO', 'Timestamp Local', 'DNI', 
      'ID Usuario', 'Nombre', 'Apellido', 'Tipo', 'Método Auth', 
      'Origen', 'ID Terminal', 'Latitud', 'Longitud', 'Precisión (m)', 
      'Estado', 'Observaciones'
    ]);
  }
  
  // Crear hoja de terminales
  const terminalsSheet = getOrCreateSheet('terminales');
  if (terminalsSheet.getLastRow() === 0) {
    terminalsSheet.appendRow([
      'ID Terminal', 'Nombre', 'Ubicación', 'Estado', 
      'Último Uso', 'IP Autorizada'
    ]);
  }
  
  // Crear hoja de intentos fallidos
  const attemptsSheet = getOrCreateSheet('intentos-fallidos');
  if (attemptsSheet.getLastRow() === 0) {
    attemptsSheet.appendRow([
      'ID', 'DNI', 'Terminal/Web', 'Timestamp', 'Fecha'
    ]);
  }
  
  // Crear hoja de auditoría
  const auditSheet = getOrCreateSheet('auditoria');
  if (auditSheet.getLastRow() === 0) {
    auditSheet.appendRow([
      'ID Acción', 'Timestamp', 'Acción', 'Usuario ID', 'Detalles', 'Fecha'
    ]);
  }
  
  Logger.log('Spreadsheet inicializado correctamente');
}

/**
 * Agregar usuario de prueba
 */
function addTestUser() {
  const sheet = getOrCreateSheet('usuarios');
  sheet.appendRow([
    generateId(),
    '12345678',
    'Juan',
    'Pérez',
    'juan.perez@esm.edu.ar',
    'docente',
    'activo',
    '123456' // PIN: será hasheado en futuro
  ]);
  Logger.log('Usuario de prueba agregado');
}
