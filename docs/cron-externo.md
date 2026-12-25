# Cron externo del ETL

El cron de GitHub se atrasa y a veces se salta el disparo. Un segundo disparador en cron-job.org llama al mismo workflow; si ya hay carga de hoy, no la repite.

## Token de GitHub

Settings → Developer settings → Fine-grained tokens:

- Repository access: solo `ottooniel/radar-guatecompras`.
- Permisos: **Actions: Read and write**, nada más.
- Vencimiento: 90 días. Pon un aviso en el calendario para renovarlo.

No pongas el token en el repo, en un PR ni en un chat: solo en cron-job.org.

## Tarea en cron-job.org

- URL: `https://api.github.com/repos/ottooniel/radar-guatecompras/actions/workflows/etl.yml/dispatches`
- Método: `POST`
- Zona horaria: UTC. Cada día a las 12:02 (6:02 a. m. en Guatemala). Guatecompras publica un archivo al día, de madrugada: más temprano se carga el del día anterior, y antes de las 12:00 UTC el disparo se salta.
- Si la plataforma lo permite, reintentar cuando no responda `204`.
- Cabeceras:
  - `Authorization: Bearer <token>`
  - `Accept: application/vnd.github+json`
  - `X-GitHub-Api-Version: 2022-11-28`
  - `User-Agent: radar-cron`
- Cuerpo: `{"ref":"main","inputs":{"origen":"cron"}}`
- Respuesta esperada: `204`.

## Comprobarlo

En Actions → ETL aparece a las 12:02 UTC una corrida `workflow_dispatch`. Si el cron de GitHub llegó antes, el paso «Consultar etl_runs» dice «Ya hay carga de hoy: no se repite».

## Apagarlo

Pausa la tarea en cron-job.org y revoca el token en GitHub.

## Si falla

El cron de GitHub sigue de respaldo. Sin carga de hoy, `alertas` se niega a mandar y el job sale en rojo.
