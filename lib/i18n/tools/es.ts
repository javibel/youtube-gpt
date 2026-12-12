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
    },
    "title-analyzer": {
      "title": "Analizador de títulos de YouTube",
      "description": "Revisa el borrador de un título de YouTube y comprueba dónde podría cortarse antes de publicar.",
      "guide": "Escribe o pega el título. Revisa las comprobaciones y lee la vista previa en el espacio reducido.",
      "faq": [
        [
          "¿Predice la puntuación el CTR?",
          "Es una lista de criterios editoriales. Úsala para comparar borradores y consulta el CTR real en YouTube Studio después de publicar."
        ]
      ]
    },
    "thumbnail-preview": {
      "title": "Vista previa de miniaturas de YouTube",
      "description": "Previsualiza una miniatura de YouTube a dos tamaños y comprueba si el motivo principal y el texto se distinguen.",
      "guide": "Selecciona una imagen de tu equipo y compara la vista compacta con la grande. Revisa el contraste y quita el texto que cueste leer.",
      "faq": [
        [
          "¿Puedo comparar mi miniatura con resultados de búsqueda?",
          "La vista previa en el navegador es gratuita. Para comparar con resultados en directo, inicia sesión con un plan Pro."
        ]
      ]
    },
    "best-time": {
      "title": "Mejor hora para publicar en YouTube",
      "description": "Elige cuándo publicar con los datos de audiencia y el rendimiento de vídeos anteriores de tu canal.",
      "guide": "En YouTube Studio, consulta en Estadísticas cuándo están conectados tus espectadores. Elige una franja y compara vídeos similares durante el mismo periodo tras publicarlos.",
      "faq": [
        [
          "¿Cómo consigo una recomendación para mi canal?",
          "Abre la herramienta, inicia sesión y conecta tu canal de YouTube. El mapa usa vídeos anteriores. Comprueba el tamaño de la muestra de cada franja antes de decidir."
        ]
      ]
    },
    "trends": {
      "title": "Tendencias de YouTube por país",
      "description": "Explora vídeos populares de YouTube por país e identifica temas que puedas investigar para tu canal.",
      "guide": "Elige una región y compara títulos, temas y vistas por hora. Busca un enfoque que puedas aportar desde tu experiencia.",
      "faq": [
        [
          "¿Qué son las vistas por hora?",
          "Es el total de vistas dividido por las horas aproximadas desde la publicación. Refleja el ritmo medio desde el estreno."
        ]
      ]
    },
    "embed": {
      "title": "Widget SEO de YouTube para tu web",
      "description": "Inserta el analizador SEO de YouTube en tu sitio con un fragmento HTML.",
      "guide": "Copia el código en una página o bloque HTML de tu editor. Tras publicarla, comprueba el ancho del widget en el móvil y el ordenador.",
      "faq": [
        [
          "¿Mis visitantes necesitan una cuenta?",
          "Pueden pegar el enlace de un vídeo público, ver la puntuación en el widget y abrir las comprobaciones en YTubViral."
        ]
      ]
    },
    "generate": {
      "title": "Generador de etiquetas para YouTube con IA",
      "description": "Genera borradores de etiquetas en la extensión de Chrome de YTubViral. El generador web también permite preparar títulos y descripciones.",
      "guide": "Instala la extensión, inicia sesión y abre sus herramientas para creadores en YouTube. Describe el vídeo y selecciona las etiquetas que encajen con el tema. Usa el generador web para títulos y descripciones.",
      "faq": [
        [
          "¿Puedo probar el generador gratis?",
          "La cuenta gratuita incluye un cupo limitado. Revisa las etiquetas generadas antes de usarlas en YouTube Studio."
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
