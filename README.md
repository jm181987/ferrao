# Da Silva Ferrão
Node.js + PostgreSQL. Conserva el HTML original y el carrito WhatsApp. El CMS almacena un documento JSONB en la tabla ferrao_cms; la primera ejecución importa los datos originales sin sobrescribir cambios posteriores.

## Coolify
Crear aplicación desde repositorio Git, rama main, build pack Dockerfile, puerto 3000. Configurar variables de ejecución DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD, SESSION_SECRET (mínimo 32 caracteres), NODE_ENV=production, PORT=3000. Configurar HTTPS, health check /health y desplegar. Entrar en /admin. No publicar secretos en Git. Hacer copia de seguridad de PostgreSQL antes de desplegar.

El administrador puede editar productos, filtros, tarjetas, galería, bloques HTML (incluidas marcas y contacto), título, WhatsApp y CSS. Las imágenes se guardan en PostgreSQL. Un único administrador configurado por variables de entorno; no incluye gestión multiusuario ni inventario. Los precios siguen siendo de referencia. El editor de contenido avanzado usa HTML. Los cambios se publican al guardar.
