import type { ToolDictionary } from './types';

export default {
  "pages": {
    "seo-score": {
      "title": "Analizador SEO de YouTube",
      "description": "Comprueba el SEO de un vídeo publicado y descubre qué revisar en el título, la descripción y las etiquetas.",
      "guide": "Pega el enlace de un vídeo público y pulsa Analizar vídeo. Abre la lista de comprobaciones y empieza por las que fallen y tengan más peso.",
      "faq": [
        [
          "¿Qué indica la puntuación SEO?",
          "Es una nota de YTubViral sobre 100 basada en datos públicos del vídeo. La posición en YouTube también depende de la búsqueda y de quién la hace."
        ],
        [
          "¿Puedo revisar las etiquetas?",
          "La lista indica si el vídeo lleva etiquetas y si coinciden con términos del título. Úsala para revisar cuáles describen el contenido."
        ]
      ]
    },
    "youtube-money-calculator": {
      "title": "Calculadora de ingresos de YouTube",
      "description": "Estima los ingresos publicitarios mensuales y anuales de YouTube en USD según tus vistas mensuales y el nicho.",
      "guide": "Introduce las vistas mensuales de YouTube Studio y elige el nicho. La calculadora divide las vistas entre 1.000 y multiplica por los extremos del intervalo de RPM estimado.",
      "faq": [
        [
          "¿Cuánto paga YouTube por 1.000 vistas?",
          "No hay una tarifa fija. El RPM publicitario que usa la calculadora es orientativo. El país de la audiencia, el formato y la monetización influyen en el resultado."
        ],
        [
          "¿Cómo interpreto el cálculo anual?",
          "Multiplica la estimación mensual por 12 suponiendo vistas y RPM constantes. El rango corresponde a anuncios en vídeos monetizados y excluye patrocinios y afiliación."
        ]
      ]
    },
    "youtube-title-ideas": {
      "title": "Ideas de títulos para YouTube por nicho",
      "description": "Encuentra ideas de títulos para tu canal de YouTube y adapta los ejemplos al tema de tu próximo vídeo.",
      "guide": "Elige el nicho, compara los ejemplos y sustituye el tema general por la pregunta concreta que resuelve tu vídeo.",
      "faq": [
        [
          "¿Cómo elijo un buen título?",
          "Presenta el tema al principio y promete algo que el vídeo pueda cumplir. Si mencionas un número, incluye esa cantidad de consejos o ejemplos."
        ],
        [
          "¿Son títulos personalizados?",
          "Son ejemplos para buscar inspiración. Añade el detalle que hace distinto a tu vídeo antes de usar cualquiera de ellos."
        ]
      ]
    },
    "engagement-rate-calculator": {
      "title": "Calculadora de tasa de engagement de YouTube",
      "description": "Calcula la tasa de interacción de YouTube con vistas, me gusta y comentarios y compara tus vídeos con la misma fórmula.",
      "guide": "Introduce los tres datos del mismo vídeo y periodo. La tasa es (me gusta + comentarios) ÷ vistas × 100.",
      "faq": [
        [
          "¿Qué significa un engagement del 4 %?",
          "Son cuatro interacciones registradas por cada 100 vistas. Una persona puede dar me gusta y dejar un comentario."
        ],
        [
          "¿Qué vídeos conviene comparar?",
          "Compara vídeos de un mismo canal, con un formato similar y el mismo tiempo desde la publicación. Los niveles de la calculadora son orientativos."
        ]
      ]
    },
    "ctr-calculator": {
      "title": "Calculadora de CTR de YouTube",
      "description": "Calcula la tasa de clics de YouTube con las impresiones y las vistas generadas por esas impresiones.",
      "guide": "En YouTube Studio, busca las impresiones y las vistas que generaron en el mismo periodo. Divide las vistas de esas impresiones entre las impresiones y multiplica por 100.",
      "faq": [
        [
          "¿Puedo usar las vistas totales como clics?",
          "Usa solo las vistas procedentes de impresiones registradas. El total puede incluir vistas de enlaces externos y de otras fuentes."
        ],
        [
          "¿Qué supone ganar un punto de CTR?",
          "Con las mismas impresiones, un punto porcentual son un clic extra por cada 100 impresiones. Compara fuentes de tráfico similares."
        ]
      ]
    }
  },
  "ui": {
    "install": "Instalar la extensión de Chrome",
    "faq": "Preguntas frecuentes",
    "views": "Vistas",
    "monthlyViews": "Vistas mensuales",
    "niche": "Nicho del canal",
    "monthly": "Ingresos mensuales estimados",
    "yearly": "Ingresos anuales estimados",
    "impressions": "Impresiones",
    "clicks": "Clics de impresiones",
    "likes": "Me gusta",
    "comments": "Comentarios",
    "engagement": "Tasa de interacción",
    "low": "Bajo",
    "average": "Normal",
    "good": "Bueno",
    "excellent": "Excelente",
    "exceptional": "Excepcional",
    "poor": "Bajo",
    "needsWork": "Mejorable",
    "checkCount": "comprobaciones",
    "weight": "Peso",
    "aiTip": "Consejo de IA",
    "thumbnailAi": "Análisis de miniatura con IA",
    "invalidUrl": "Introduce un enlace válido de YouTube.",
    "videoMissing": "No se ha encontrado el vídeo. Comprueba el enlace.",
    "networkError": "Error de conexión. Vuelve a intentarlo.",
    "shareScore": "Compartir mi puntuación",
    "pickNiche": "Elige un nicho",
    "copy": "Copiar código",
    "copied": "Copiado",
    "titleInput": "Escribe el título del vídeo",
    "characters": "caracteres",
    "searchPreview": "Vista previa en búsqueda",
    "chooseImage": "Elige una imagen",
    "compact": "Compacta",
    "large": "Grande",
    "openTool": "Abrir la herramienta",
    "trendRegion": "Región",
    "trendEmpty": "No hay vídeos disponibles.",
    "trendLoading": "Cargando vídeos…",
    "finance": "Finanzas e inversión",
    "business": "Negocios y marketing",
    "tech": "Tecnología y software",
    "education": "Educación y tutoriales",
    "health": "Salud y fitness",
    "travel": "Viajes",
    "food": "Comida y cocina",
    "gaming": "Videojuegos",
    "entertainment": "Entretenimiento y vlogs",
    "music": "Música",
    "other": "Otro"
  }
} satisfies ToolDictionary;
