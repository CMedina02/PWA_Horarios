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
- La importación manual y la recepción automática utilizan el mismo procesamiento y detección de duplicados.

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

## Recepción automática para sistemas (Windows)

La recepción se ejecuta localmente con la sesión de Windows iniciada, aunque Estroktor Studio esté cerrado. La computadora debe estar encendida y conectada a Internet. Los archivos CSV y XLSX se guardan en una cola local y se incorporan mediante el importador existente cuando se abre la aplicación desde localhost o 127.0.0.1 en los puertos 5173 o 4173. Los datos del navegador se vinculan a ese origen y perfil; abrir otro navegador u otra dirección crea un almacenamiento diferente. El servicio no envía ni borra correos.

La configuración y cola se guardan fuera del proyecto, en `%LOCALAPPDATA%\EstroktorStudio\receiver`; la configuración con los permisos de Google se cifra con DPAPI del usuario de Windows. Los archivos de la cola se guardan localmente sin cifrado adicional y están sujetos a los permisos del perfil y a la protección del disco. No compartir ni subir esa carpeta, el JSON de Google, tokens o archivos de asistencia. Respaldar datos del navegador por separado. El área de sistemas debe usar una cuenta y un equipo autorizados y mantenerlos protegidos.

### Instalación para sistemas

1. Instalar Node.js 22.12 o superior en el equipo de recepción. Mantener el proyecto de Google en el nivel estándar sin facturación y con la API de Gmail habilitada.
2. En Google Auth Platform, crear un cliente OAuth **Aplicación de escritorio**. El cliente web anterior no sirve para este servicio. Descargar su JSON a una carpeta privada fuera del repositorio. La app debe permanecer en modo de prueba y la cuenta de recepción debe estar registrada como usuaria de prueba. El permiso solicitado es `gmail.readonly`, que permite leer toda la cuenta.
3. En PowerShell, desde `receiver`, ejecutar `powershell -File .\setup.ps1` y proporcionar la ruta del JSON de escritorio, la cuenta de recepción y el remitente autorizado. Abrir el enlace generado e iniciar sesión y autorizar en Google. El JSON descargado no se copia al proyecto. El filtro de remitente no garantiza la autenticidad del mensaje; validar los mensajes antes de confiar en ellos.
4. Ejecutar `powershell -File .\setup.ps1 -Install` para registrar e iniciar una tarea programada del usuario actual. No requiere una cuenta de facturación ni un servicio en la nube. La tarea inicia al entrar a Windows; no corre con la computadora apagada o la sesión cerrada.
5. Abrir Estroktor Studio en el origen indicado; la cola se revisa al abrir y luego cada 30 segundos. El correo se consulta aproximadamente cada cinco minutos. La sección Importar muestra un estado simple; los archivos que no pasan la validación quedan pendientes para revisión de sistemas.

Con la app OAuth externa en modo de prueba, Google puede hacer caducar el permiso de actualización a los siete días. Sistemas tendrá que repetir la configuración cuando ocurra. Antes de uso permanente, revisar la verificación de Google y sus requisitos; no se ha activado facturación. La implementación consulta hasta 500 mensajes por pasada y avisa si hay más. Revisar el estado de la tarea programada y la bandeja si se reportan problemas. Para cambiar únicamente el remitente, sistemas puede ejecutar `node receiver.mjs --sender` con el mismo usuario de Windows. Para detenerla, sistemas puede deshabilitar la tarea `Estroktor Studio - Recepcion` desde el Programador de tareas de Windows.
