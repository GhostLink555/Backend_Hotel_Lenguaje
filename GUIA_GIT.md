# Guía para subir el proyecto a un repositorio Git (GitHub)

Esta guía describe cómo publicar el backend completo en un repositorio de GitHub por primera vez y cómo mantenerlo actualizado.

> **Importante:** el archivo `.env` contiene credenciales reales (por ejemplo, la cadena de conexión de Neon PostgreSQL). Nunca debe subirse al repositorio. Este proyecto ya lo excluye mediante `.gitignore`.

---

## 1. Requisitos previos

- Git instalado:
  ```bash
  git --version
  ```
- Cuenta de GitHub activa.
- Autenticación configurada (elige una opción):
  - **HTTPS con Personal Access Token (PAT)**: se usa como contraseña al hacer `push`.
  - **SSH**: requiere una clave SSH registrada en GitHub.

Configura tu identidad si es la primera vez que usas Git en esta máquina:

```bash
git config --global user.name "Tu Nombre"
git config --global user.email "tu-correo@ejemplo.com"
```

---

## 2. Revisión de seguridad antes de subir

Confirma qué archivos están ignorados:

```bash
cat .gitignore
```

Debe incluir al menos:

```text
node_modules/
.env
.env.*
!.env.example
uploads/
*.log
dist/
coverage/
.DS_Store
```

Verifica que no haya credenciales en archivos que sí se subirán. Busca referencias a secretos:

```bash
grep -RIn --exclude-dir=node_modules --exclude-dir=.git \
  -E "DATABASE_URL|JWT_SECRET|password|secret" .
```

Revisa que `.env.example` solo tenga valores de plantilla (sin credenciales reales).

---

## 3. Inicializar el repositorio

Si la carpeta todavía no es un repositorio:

```bash
git init -b main
```

Revisa el estado y confirma que `.env`, `node_modules/` y `uploads/` **no** aparecen como archivos a subir:

```bash
git status
```

---

## 4. Primer commit

```bash
git add .
git status
git commit -m "chore: commit inicial del backend"
```

Comprueba que `.env` no quedó incluido:

```bash
git ls-files | grep -E "^\.env$|node_modules|^uploads/"
```

El comando anterior no debe devolver nada.

---

## 5. Crear el repositorio en GitHub

### Opción A — Desde la web

1. Entra a <https://github.com/new>.
2. Elige un nombre (por ejemplo `hotel-backend`).
3. Selecciona visibilidad (público o privado).
4. **No** marques "Add a README", "Add .gitignore" ni "Choose a license" (ya tienes contenido local).
5. Crea el repositorio.

### Opción B — Con GitHub CLI

```bash
gh auth login
gh repo create <usuario>/hotel-backend --private --source=. --remote=origin --push
```

Si usas esta opción, puedes saltar los pasos 6 y 7.

---

## 6. Conectar el repositorio remoto

Sustituye `<usuario>` por tu usuario de GitHub:

```bash
git remote add origin https://github.com/<usuario>/hotel-backend.git
git remote -v
```

Si ya existe un `origin`, corrígelo con:

```bash
git remote set-url origin https://github.com/<usuario>/hotel-backend.git
```

---

## 7. Subir el proyecto

### HTTPS (con Personal Access Token)

```bash
git push -u origin main
```

Cuando Git pida contraseña, usa tu **Personal Access Token** (no la contraseña de GitHub).

### SSH (alternativa)

```bash
git remote set-url origin git@github.com:<usuario>/hotel-backend.git
git push -u origin main
```

---

## 8. Flujo diario de trabajo

```bash
git status
git add .
git commit -m "feat: descripción breve del cambio"
git push
```

Convención sugerida para los mensajes de commit:

| Prefijo     | Uso                                      |
| ----------- | ---------------------------------------- |
| `feat:`     | Nueva funcionalidad                      |
| `fix:`      | Corrección de un error                   |
| `docs:`     | Cambios en documentación                 |
| `refactor:` | Reestructuración sin cambiar el comportamiento |
| `chore:`    | Tareas de mantenimiento o configuración  |

---

## 9. Verificación posterior

Confirma que el repositorio remoto no contiene secretos:

```bash
git ls-files | grep -E "^\.env$"
```

No debe devolver resultados. También puedes revisar el contenido subido desde GitHub.

---

## 10. Solución de problemas

- **`remote origin already exists`**
  ```bash
  git remote set-url origin https://github.com/<usuario>/hotel-backend.git
  ```

- **Push rechazado (`non-fast-forward`)**
  ```bash
  git pull --rebase origin main
  git push -u origin main
  ```

- **Git pide usuario y contraseña en cada push**
  Configura un PAT y guárdalo con un credential helper:
  ```bash
  git config --global credential.helper store
  ```

- **Se subió `.env` por error**
  ```bash
  git rm --cached .env
  git commit -m "chore: eliminar .env del repositorio"
  git push
  ```
  Después **rota las credenciales** (contraseña de la base de datos, `JWT_SECRET`, etc.), ya que quedaron expuestas en el historial.

- **Archivos grandes o `node_modules` incluidos**
  ```bash
  git rm -r --cached node_modules
  git commit -m "chore: dejar de rastrear node_modules"
  git push
  ```

---

## 11. Recomendaciones opcionales

- Añadir un `README.md` con instrucciones de instalación y variables de entorno.
- Añadir una `LICENSE` si el proyecto será público.
- Configurar un `.gitattributes` para normalizar finales de línea:
  ```text
  * text=auto eol=lf
  ```
- Configurar integración continua (GitHub Actions) para ejecutar pruebas y linting.
