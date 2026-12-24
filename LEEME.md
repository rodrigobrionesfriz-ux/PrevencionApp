# Inspecciones Packing, Frutícola Angol SpA

App web de inspecciones de prevención de riesgos. HTML + JS + Firebase, sin compilación. Todos los archivos van planos en la raíz del repositorio.

## Puesta en marcha

1. **Firebase:** crea un proyecto nuevo y exclusivo para esta app en console.firebase.google.com, idealmente con una cuenta de Frutícola Angol SpA.
2. **Authentication:** activa el método Correo electrónico/contraseña.
3. **Firestore Database:** créala en modo producción. Pestaña Reglas: pega el contenido de `firestore.rules` y publica.
4. **App web:** en Configuración del proyecto agrega una app web y copia sus valores en `firebase-config.js`.
5. **GitHub:** sube todos los archivos a un repositorio (el nombre de usuario de GitHub queda visible en la dirección de la app) y activa Settings > Pages, rama main, carpeta raíz.
6. **Dominio:** en Authentication > Settings > Authorized domains agrega `tu-usuario.github.io`.
7. **Primer administrador:** en Authentication > Users crea tu usuario. Entra a la app: te mostrará tu identificador. En Firestore crea la colección `users` con un documento que tenga ese identificador y estos campos:
   - `nombre` (string): tu nombre
   - `email` (string): tu correo
   - `rol` (string): `admin`
   - `activo` (boolean): `true`
8. Al entrar el primer administrador, la app carga sola las áreas y checklists iniciales, compartidos por todos. Luego crea a los demás usuarios en Más > Usuarios.

En el teléfono, abre la dirección en Chrome y elige "Agregar a pantalla principal".

## Permisos por tipo de usuario

El administrador los cambia en Más > Permisos por tipo de usuario. Se aplican en la app y en las reglas de Firestore. Punto de partida:

| Permiso | Prevencionista | Supervisor | Gerente |
|---|---|---|---|
| Realizar inspecciones | Sí | Sí | No |
| Reportar hallazgos | Sí | Sí | No |
| Informar correcciones | Sí | Sí | No |
| Verificar y editar hallazgos | Sí | No | No |
| Enviar informes y alertas | Sí | Sí | Sí |
| Exportar a Excel | Sí | No | Sí |
| Editar checklists | Sí | No | No |
| Editar áreas | Sí | No | No |
| Eliminar registros | No | No | No |

El administrador puede todo. Solo él maneja usuarios, permisos y datos de la empresa. Todos los usuarios activos pueden leer los datos, por eso "Enviar" y "Exportar" solo ocultan los botones.

## Informe PDF y alertas

Cada inspección cerrada tiene el botón **Generar PDF y enviar**, que también se abre solo al cerrar una inspección con hallazgos. En el teléfono, **Compartir** abre el menú del equipo para enviarlo adjunto por WhatsApp, Gmail u otra app. En un computador sin esa función se descarga y se adjunta a mano. WhatsApp y los enlaces de correo no aceptan adjuntos, por eso esos dos botones envían solo el texto.

El envío siempre lo hace una persona. Los destinatarios habituales se guardan en Más > Empresa, logo y alertas.

## Packings y líneas

La planta tiene packing de cerezas (1 línea) y de manzanas (4 líneas). Cada área pertenece a un packing o es común a ambos; se cambia en Más > Áreas de la planta. Los checklists también: hay uno de línea para cerezas y otro para manzanas, y al usarlos solo se ofrecen las áreas de ese packing. La lista de packings está en `PACKINGS`, en `datos-base.js`.

## Riesgo

Nivel = probabilidad (1, 2, 4) x consecuencia (1, 2, 4).

| Resultado | Nivel | Plazo sugerido |
|---|---|---|
| 1 y 2 | Tolerable | 30 días |
| 4 | Moderado | 15 días |
| 8 | Importante | 3 días |
| 16 | Intolerable | Mismo día |

Se cambian en `NIVELES`, al inicio de `app.js`.

## Datos

Colecciones: `config`, `users`, `areas`, `checklists`, `inspecciones`, `hallazgos`, `fotos`. Cada registro guarda ID de usuario e ID de dispositivo. Las fotos se comprimen a menos de 330 KB y se guardan en Firestore, porque Firebase Storage exige plan de pago. La app carga las últimas 1.000 inspecciones.

## Actualizar

Sube los archivos cambiados a GitHub. Si cambias `sw.js`, aumenta el número de `CACHE`.

## Componentes de terceros

- Colores y tipografía 72: SAP Fiori Horizon, `@sap-theming/theming-base-content`, licencia Apache 2.0.
- PDF: jsPDF 2.5.2, licencia MIT.
