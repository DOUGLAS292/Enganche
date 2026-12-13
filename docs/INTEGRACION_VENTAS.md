# Integración de ventas: publicar ofertas automáticamente

Un sistema externo de confianza (el que lleva las ventas de una cuenta
autora de Enganche) puede publicar, sin entrar a la app, las dos ofertas de
cada venta con anticipo: **producción** en el taller propio del autor e
**instalación** después.

## Cómo funciona

`POST /api/integraciones/ventas` con el encabezado
`Authorization: Bearer <INTEGRACION_VENTAS_SECRETO>` y este cuerpo:

```json
{
  "simular": true,
  "venta": {
    "referencia": "VENTA-0001",
    "descripcion": "Ventanas y puertas ventanas en aluminio negro",
    "nivelSistema": "especializada",
    "productos": [
      { "descripcion": "puerta ventana corrediza", "cantidad": 1, "anchoMm": 1540, "altoMm": 2060 },
      { "descripcion": "ventanas XO", "cantidad": 2, "anchoMm": 1500, "altoMm": 1300, "detalle": "vidrio laminado 4+4" }
    ],
    "fechaAnticipo": "2026-12-13",
    "diasCompraMaterial": 5,
    "diasProduccion": 6,
    "tarifaProduccionM2": 10000,
    "tarifaInstalacionM2": 10000,
    "ciudadTaller": "Cali",
    "barrioTaller": "Centro",
    "ciudadObra": "Cali",
    "barrioObra": "Norte",
    "nombreAutor": "Nombre del taller",
    "requiereSeguridad": false
  }
}
```

(Las tarifas del ejemplo son de relleno: las reales las manda cada llamada.)

- **m²**: ancho x alto de vano x cantidad, sumado y redondeado a un decimal.
- **Valor**: m² x tarifa, redondeado hacia arriba al mil.
- **Producción**: en las instalaciones del autor; empieza `diasCompraMaterial`
  días después del anticipo (5 por defecto) y dura `diasProduccion` (6).
- **Instalación**: empieza el día que termina la producción, en la ciudad
  de la obra (solo barrio, nunca dirección exacta).
- Las notas no llevan teléfonos ni WhatsApp (la app las rechaza): las
  preguntas van por el chat de la oferta.
- Con `"simular": true` responde las dos ofertas y si pasan la validación,
  sin publicar. Sin él, publica.
- Cada oferta pasa por `crearPublicacion` (`lib/publicaciones/crear.ts`), la
  misma función de la pantalla "Publicar una oferta": mismas validaciones,
  mínimo por m², filtro de contacto y límite diario.
- No duplica: si el autor ya tiene una oferta de ese tipo con esa
  `referencia`, devuelve la existente (`"existente": true`).

Script listo para el sistema que llama: `scripts/publicar-venta.mjs`.

## Variables de entorno (Vercel → Production)

| Variable | Para qué |
|---|---|
| `INTEGRACION_VENTAS_SECRETO` | Clave larga (mínimo 32 caracteres) que debe mandar quien llama. Sin ella, el endpoint responde 401 a todo. |
| `INTEGRACION_VENTAS_USUARIO_ID` | Id (uuid) de la cuenta de Enganche a cuyo nombre se publica. Lo fija el servidor, nunca quien llama. |

## Para activarlo

1. Aplicar `db/migrations/0037_referencia_externa.sql` en Supabase
   (proyecto "Enganche") con `apply_migration`, **antes** de desplegar.
2. Crear las dos variables en Vercel (Production). La clave se genera y se
   pega directo en Vercel y en el sistema que llama; nunca en el chat ni aquí.
3. Fusionar el PR a `main` (Vercel despliega).
4. Probar con `"simular": true` y luego publicar una venta real.
