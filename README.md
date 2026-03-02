# 🏥 Sistema Clínico Web — CoreReset Clinical System (Demo)

Aplicación web tipo **sistema clínico** para **registro y monitoreo de pacientes** con signos vitales, historial de mediciones y visualización de **riesgo clínico** (semaforización). Pensado como proyecto de portafolio para demostrar un perfil híbrido: **desarrollo web + informática en salud**.

## ✅ Funcionalidades

- **CRUD de pacientes** (crear, listar, ver detalle, editar, eliminar).
- Registro de **signos vitales**: temperatura, presión arterial, pulso y saturación.
- **Historial de mediciones** por paciente (timestamp).
- **Semáforo de riesgo** (estable / atención / crítico) basado en parámetros clínicos.
- **Dashboard** con conteos rápidos (fiebre, SpO2 baja, taquicardia, total pacientes).
- 🔎 **Búsqueda** por nombre.
- 🥉 **Modo Demo**: carga pacientes ficticios para mostrar el sistema.
- 🧼 **Vaciar datos**: limpia el listado completo de pacientes.

## 🧰 Tecnologías

- **React + TypeScript**
- **Vite**
- Persistencia local con **localStorage**
- UI con CSS (estilo panel/clinico)

## ▶️ Cómo ejecutar

```bash
npm install
npm run dev
```

Luego abre la URL que muestra la terminal (por defecto: `http://localhost:5173`).

## 🏗️ Build

```bash
npm run build
npm run preview
```

## 📁 Estructura

- `src/App.tsx`: lógica principal del sistema (vistas, CRUD, score, dashboard).
- `src/components/Toast.tsx`: notificaciones.
- `public/`: assets estáticos.

## 🔒 Nota

Este proyecto es una **demo** (no reemplaza un sistema clínico real). No incluye autenticación, backend ni cumplimiento normativo.

## 🚀 Roadmap (mejoras futuras)

- Exportar pacientes / mediciones a **CSV/PDF**
- Persistencia con **backend** (API + DB)
- Roles (enfermería/administración)
- Gráficos de evolución de signos vitales
- Validaciones clínicas avanzadas

---

**Autor:** Gonzalo Oyarzun — CoreReset-GAP
