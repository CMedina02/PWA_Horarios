# Estroktor Studio

PWA en español para importar, revisar, personalizar y exportar reportes tabulares desde una computadora autorizada. La Fase 1 usa archivos locales CSV y XLSX y procesa los datos en el navegador.

## Ejecutar

Requisitos: Node.js 22.12 o superior, npm y Microsoft Edge o Google Chrome.

```sh
npm ci
npm run dev
```

Para probar la versión instalable y el modo sin conexión:

```sh
npm run build
npm run preview
```

Abre la dirección que indica Vite, normalmente `http://localhost:4173`. El servicio de PWA requiere HTTPS o localhost. Abre la versión de producción una vez en línea, espera a que se preparen los recursos y usa el botón de instalación de la barra de direcciones o el menú del navegador. En un servidor interno, sirve únicamente el contenido de `dist/` por HTTPS.

## Uso

1. En **Importar Excel / CSV**, selecciona o arrastra archivos. Para un archivo de una hoja con encabezados reconocibles, revisa la muestra y pulsa **Importar**. Usa **Cambiar opciones** para ajustar la hoja, los encabezados o la codificación.
2. Abre un reporte desde Inicio. En el editor, busca, filtra, elige columnas y cambia entre tabla y concentrado. Revisa las coincidencias por empleado y fecha antes de elegir cuáles incluir.
3. En **Gráficas y estadísticas**, consulta el resumen y las gráficas guardadas. Usa **Crear gráfica** o **Editar gráfica** para ajustar la agrupación y la métrica. Puedes descargar la gráfica como PNG.
4. En **Exportar**, elige el alcance, el nombre y el formato. XLSX conserva el diseño de la tabla. CSV guarda datos tabulares en UTF-8 con BOM.
5. Desde **Configuración**, exporta un respaldo de los reportes y las configuraciones o valida y restaura uno. La restauración reemplaza los datos locales después de confirmar.

## Procesamiento y privacidad

- La importación calcula SHA-256 sobre el archivo y conserva la identidad de cada hoja. Un archivo renombrado mantiene el mismo hash. Los registros conservan el archivo, la hoja y la fila de origen.
- Las coincidencias por empleado y fecha se conservan. Las exclusiones elegidas afectan la vista y sus exportaciones. Las horas reportadas, el estado original y los valores calculados se muestran por separado. Para una jornada nocturna se requieren ambas fechas de fichaje para calcular el tiempo transcurrido.
- IndexedDB guarda los registros y las configuraciones dentro del perfil del navegador y del origen web. Una dirección distinta usa otro almacenamiento. La caché de la PWA contiene recursos de la aplicación. El acceso a los datos depende del acceso a la computadora y al perfil.
- Conserva los archivos originales y los respaldos en una ubicación autorizada. Borrar los datos del navegador puede eliminar los reportes. Los respaldos contienen datos personales cuando incluyen reportes.
- La importación admite archivos de hasta 25 MB y hojas de hasta 100 000 filas y 256 columnas. Los periodos personalizados de la matriz admiten hasta 366 días. El concentrado requiere una fecha y un campo de empleado reconocido.
- La recepción de archivos es manual. La automatización del correo pertenece a la Fase 2.

## Desarrollo

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

- `src/importer.ts`, `src/storage.ts`, `src/validation.ts` y `src/exporter.ts` implementan entrada, persistencia, validación e intercambio.
- `src/model.ts`, `src/data.ts` y `src/templates.ts` contienen los tipos, las transformaciones y las plantillas.
- `src/Home.tsx`, `src/Editor.tsx`, `src/EditorOptions.tsx`, `src/Charts.tsx`, `src/Manage.tsx` y `src/main.tsx` contienen los flujos de trabajo y la navegación.
- `vite.config.ts` define la compilación, el manifiesto y el service worker. `tests/` contiene pruebas con datos sintéticos.

Tecnologías: React, TypeScript, Vite, Tailwind CSS, ExcelJS, Papa Parse, TanStack Table, IndexedDB, Recharts, vite-plugin-pwa, Vitest y ESLint.

## Prueba de recepción desde Gmail

La opción **Importar desde Gmail** está disponible en la pantalla de importación. Requiere una conexión a Internet, un ID de cliente OAuth de aplicación web de Google y un remitente autorizado. Configura en Google Cloud la API de Gmail, la pantalla de consentimiento y como origen autorizado la dirección exacta desde la que se abre Estroktor Studio. Para una aplicación en pruebas, agrega la cuenta de recepción como usuario de prueba. Consulta [la guía oficial de Gmail](https://developers.google.com/workspace/gmail/api/quickstart/js) para los pasos actuales.

1. Envía un CSV de asistencia de prueba a la cuenta de recepción desde un correo que controles.
2. Introduce el ID de cliente y el correo remitente en **Importar desde Gmail**, conecta la cuenta de recepción y autoriza acceso de solo lectura.
3. La aplicación revisa al conectar y cada cinco minutos mientras esta pantalla permanezca abierta. También puedes usar **Revisar ahora**. El permiso temporal permanece en memoria y puede caducar; vuelve a conectar si es necesario.
4. Los CSV con encabezados de asistencia reconocibles pasan por el mismo lector, validación, cálculo de hash y almacenamiento local que la importación manual. Los archivos repetidos se omiten; los que necesitan revisión se muestran como errores y pueden importarse manualmente. Se revisan hasta 500 mensajes por consulta y se informa si quedan más.

La revisión no se ejecuta con esta pantalla o el navegador cerrados, ni es todavía un servicio en segundo plano. Está pendiente comprobar el formato, remitente y filtros con un correo real de Hik-Connect. El filtro de remitente no garantiza la autenticidad del correo. Gmail concede permiso de lectura de la cuenta completa; no se modifican ni eliminan mensajes. No incluyas credenciales, tokens ni archivos de asistencia reales en el repositorio. El ID se introduce en la interfaz y no se guarda en el proyecto.
