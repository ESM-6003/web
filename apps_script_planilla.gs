// Pegar en Extensiones > Apps Script de la hoja de Google Sheets.
// Implementar > Nueva implementación > Aplicación web
//   Ejecutar como: yo | Quién tiene acceso: cualquier persona
// Copiar la URL resultante en SHEETS_URL de planilla_regularidad.html.

const HOJA = "Regularidad";
const ENCABEZADO = ["Fecha de carga", "Ciclo", "Carrera", "Materia", "Docente", "Legajo", "DNI", "Apellido y Nombre", "Calificación", "Condición", "Comisión"];

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);

    if (!e || !e.postData || !e.postData.contents) {
      throw new Error("No se recibieron datos.");
    }
    const d = JSON.parse(e.postData.contents);

    for (const campo of ["ciclo", "carrera", "materia", "docente"]) {
      if (d[campo] == null || String(d[campo]).trim() === "") {
        throw new Error("Campo obligatorio: " + campo);
      }
    }
    if (!Array.isArray(d.filas) || d.filas.length === 0) {
      throw new Error("No hay estudiantes para registrar.");
    }

    const ahora = new Date();
    // Se admiten legajo o nombre vacíos (no ambos); la fila se carga igual.
    const filas = d.filas.map((f, i) => {
      const legajo = f && f.legajo != null ? String(f.legajo).trim() : "";
      const nombre = f && f.nombre != null ? String(f.nombre).trim() : "";
      const dni = f && f.dni != null ? String(f.dni).trim() : "";
      if (legajo === "" && nombre === "") {
        throw new Error("Fila sin legajo ni nombre: " + (i + 1));
      }
      const notaVacia = f.nota == null || String(f.nota).trim() === "";
      const nota = notaVacia ? "" : Number(f.nota);
      if (!notaVacia && !Number.isFinite(nota)) {
        throw new Error("Calificación inválida en la fila " + (i + 1));
      }
      return [ahora, d.ciclo, d.carrera, d.materia, d.docente, legajo, dni, nombre, nota, f.cond || "", d.comision || ""];
    });

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss.getSheetByName(HOJA) || ss.insertSheet(HOJA);
    if (sh.getLastRow() === 0) {
      sh.appendRow(ENCABEZADO);
      sh.getRange(1, 1, 1, ENCABEZADO.length).setFontWeight("bold").setBackground("#7f0017").setFontColor("#ffffff");
      sh.setFrozenRows(1);
    }

    // Hojas creadas antes de agregar DNI: inserta la columna G sin perder datos
    if (sh.getRange(1, 7).getValue() !== "DNI") {
      sh.insertColumnAfter(6);
      sh.getRange(1, 7).setValue("DNI")
        .setFontWeight("bold").setBackground("#7f0017").setFontColor("#ffffff");
    }

    // Solo agrega registros: nunca elimina ni reemplaza cargas anteriores.
    const primeraFila = sh.getLastRow() + 1;
    const ultimaFila = primeraFila + filas.length - 1;
    if (ultimaFila > sh.getMaxRows()) {
      sh.insertRowsAfter(sh.getMaxRows(), ultimaFila - sh.getMaxRows());
    }
    sh.getRange(primeraFila, 6, filas.length, 2).setNumberFormat("@");
    sh.getRange(primeraFila, 1, filas.length, ENCABEZADO.length).setValues(filas);
    sh.getRange(primeraFila, 1, filas.length, 1).setNumberFormat("dd/MM/yyyy HH:mm:ss");
    SpreadsheetApp.flush();

    return ContentService.createTextOutput("ok");
  } catch (error) {
    console.error(error);
    return ContentService.createTextOutput("error: " + error.message);
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}
