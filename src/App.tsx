import { useEffect, useState } from "react";
import "./App.css";
import Toast from "./components/Toast";

type Paciente = {
  id: string;
  nombre: string;
  edad: number;
  genero: "M" | "F" | "Otro";
  temperatura: number;
  presion: string;
  pulso: number;
  saturacion: number;
  mediciones: Medicion[];
};

type Medicion = {
  ts: number; // timestamp (Date.now())
  temperatura: number;
  pulso: number;
  saturacion: number;
  sis: number | null; // sistólica
  dia: number | null; // diastólica
};

const crearId = () => {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `p_${Date.now()}_${Math.random().toString(16).slice(2)}`;
};

// logica para semaforo de riesgo
type RiesgoNivel = "ESTABLE" | "ATENCION" | "CRITICO";

const parsePresion = (presion: string) => {
  // "140/90" -> { sis: 140, dia: 90 }
  if (!presion.includes("/"))
    return { sis: null as number | null, dia: null as number | null };
  const [sisTxt, diaTxt] = presion.split("/", 2);
  const sis = Number(sisTxt?.trim());
  const dia = Number(diaTxt?.trim());
  if (Number.isNaN(sis) || Number.isNaN(dia)) return { sis: null, dia: null };
  return { sis, dia };
};

const obtenerRiesgo = (
  p: Paciente,
): { nivel: RiesgoNivel; motivos: string[] } => {
  const motivos: string[] = [];

  const { sis, dia } = parsePresion(p.presion);

  // 🔴 CRÍTICO (cosas que asustan en clínica)
  if (p.saturacion <= 92) motivos.push("Sat ≤ 92%");
  if (p.temperatura >= 39) motivos.push("Temp ≥ 39°C");
  if (p.pulso >= 130) motivos.push("Pulso ≥ 130");
  if (sis !== null && dia !== null && (sis >= 180 || dia >= 120))
    motivos.push("PA ≥ 180/120");

  if (motivos.length > 0) return { nivel: "CRITICO", motivos };

  // 🟡 ATENCIÓN (no crítico, pero a vigilar)
  if (p.temperatura >= 38) motivos.push("Fiebre");
  if (p.temperatura < 36) motivos.push("Temp baja");
  if (p.pulso > 100) motivos.push("Taquicardia");
  if (p.pulso < 50) motivos.push("Bradicardia");
  if (sis !== null && dia !== null && (sis >= 140 || dia >= 90))
    motivos.push("HTA");
  if (sis !== null && dia !== null && (sis < 90 || dia < 60))
    motivos.push("HTA baja");

  if (motivos.length > 0) return { nivel: "ATENCION", motivos };

  // 🟢 ESTABLE
  return { nivel: "ESTABLE", motivos: ["Signos dentro de rangos esperados"] };
};

//  implementacion de mini grafico sin librerias
const Sparkline = ({ values }: { values: number[] }) => {
  if (!values || values.length < 2)
    return <span style={{ opacity: 0.7 }}>—</span>;

  const w = 140;
  const h = 32;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - ((v - min) / range) * h;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        points={pts}
        opacity="0.9"
      />
    </svg>
  );
};

// aqui se implementa el score clinico
type NewsRiesgo = "MINIMO" | "BAJO" | "MEDIO" | "ALTO";

const scoreNEWS2Parcial = (p: Paciente) => {
  const { sis } = parsePresion(p.presion);

  // NEWS2 (parcial): Temp, SpO2, FC, PAS
  const sTemp =
    p.temperatura <= 35.0
      ? 3
      : p.temperatura <= 36.0
        ? 1
        : p.temperatura <= 38.0
          ? 0
          : p.temperatura <= 39.0
            ? 1
            : 2;

  const sSpO2 =
    p.saturacion <= 91
      ? 3
      : p.saturacion <= 93
        ? 2
        : p.saturacion <= 95
          ? 1
          : 0;

  const sFC =
    p.pulso <= 40
      ? 3
      : p.pulso <= 50
        ? 1
        : p.pulso <= 90
          ? 0
          : p.pulso <= 110
            ? 1
            : p.pulso <= 130
              ? 2
              : 3;

  const sPAS =
    sis == null
      ? 0
      : sis <= 90
        ? 3
        : sis <= 100
          ? 2
          : sis <= 110
            ? 1
            : sis <= 219
              ? 0
              : 3;

  const total = sTemp + sSpO2 + sFC + sPAS;

  const redFlag = [sTemp, sSpO2, sFC, sPAS].some((x) => x >= 3);

  let riesgo: NewsRiesgo = "MINIMO";
  if (redFlag || total >= 7) riesgo = "ALTO";
  else if (total >= 5) riesgo = "MEDIO";
  else if (total >= 1) riesgo = "BAJO";

  return {
    total,
    riesgo,
    detalle: { sTemp, sSpO2, sFC, sPAS },
    redFlag,
  };
};

function App() {
  // 🧠 Estado de pacientes (tipado PRO)
  const [pacientes, setPacientes] = useState<Paciente[]>(() => {
    const guardado = localStorage.getItem("pacientes");
    const base: Paciente[] = guardado
      ? (JSON.parse(guardado) as Paciente[])
      : [];

    // ✅ Normaliza: si venían pacientes antiguos sin "mediciones"
    return base.map((p) => {
      const { sis, dia } = parsePresion(p.presion);
      const primera: Medicion = {
        ts: Date.now(),
        temperatura: p.temperatura,
        pulso: p.pulso,
        saturacion: p.saturacion,
        sis,
        dia,
      };

      return {
        ...p,
        mediciones:
          Array.isArray((p as any).mediciones) &&
          (p as any).mediciones.length > 0
            ? (p as any).mediciones
            : [primera],
      };
    });
  });

  // 🧩 Estados del formulario
  const [nombre, setNombre] = useState("");
  const [edad, setEdad] = useState("");
  const [genero, setGenero] = useState<Paciente["genero"]>("Otro");
  const [temperatura, setTemperatura] = useState("");
  const [presion, setPresion] = useState("");
  const [pulso, setPulso] = useState("");
  const [saturacion, setSaturacion] = useState("");
  const [erroresUI, setErroresUI] = useState<string[]>([]);
  const [alertasUI, setAlertasUI] = useState<string[]>([]);
  // aqui creamos  una memoria para la busqueda
  const [busqueda, setBusqueda] = useState("");

  const [modoEdicion, setModoEdicion] = useState(false);

  // 🔎 PASO C — filtro de pacientes (VA AQUÍ, ANTES DEL validarPaciente)
  const texto = busqueda.trim().toLowerCase();

  const pacientesFiltrados = pacientes.filter((p) =>
    p.nombre.toLowerCase().includes(texto),
  );

  // Estado para controlar el toast
  const [toast, setToast] = useState<null | {
    message: string;
    type?: "ok" | "error";
  }>(null);

  // 🧾 Día 2.5 — paciente seleccionado para ver ficha
  const [pacienteSeleccionado, setPacienteSeleccionado] =
    useState<Paciente | null>(null);

  // 💾 Guarda cada vez que cambia la lista
  useEffect(() => {
    localStorage.setItem("pacientes", JSON.stringify(pacientes));
  }, [pacientes]);
  // 🔔 AUTO CIERRE DEL TOAST
  useEffect(() => {
    if (!toast) return;

    const t = setTimeout(() => {
      setToast(null);
    }, 2500);

    return () => clearTimeout(t);
  }, [toast]);

  const validarPaciente = () => {
    const errores: string[] = [];
    const alertas: string[] = [];

    const edadNum = Number(edad);
    const tempNum = Number(temperatura);
    const pulsoNum = Number(pulso);
    const satNum = Number(saturacion);

    //campos obligatorios
    if (!nombre.trim()) errores.push("El nombre es obligatorio");
    if (!edad.trim()) errores.push("La edad es obligatoria");
    if (!temperatura.trim()) errores.push("La temperatura es obligatoria");
    if (!presion.trim()) errores.push("Presion es obligatoria (ej 120/80)");
    if (!pulso.trim()) errores.push("El pulso es obligatorio");
    if (!saturacion.trim())
      errores.push("La saturacion de oxigeno es obligatoria");

    // Edad
    if (
      edad.trim() &&
      (Number.isNaN(edadNum) || edadNum < 0 || edadNum < 0 || edadNum > 120)
    ) {
      errores.push("Edad fuera de rango (0-120)años");
    }

    // Temperatura
    if (
      temperatura.trim() &&
      (Number.isNaN(tempNum) || tempNum < 34 || tempNum > 42)
    ) {
      errores.push("Temperatura fuera de rango (34–42°C).");
    } else if (temperatura.trim()) {
      if (tempNum >= 38) alertas.push("⚠️ Posible fiebre (≥ 38°C).");
      if (tempNum < 36) alertas.push("⚠️ Temperatura baja (< 36°C).");
    }

    // Pulso
    if (
      pulso.trim() &&
      (Number.isNaN(pulsoNum) || pulsoNum < 30 || pulsoNum > 220)
    ) {
      errores.push("Pulso fuera de rango (30-220 lpm)");
    } else if (pulso.trim()) {
      if (pulsoNum > 100) alertas.push("⚠️ Taquicardia (> 100 lpm)");
      if (pulsoNum < 50) alertas.push("⚠️ Bradicardia (< 50 lpm))");
    }

    // Saturacion
    if (
      saturacion.trim() &&
      (Number.isNaN(satNum) || satNum < 50 || satNum > 100)
    ) {
      errores.push("Saturacion fura de rango (50-100%)");
    } else if (saturacion.trim()) {
      if (satNum <= 92) alertas.push("⚠️ Saturación baja (≤ 92%)");
    }

    // Presion formato 120/80
    if (presion.trim()) {
      if (!presion.includes("/")) {
        errores.push("Presion debe tener formato 120/80");
      } else {
        const [sisTxt, diaTxt] = presion.split("/", 2);
        const sis = Number(sisTxt?.trim());
        const dia = Number(diaTxt?.trim());

        if (Number.isNaN(sis) || Number.isNaN(dia)) {
          errores.push("La presion debe ser numerica (ej 120/80)");
        } else if (sis < 70 || sis > 250 || dia < 40 || dia > 150) {
          errores.push("Presion fuera de rango Humano");
        } else {
          if (sis >= 140 || dia >= 90)
            alertas.push("⚠️ Rango hipertensión (≥ 140/90)");
          if (sis < 40 || dia < 60)
            alertas.push("⚠️ Rango hipotensión (≥ 140/90)");
        }
      }
    }
    return { errores, alertas, edadNum, tempNum, pulsoNum, satNum };
  };
  // ⚙️ Función para agregar paciente
  const agregarPaciente = () => {
    const { errores, alertas, edadNum, tempNum, pulsoNum, satNum } =
      validarPaciente();
    setErroresUI([]);
    setAlertasUI([]);

    if (errores.length > 0) {
      setErroresUI(errores);
      return;
    }

    if (alertas.length > 0) {
      setAlertasUI(alertas); // avisa pero deja guardar
    }

    const { sis, dia } = parsePresion(presion.trim());

    const nuevoPaciente: Paciente = {
      id: crearId(),
      nombre: nombre.trim(),
      edad: edadNum,
      genero,
      temperatura: tempNum,
      presion: presion.trim(),
      pulso: pulsoNum,
      saturacion: satNum,
      mediciones: [
        {
          ts: Date.now(),
          temperatura: tempNum,
          pulso: pulsoNum,
          saturacion: satNum,
          sis,
          dia,
        },
      ],
    };

    setPacientes([...pacientes, nuevoPaciente]);
    setToast({ message: "Paciente agregado correctamente ✅", type: "ok" });

    // limpiar
    setNombre("");
    setEdad("");
    setGenero("Otro");
    setTemperatura("");
    setPresion("");
    setPulso("");
    setSaturacion("");
  };

  const guardarCambios = () => {
    if (!pacienteSeleccionado) return;

    const { errores, alertas, edadNum, tempNum, pulsoNum, satNum } =
      validarPaciente();

    setErroresUI([]);
    setAlertasUI([]);

    if (errores.length > 0) {
      setErroresUI(errores);
      return;
    }

    if (alertas.length > 0) {
      setAlertasUI(alertas);
    }

    const { sis, dia } = parsePresion(presion.trim());

    // buscamos el paciente original para rescatar mediciones
    const original = pacientes.find((p) => p.id === pacienteSeleccionado.id);

    const medicionesPrevias = original?.mediciones ?? [];

    const ultima = medicionesPrevias[medicionesPrevias.length - 1];

    const nuevaMedicion: Medicion = {
      ts: Date.now(),
      temperatura: tempNum,
      pulso: pulsoNum,
      saturacion: satNum,
      sis,
      dia,
    };

    // solo agregamos medición si cambió algún signo vital
    const cambioSV =
      !ultima ||
      ultima.temperatura !== nuevaMedicion.temperatura ||
      ultima.pulso !== nuevaMedicion.pulso ||
      ultima.saturacion !== nuevaMedicion.saturacion ||
      ultima.sis !== nuevaMedicion.sis ||
      ultima.dia !== nuevaMedicion.dia;

    const actualizado: Paciente = {
      id: pacienteSeleccionado.id,
      nombre: nombre.trim(),
      edad: edadNum,
      genero,
      temperatura: tempNum,
      presion: presion.trim(),
      pulso: pulsoNum,
      saturacion: satNum,
      mediciones: cambioSV
        ? [...medicionesPrevias, nuevaMedicion]
        : medicionesPrevias,
    };

    setPacientes((prev) =>
      prev.map((p) => (p.id === actualizado.id ? actualizado : p)),
    );

    // salir de edición
    setModoEdicion(false);
    setPacienteSeleccionado(null);

    // limpiar formulario
    setNombre("");
    setEdad("");
    setGenero("Otro");
    setTemperatura("");
    setPresion("");
    setPulso("");
    setSaturacion("");
  };
  // 📊 Dashboard clínico (solo lectura)
  const totalPacientes = pacientes.length;

  const totalFiebre = pacientes.filter((p) => p.temperatura >= 38).length;
  const totalSatBaja = pacientes.filter((p) => p.saturacion <= 92).length;
  const totalTaquicardia = pacientes.filter((p) => p.pulso > 100).length;

  type Vista = "lista" | "nuevo" | "detalle";
  const [vista, setVista] = useState<Vista>("lista");

  // ===============================
  // 🥉 MODO DEMO (datos ficticios)
  // ===============================
  const cargarDatosDemo = () => {
    const demo: Paciente[] = [
      {
        id: crearId(),
        nombre: "Camila Rojas",
        edad: 29,
        genero: "F",
        temperatura: 37.1,
        presion: "118/76",
        pulso: 82,
        saturacion: 98,
        mediciones: [
          { ts: Date.now() - 1000 * 60 * 60 * 6, temperatura: 36.9, pulso: 78, saturacion: 98, sis: 116, dia: 74 },
          { ts: Date.now() - 1000 * 60 * 60 * 2, temperatura: 37.1, pulso: 82, saturacion: 98, sis: 118, dia: 76 },
        ],
      },
      {
        id: crearId(),
        nombre: "Pedro Muñoz",
        edad: 54,
        genero: "M",
        temperatura: 38.4,
        presion: "146/92",
        pulso: 108,
        saturacion: 92,
        mediciones: [
          { ts: Date.now() - 1000 * 60 * 60 * 8, temperatura: 38.0, pulso: 102, saturacion: 93, sis: 142, dia: 90 },
          { ts: Date.now() - 1000 * 60 * 60 * 1, temperatura: 38.4, pulso: 108, saturacion: 92, sis: 146, dia: 92 },
        ],
      },
      {
        id: crearId(),
        nombre: "Alicia Soto",
        edad: 71,
        genero: "F",
        temperatura: 36.3,
        presion: "132/84",
        pulso: 95,
        saturacion: 90,
        mediciones: [
          { ts: Date.now() - 1000 * 60 * 60 * 5, temperatura: 36.5, pulso: 92, saturacion: 91, sis: 130, dia: 82 },
          { ts: Date.now() - 1000 * 60 * 60 * 2, temperatura: 36.3, pulso: 95, saturacion: 90, sis: 132, dia: 84 },
        ],
      },
    ];

    setPacientes(demo);
    setPacienteSeleccionado(demo[0]);
    setModoEdicion(false);
    setVista("lista");
    setToast({ type: "ok", message: "✅ Datos demo cargados." });
  };

  const limpiarTodo = () => {
    const ok = confirm("¿Vaciar todos los pacientes? Esta acción no se puede deshacer.");
    if (!ok) return;
    setPacientes([]);
    setPacienteSeleccionado(null);
    setModoEdicion(false);
    setVista("lista");
    setToast({ type: "ok", message: "🧼 Datos eliminados." });
  };


  // VISUAL DE LA WEB
  return (
    <div className={"cr-app view-" + vista}>
      {/* HEADER */}
      <div className="cr-header">
        <div>
          <h1>🏥 CoreReset Clinical System</h1>
          <p>Panel clínico inteligente — enfermería + tecnología</p>
        </div>

        {/* LADO DERECHO DEL HEADER */}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {/* BOTONES DE VISTAS */}
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-ghost" onClick={() => setVista("lista")}>
              📋 Lista
            </button>

            <button
              className="btn"
              onClick={() => {
                setVista("nuevo");
                setModoEdicion(false);
                setPacienteSeleccionado(null);

                // limpiar formulario
                setNombre("");
                setEdad("");
                setGenero("Otro");
                setTemperatura("");
                setPresion("");
                setPulso("");
                setSaturacion("");
              }}
            >
              ➕ Nuevo
            </button>
            <button
              className="btn btn-ghost"
              onClick={() => {
                if (pacienteSeleccionado) setVista("detalle");
              }}
              disabled={!pacienteSeleccionado}
              style={{
                opacity: pacienteSeleccionado ? 1 : 0.5,
                cursor: pacienteSeleccionado ? "pointer" : "not-allowed",
              }}
            >
              🧾 Detalle
            </button>
          
          {/* ACCIONES RÁPIDAS */}
          <div style={{ display: "flex", gap: 8 }}>
            <button
              className="btn btn-ghost"
              onClick={cargarDatosDemo}
              title="Cargar pacientes ficticios para mostrar el sistema"
            >
              🥉 Modo Demo
            </button>

            <button
              className="btn btn-ghost"
              onClick={limpiarTodo}
              disabled={pacientes.length === 0}
              style={{
                opacity: pacientes.length === 0 ? 0.5 : 1,
                cursor: pacientes.length === 0 ? "not-allowed" : "pointer",
              }}
              title="Vaciar todos los pacientes"
            >
              🧼 Vaciar
            </button>
          </div>

</div>

          {/* TU NOMBRE */}
          <span className="badge">GONZALO ALEJANDRO OYARZUN PANES • v1</span>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h2>📊 Dashboard clínico</h2>
        <div className="row">
          <span className="badge">👥 Pacientes: {totalPacientes}</span>
          <span className="badge">🌡️ Fiebre (≥38): {totalFiebre}</span>
          <span className="badge">🫁 Sat02 baja (≤92): {totalSatBaja}</span>
          <span className="badge">
            ❤️ Taquicardia (&gt;100): {totalTaquicardia}
          </span>
        </div>
      </div>

      {/* GRID 2 COLUMNAS */}
      <div className="cr-grid">
        {/* IZQUIERDA: errores + alertas + formulario */}
        <div>
          {erroresUI.length > 0 && (
            <div className="card notice-error">
              <strong>❌ Errores</strong>
              <ul>
                {erroresUI.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          )}

          {alertasUI.length > 0 && (
            <div className="card notice-warn">
              <strong>⚠️ Alertas clínicas</strong>
              <ul>
                {alertasUI.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          )}
          {vista === "nuevo" && (
            <div className="card">
              <h2>➕ Nuevo Paciente</h2>

              {/* FORMULARIO */}
              <div className="row">
                <input
                  className="input"
                  placeholder="Nombre"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                />

                <input
                  className="input"
                  placeholder="Edad"
                  value={edad}
                  onChange={(e) => setEdad(e.target.value)}
                />

                <select
                  className="select"
                  value={genero}
                  onChange={(e) =>
                    setGenero(e.target.value as Paciente["genero"])
                  }
                >
                  <option value="M">M</option>
                  <option value="F">F</option>
                  <option value="Otro">Otro</option>
                </select>

                <input
                  className="input"
                  placeholder="Temperatura (ej: 36.5)"
                  value={temperatura}
                  onChange={(e) => setTemperatura(e.target.value)}
                />

                <input
                  className="input"
                  placeholder="Presión (ej: 120/80)"
                  value={presion}
                  onChange={(e) => setPresion(e.target.value)}
                />

                <input
                  className="input"
                  placeholder="Pulso (lpm)"
                  value={pulso}
                  onChange={(e) => setPulso(e.target.value)}
                />

                <input
                  className="input"
                  placeholder="Saturación (%)"
                  value={saturacion}
                  onChange={(e) => setSaturacion(e.target.value)}
                />

                <button
                  className="btn"
                  onClick={modoEdicion ? guardarCambios : agregarPaciente}
                >
                  {modoEdicion ? "Guardar cambios" : "Agregar"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* DERECHA: ficha + tabla */}
        <div>
          {vista === "detalle" && pacienteSeleccionado && (
            <div className="card" onClick={(e) => e.stopPropagation()}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                {(() => {
                  const r = obtenerRiesgo(pacienteSeleccionado);
                  return (
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 10 }}
                    >
                      <h2 style={{ margin: 0 }}>🧾 Ficha del paciente</h2>
                      <span
                        className={"risk risk-" + r.nivel.toLowerCase()}
                        title={r.motivos.join(" • ")}
                      >
                        {r.nivel}
                      </span>
                    </div>
                  );
                })()}

                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button
                    className="btn btn-ghost"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPacienteSeleccionado(null);
                      setModoEdicion(false);
                    }}
                  >
                    Cerrar
                  </button>

                  <button
                    className="btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!pacienteSeleccionado) return;

                      setNombre(pacienteSeleccionado.nombre);
                      setEdad(String(pacienteSeleccionado.edad));
                      setGenero(pacienteSeleccionado.genero);
                      setTemperatura(String(pacienteSeleccionado.temperatura));
                      setPresion(pacienteSeleccionado.presion);
                      setPulso(String(pacienteSeleccionado.pulso));
                      setSaturacion(String(pacienteSeleccionado.saturacion));

                      setModoEdicion(true);
                      setVista("nuevo"); // ✅ te lleva al formulario para editar
                    }}
                  >
                    ✏️ Editar
                  </button>

                  <button
                    className="btn btn-danger"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!pacienteSeleccionado) return;

                      const ok = confirm(
                        `¿Eliminar a ${pacienteSeleccionado.nombre}? Esta acción no se puede deshacer.`,
                      );
                      if (!ok) return;

                      setPacientes((prev) =>
                        prev.filter((p) => p.id !== pacienteSeleccionado.id),
                      );

                      setPacienteSeleccionado(null);
                      setModoEdicion(false);

                      setNombre("");
                      setEdad("");
                      setGenero("Otro");
                      setTemperatura("");
                      setPresion("");
                      setPulso("");
                      setSaturacion("");
                    }}
                  >
                    🗑️ Eliminar
                  </button>
                </div>
              </div>

              <div className="hr" />

              <p>
                <strong>Nombre:</strong> {pacienteSeleccionado.nombre}
              </p>
              <p>
                <strong>Edad:</strong> {pacienteSeleccionado.edad}
              </p>
              <p>
                <strong>Género:</strong> {pacienteSeleccionado.genero}
              </p>
              <p>
                <strong>Temperatura:</strong> {pacienteSeleccionado.temperatura}{" "}
                °C
              </p>
              <p>
                <strong>Presión:</strong> {pacienteSeleccionado.presion}
              </p>
              <p>
                <strong>Pulso:</strong> {pacienteSeleccionado.pulso} lpm
              </p>
              <p>
                <strong>Saturación:</strong> {pacienteSeleccionado.saturacion} %
              </p>
              {(() => {
                const news = scoreNEWS2Parcial(pacienteSeleccionado);
                const meds = pacienteSeleccionado.mediciones ?? [];
                const ult = meds.slice(-10); // últimas 10

                const tempVals = ult.map((m) => m.temperatura);
                const pulsoVals = ult.map((m) => m.pulso);
                const satVals = ult.map((m) => m.saturacion);
                const sisVals = ult
                  .map((m) => m.sis ?? NaN)
                  .filter((n) => !Number.isNaN(n));

                return (
                  <div style={{ marginTop: 14 }}>
                    <div className="hr" />

                    <h3 style={{ marginTop: 0 }}>
                      🧠 Score clínico (NEWS2 parcial)
                    </h3>
                    <p style={{ marginTop: 6 }}>
                      <strong>Total:</strong> {news.total}{" "}
                      <span
                        style={{ marginLeft: 8 }}
                        className={
                          "risk risk-" +
                          (news.riesgo === "ALTO"
                            ? "critico"
                            : news.riesgo === "MEDIO"
                              ? "atencion"
                              : news.riesgo === "BAJO"
                                ? "atencion"
                                : "estable")
                        }
                      >
                        {news.riesgo}
                      </span>
                      {news.redFlag ? (
                        <span style={{ marginLeft: 10 }}>⚠️ RED FLAG</span>
                      ) : null}
                    </p>

                    <h3>📈 Tendencia (últimas mediciones)</h3>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gap: 12,
                      }}
                    >
                      <div className="card" style={{ padding: 12 }}>
                        <strong>Temperatura</strong>
                        <div>
                          <Sparkline values={tempVals} />
                        </div>
                        <div style={{ opacity: 0.8, fontSize: 12 }}>
                          Última: {ult[ult.length - 1]?.temperatura ?? "-"} °C
                        </div>
                      </div>

                      <div className="card" style={{ padding: 12 }}>
                        <strong>Pulso</strong>
                        <div>
                          <Sparkline values={pulsoVals} />
                        </div>
                        <div style={{ opacity: 0.8, fontSize: 12 }}>
                          Último: {ult[ult.length - 1]?.pulso ?? "-"} lpm
                        </div>
                      </div>

                      <div className="card" style={{ padding: 12 }}>
                        <strong>Saturación</strong>
                        <div>
                          <Sparkline values={satVals} />
                        </div>
                        <div style={{ opacity: 0.8, fontSize: 12 }}>
                          Última: {ult[ult.length - 1]?.saturacion ?? "-"} %
                        </div>
                      </div>

                      <div className="card" style={{ padding: 12 }}>
                        <strong>Presión sistólica</strong>
                        <div>
                          <Sparkline
                            values={sisVals.length ? sisVals : [0, 0]}
                          />
                        </div>
                        <div style={{ opacity: 0.8, fontSize: 12 }}>
                          Última: {ult[ult.length - 1]?.sis ?? "-"} mmHg
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
          {vista === "lista" && (
            <div className="card">
              <h2>📋 Pacientes</h2>
              🟢 Estable 🟡 Observación 🔴 Crítico
              <input
                className="input"
                type="text"
                placeholder="Buscar paciente por nombre..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                style={{ width: "100%", marginBottom: 10 }}
              />
              {pacientes.length === 0 ? (
                <div className="empty-state">
                  <h3 style={{ marginTop: 0 }}>No hay pacientes registrados</h3>
                  <p style={{ marginTop: 6, opacity: 0.85 }}>
                    Agrega el primero o carga datos demo para mostrar el sistema.
                  </p>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10 }}>
                    <button className="btn" onClick={() => setVista("nuevo")}>
                      ➕ Agregar paciente
                    </button>
                    <button className="btn btn-ghost" onClick={cargarDatosDemo}>
                      🥉 Cargar datos demo
                    </button>
                  </div>
                </div>
              ) : (
                <table className="table">
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th>Riesgo</th>
                    <th>Edad</th>
                    <th>Género</th>
                    <th>Temp (°C)</th>
                    <th>Presión</th>
                    <th>Pulso</th>
                    <th>Sat (%)</th>
                  </tr>
                </thead>

                <tbody>
                  {pacientesFiltrados.map((p) => (
                    <tr
                      key={p.id}
                      className={
                        "tr " +
                        (pacienteSeleccionado?.id === p.id ? "tr-active" : "")
                      }
                      onClick={() => {
                        setPacienteSeleccionado(p);
                        setVista("detalle");
                      }}
                    >
                      <td>{p.nombre}</td>
                      {(() => {
                        const r = obtenerRiesgo(p);
                        return (
                          <td>
                            <span
                              className={"risk risk-" + r.nivel.toLowerCase()}
                              title={r.motivos.join(" • ")}
                            >
                              {r.nivel}
                            </span>
                          </td>
                        );
                      })()}
                      <td>{p.edad}</td>
                      <td>{p.genero}</td>
                      <td>{p.temperatura}</td>
                      <td>{p.presion}</td>
                      <td>{p.pulso}</td>
                      <td
                        style={{
                          fontWeight: p.saturacion <= 92 ? "bold" : "normal",
                          color: p.saturacion <= 92 ? "#ff6b6b" : "inherit",
                        }}
                      >
                        {p.saturacion}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              )}
            </div>
          )}
        </div>
      </div>
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}

export default App;
