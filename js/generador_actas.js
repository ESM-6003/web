(function () {
    "use strict";

    const API_URL = "https://script.google.com/macros/s/AKfycbyAg0bbrEjUAifMynMSGwipFc6VsF1aahlR9k7iRhLSCmC5TZH8giSg4fMxCk5HY3jiow/exec";
    const CAMPOS = ["llamado", "carrera", "anio", "materia", "condicion"];
    const FILAS_MINIMAS = 40;
    const grupos = [];
    let actaFilas = [];

    const $ = id => document.getElementById(id);
    const selects = CAMPOS.map(campo => $(campo));

    function jsonp(parametros) {
        return new Promise((resolve, reject) => {
            const callback = "actasCallback_" + Date.now() + "_" + Math.floor(Math.random() * 100000);
            const script = document.createElement("script");
            let timeout;

            function limpiar() {
                window.clearTimeout(timeout);
                delete window[callback];
                script.remove();
            }

            window[callback] = datos => {
                limpiar();
                resolve(datos);
            };
            script.onerror = () => {
                limpiar();
                reject(new Error("No se pudo conectar con Apps Script."));
            };
            timeout = window.setTimeout(() => {
                limpiar();
                reject(new Error("La planilla no respondió a tiempo."));
            }, 20000);

            const query = new URLSearchParams(Object.assign({}, parametros, {
                callback: callback,
                _: String(Date.now())
            }));
            script.src = API_URL + "?" + query.toString();
            document.head.appendChild(script);
        });
    }

    function estado(texto, error) {
        $("status").textContent = texto;
        $("status").classList.toggle("error", Boolean(error));
    }

    function value(campo) {
        return $(campo).value;
    }

    function gruposCompatibles(hasta) {
        return grupos.filter(grupo => CAMPOS.slice(0, hasta).every(campo =>
            !value(campo) || grupo[campo] === value(campo)
        ));
    }

    function llenarSelect(select, valores, etiqueta) {
        const anterior = select.value;
        const unicos = Array.from(new Set(valores)).sort((a, b) => a.localeCompare(b, "es"));
        select.replaceChildren(new Option(etiqueta, ""));
        unicos.forEach(item => select.add(new Option(item, item)));
        select.disabled = unicos.length === 0;
        select.value = unicos.includes(anterior) ? anterior : "";
    }

    function actualizarSelects(desde) {
        for (let i = desde; i < CAMPOS.length; i++) {
            const compatibles = gruposCompatibles(i);
            llenarSelect(selects[i], compatibles.map(grupo => grupo[CAMPOS[i]]), "Seleccionar...");
        }
        $("generar").disabled = !CAMPOS.every(campo => value(campo));
        $("agregarEstudiante").disabled = true;
        $("imprimir").disabled = true;
        $("acta").classList.remove("ready");
    }

    function inicializarSelects() {
        CAMPOS.forEach((campo, index) => {
            selects[index].addEventListener("change", () => actualizarSelects(index + 1));
        });
        actualizarSelects(0);
    }

    function agregarCelda(fila, texto, clase, opciones) {
        const esFilaTabla = fila.tagName === "TR";
        const celda = document.createElement(esFilaTabla ? (opciones && opciones.encabezado ? "th" : "td") : "div");
        celda.textContent = texto || "";
        if (clase) celda.className = clase;
        if (opciones && opciones.colSpan) celda.colSpan = opciones.colSpan;
        if (opciones && opciones.rowSpan) celda.rowSpan = opciones.rowSpan;
        fila.appendChild(celda);
        return celda;
    }

    function textoCiclo() {
        return $("ciclo").value;
    }

    function ordinalAnio(anio) {
        const numero = String(anio || "").match(/[1-4]/);
        const ordinal = { "1": "Primer", "2": "Segundo", "3": "Tercer", "4": "Cuarto" };
        return numero ? (ordinal[numero[0]] || anio) : anio;
    }

    function datosAcademicos(carrera) {
        if (carrera.indexOf("Trayecto Artístico Profesional") >= 0) {
            return { titulo: "TAP", plan: "PLAN/02", resolucion: "2173/02" };
        }
        if (carrera.indexOf("Talleres") >= 0) {
            return { titulo: "Talleres", plan: "PLAN/02", resolucion: "" };
        }
        if (carrera.indexOf("Orientación en Instrumento") >= 0) {
            return { titulo: "Profesorado de Instrumento", plan: "PLAN/16", resolucion: "1247/16" };
        }
        if (carrera.indexOf("Educación Musical") >= 0) {
            return { titulo: "Profesorado de Educación Musical", plan: "PLAN/16", resolucion: "1178/16" };
        }
        return { titulo: carrera, plan: "", resolucion: "" };
    }

    function fechaFormato(fecha) {
        if (!fecha) return "";
        const partes = fecha.split("-");
        return partes.length === 3 ? [partes[2], partes[1], partes[0]].join("/") : fecha;
    }

    function crearCabeceraActa(acta, grupo, academia) {
        const cabecera = document.createElement("div");
        cabecera.className = "acta-head";

        const logo = document.createElement("img");
        logo.className = "logo";
        logo.alt = "Escuela Superior de Música de la Provincia - José Lo Giudice";
        logo.src = window.ESM_ACTAS_LOGO;
        cabecera.appendChild(logo);

        const meta = document.createElement("div");
        meta.className = "meta";
        agregarCelda(meta, "FECHA", "meta-label");
        agregarCelda(meta, fechaFormato(value("fecha")));
        agregarCelda(meta, "HORA", "meta-label");
        agregarCelda(meta, value("hora"));

        const profesores = document.createElement("div");
        profesores.className = "teachers";
        const etiqueta = document.createElement("div");
        etiqueta.className = "teachers-label";
        etiqueta.textContent = "PROF.";
        profesores.appendChild(etiqueta);
        const nombres = $("profesores").value.split(/\r?\n/).map(n => n.trim()).filter(Boolean).slice(0, 4);
        while (nombres.length < 4) nombres.push("");
        nombres.forEach(nombre => {
            const profesor = document.createElement("div");
            profesor.className = "teacher";
            profesor.textContent = nombre;
            profesores.appendChild(profesor);
        });
        meta.appendChild(profesores);
        cabecera.appendChild(meta);
        acta.appendChild(cabecera);

        const titulo = document.createElement("div");
        titulo.className = "acta-title";
        const principal = document.createElement("span");
        principal.className = "title-main";
        principal.textContent = "Acta Volante de Exámenes - " + grupo.condicion + " - " + textoCiclo();
        const llamado = document.createElement("span");
        llamado.className = "call";
        llamado.textContent = grupo.llamado;
        titulo.append(principal, llamado);
        acta.appendChild(titulo);

        const detalles = document.createElement("div");
        detalles.className = "details";
        const materiaCarrera = document.createElement("div");
        materiaCarrera.className = "subject-career";
        agregarCelda(materiaCarrera, grupo.materia, "details-cell");
        agregarCelda(materiaCarrera, "-", "details-cell");
        agregarCelda(materiaCarrera, academia.titulo, "details-cell");
        detalles.appendChild(materiaCarrera);

        const academico = document.createElement("div");
        academico.className = "academic-info";
        [
            ["Año", ordinalAnio(grupo.anio)],
            ["Carrera", academia.plan],
            ["Res. Minist.", academia.resolucion]
        ].forEach(([etiqueta, valor]) => {
            const celda = document.createElement("div");
            celda.className = "details-cell";
            const tituloCelda = document.createElement("strong");
            tituloCelda.textContent = etiqueta;
            const valorCelda = document.createElement("span");
            valorCelda.textContent = valor;
            celda.append(tituloCelda, valorCelda);
            academico.appendChild(celda);
        });
        detalles.appendChild(academico);
        acta.appendChild(detalles);
    }

    function crearTabla(acta, filas) {
        const tabla = document.createElement("table");
        tabla.className = "students";
        const anchos = document.createElement("colgroup");
        [
            "number", "legajo", "dni", "surname", "given-name",
            "grade-number", "grade-letters",
            "grade-number", "grade-letters",
            "grade-number", "grade-letters"
        ].forEach(nombre => {
            const col = document.createElement("col");
            col.className = nombre;
            anchos.appendChild(col);
        });
        tabla.appendChild(anchos);

        const thead = document.createElement("thead");
        const primera = document.createElement("tr");
        [
            ["N°", 1, 3], ["LEGAJO", 1, 3], ["DNI", 1, 3],
            ["APELLIDOS Y NOMBRES", 2, 3], ["CLASIFICACIONES", 6, 1]
        ].forEach(([texto, colSpan, rowSpan]) => {
            agregarCelda(primera, texto, "", { encabezado: true, colSpan: colSpan, rowSpan: rowSpan });
        });
        thead.appendChild(primera);

        const segunda = document.createElement("tr");
        ["Escrito", "Oral", "Promedio"].forEach(texto => {
            agregarCelda(segunda, texto, "", { encabezado: true, colSpan: 2 });
        });
        thead.appendChild(segunda);

        const tercera = document.createElement("tr");
        for (let i = 0; i < 3; i++) {
            agregarCelda(tercera, "N°", "", { encabezado: true });
            agregarCelda(tercera, "Lts.", "", { encabezado: true });
        }
        thead.appendChild(tercera);
        tabla.appendChild(thead);

        const tbody = document.createElement("tbody");
        const cantidad = Math.max(FILAS_MINIMAS, filas.length);
        for (let i = 0; i < cantidad; i++) {
            const fila = document.createElement("tr");
            const estudiante = filas[i];
            agregarCelda(fila, estudiante ? String(i + 1) : "");
            if (estudiante) {
                const legajo = agregarCelda(fila, "");
                crearCampoEditable(legajo, estudiante, "legajo", "Legajo del alumno " + (i + 1));
                const dni = agregarCelda(fila, "");
                crearCampoEditable(dni, estudiante, "dni", "DNI del alumno " + (i + 1));
                const nombre = agregarCelda(fila, "", "student-name", { colSpan: 2 });
                crearCampoEditable(nombre, estudiante, "nombre", "Nombre y apellido del alumno " + (i + 1));

                const quitar = document.createElement("button");
                quitar.className = "delete-student";
                quitar.type = "button";
                quitar.textContent = "×";
                quitar.setAttribute("aria-label", "Eliminar alumno " + (i + 1));
                quitar.addEventListener("click", () => {
                    if (!window.confirm("¿Eliminar este alumno del acta?")) return;
                    actaFilas.splice(i, 1);
                    renderizarActa(actaFilas);
                });
                nombre.appendChild(quitar);
            } else {
                agregarCelda(fila, "");
                agregarCelda(fila, "");
                agregarCelda(fila, "", "student-name", { colSpan: 2 });
            }
            for (let j = 0; j < 6; j++) agregarCelda(fila, "");
            tbody.appendChild(fila);
        }
        tabla.appendChild(tbody);
        acta.appendChild(tabla);
    }

    function crearCampoEditable(celda, estudiante, campo, etiqueta) {
        const entrada = document.createElement("input");
        entrada.className = "student-edit";
        entrada.type = "text";
        entrada.value = estudiante[campo] || "";
        entrada.setAttribute("aria-label", etiqueta);
        entrada.addEventListener("input", () => {
            estudiante[campo] = entrada.value;
            actualizarTotalAlumnos();
        });
        celda.appendChild(entrada);
    }

    function contarAlumnos() {
        return actaFilas.filter(estudiante =>
            String(estudiante.legajo || "").trim() ||
            String(estudiante.dni || "").trim() ||
            String(estudiante.nombre || "").trim()
        ).length;
    }

    function actualizarTotalAlumnos() {
        const total = $("totalAlumnos");
        if (total) total.textContent = String(contarAlumnos());
    }

    function crearResumen(acta, total) {
        const resumen = document.createElement("table");
        resumen.className = "summary";
        const tbody = document.createElement("tbody");
        const filas = [
            [["Presidente", ""], ["Total de Alumnos", String(total)]],
            [["Vocal", ""], ["Aprobados", ""]],
            [["Vocal", ""], ["Aplazados", ""]],
            [["Fecha", ""], ["Ausente", ""]]
        ];

        filas.forEach(datos => {
            const fila = document.createElement("tr");
            datos.forEach(([etiqueta, valor]) => {
                const celda = document.createElement("td");
                const nombre = document.createElement("span");
                nombre.className = "summary-label";
                nombre.textContent = etiqueta;
                const contenido = document.createElement("span");
                contenido.className = "summary-value";
                contenido.textContent = valor;
                if (etiqueta === "Total de Alumnos") contenido.id = "totalAlumnos";
                celda.append(nombre, contenido);
                fila.appendChild(celda);
            });
            tbody.appendChild(fila);
        });

        const observaciones = document.createElement("tr");
        const celdaObservaciones = document.createElement("td");
        celdaObservaciones.className = "observations";
        celdaObservaciones.colSpan = 2;
        const etiquetaObservaciones = document.createElement("span");
        etiquetaObservaciones.className = "summary-label";
        etiquetaObservaciones.textContent = "Observaciones";
        celdaObservaciones.appendChild(etiquetaObservaciones);
        observaciones.appendChild(celdaObservaciones);
        tbody.appendChild(observaciones);
        resumen.appendChild(tbody);
        acta.appendChild(resumen);
    }

    function renderizarActa(filas) {
        actaFilas = filas;
        const grupo = {};
        CAMPOS.forEach(campo => { grupo[campo] = value(campo); });
        const academia = datosAcademicos(grupo.carrera);
        const acta = $("acta");
        acta.replaceChildren();
        crearCabeceraActa(acta, grupo, academia);
        crearTabla(acta, filas);
        crearResumen(acta, contarAlumnos());
        acta.classList.add("ready");
        $("agregarEstudiante").disabled = false;
        $("imprimir").disabled = false;
        estado("Acta preparada. Revisá o editá los datos antes de imprimir.");
        acta.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    async function cargarDatos() {
        try {
            const [respuestaGrupos, respuestaLogo] = await Promise.all([
                jsonp({ action: "actas" }),
                jsonp({ action: "actas-logo" })
            ]);
            if (!respuestaGrupos.ok) throw new Error(respuestaGrupos.error || "No se pudieron cargar las opciones.");
            if (!respuestaLogo.ok || !respuestaLogo.logo) throw new Error(respuestaLogo.error || "No se pudo cargar el logo institucional.");

            const imagen = new Image();
            await new Promise((resolve, reject) => {
                imagen.onload = resolve;
                imagen.onerror = () => reject(new Error("No se pudo cargar el logo institucional."));
                imagen.src = respuestaLogo.logo;
            });
            grupos.push.apply(grupos, respuestaGrupos.grupos || []);
            window.ESM_ACTAS_LOGO = respuestaLogo.logo;
            if (!grupos.length) {
                estado("La planilla todavía no tiene inscripciones para generar actas.", true);
                return;
            }

            inicializarSelects();
            const hoy = new Date();
            $("fecha").value = [hoy.getFullYear(), String(hoy.getMonth() + 1).padStart(2, "0"), String(hoy.getDate()).padStart(2, "0")].join("-");
            $("ciclo").value = String(hoy.getFullYear());
            estado("Planilla conectada. Seleccioná llamado, carrera, año, materia y condición.");
        } catch (error) {
            estado(error.message + " Verificá que la última versión de Apps Script esté implementada.", true);
        }
    }

    $("generar").addEventListener("click", async () => {
        $("generar").disabled = true;
        $("agregarEstudiante").disabled = true;
        $("imprimir").disabled = true;
        $("acta").classList.remove("ready");
        estado("Cargando estudiantes...");
        const parametros = { action: "actas" };
        CAMPOS.forEach(campo => { parametros[campo] = value(campo); });

        try {
            const respuesta = await jsonp(parametros);
            if (!respuesta.ok) throw new Error(respuesta.error || "No se pudieron cargar los estudiantes.");
            const filas = respuesta.filas || [];
            if (!filas.length) {
                estado("No hay inscriptos para la combinación seleccionada.", true);
                return;
            }
            renderizarActa(filas);
        } catch (error) {
            estado(error.message, true);
        } finally {
            $("generar").disabled = !CAMPOS.every(campo => value(campo));
        }
    });

    $("agregarEstudiante").addEventListener("click", () => {
        actaFilas.push({ legajo: "", dni: "", nombre: "" });
        renderizarActa(actaFilas);
        const campos = $("acta").querySelectorAll(".student-edit");
        campos[campos.length - 1].focus();
    });

    $("imprimir").addEventListener("click", () => window.print());
    cargarDatos();
})();
