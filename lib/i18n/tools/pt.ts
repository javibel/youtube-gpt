import type { ToolDictionary } from './types';

export default {
  "pages": {
    "seo-score": {
      "title": "Analisador de SEO para YouTube",
      "description": "Confira o SEO de um vídeo publicado e descubra o que revisar no título, na descrição e nas tags do YouTube.",
      "guide": "Cole o link de um vídeo público e clique em Analisar vídeo. Abra a lista de verificações e priorize os itens com maior peso que ficaram pendentes.",
      "faq": [
        [
          "O que significa a nota de SEO?",
          "É uma nota do YTubViral de 0 a 100 calculada com dados públicos do vídeo. A posição na busca também varia conforme a pesquisa e o público."
        ],
        [
          "Posso conferir as tags do vídeo?",
          "A lista indica se há tags e se elas correspondem a termos do título. Use a análise para manter as tags que descrevem o conteúdo."
        ]
      ]
    },
    "youtube-money-calculator": {
      "title": "Calculadora de ganhos do YouTube",
      "description": "Estime os ganhos mensais e anuais com anúncios no YouTube em dólares, usando as visualizações e o nicho do canal.",
      "guide": "Informe as visualizações mensais do YouTube Studio e escolha o nicho. Dividimos as visualizações por mil e aplicamos os dois extremos da faixa de RPM.",
      "faq": [
        [
          "Quanto o YouTube paga por mil visualizações?",
          "O valor varia. As faixas de RPM de anúncios são aproximadas. O país do público, o formato dos vídeos e a monetização influenciam o total."
        ],
        [
          "Como interpretar o valor anual?",
          "É a projeção mensal multiplicada por 12, considerando visualizações e RPM constantes. O valor se refere a anúncios em vídeos monetizados e não inclui patrocínios ou comissões."
        ]
      ]
    },
    "youtube-title-ideas": {
      "title": "Ideias de títulos para YouTube por nicho",
      "description": "Veja ideias de títulos para vídeos no YouTube e adapte os exemplos ao assunto do seu canal.",
      "guide": "Escolha um nicho e compare os exemplos. Troque o assunto genérico pelo resultado específico ou pela pergunta que seu vídeo responde.",
      "faq": [
        [
          "Como escolher um título para o vídeo?",
          "Apresente o assunto logo no início e faça uma promessa que o conteúdo cumpra. Use números apenas quando o vídeo entregar essa quantidade."
        ],
        [
          "Os títulos são personalizados?",
          "São exemplos para ajudar na criação. Adapte o vocabulário e os detalhes ao vídeo e ao seu público."
        ]
      ]
    },
    "engagement-rate-calculator": {
      "title": "Calculadora de taxa de engajamento do YouTube",
      "description": "Calcule o engajamento no YouTube com visualizações, curtidas e comentários e compare vídeos pela mesma fórmula.",
      "guide": "Informe os três números do mesmo vídeo e período. A taxa é (curtidas + comentários) ÷ visualizações × 100.",
      "faq": [
        [
          "O que significa 4% de engajamento?",
          "São quatro interações registradas a cada 100 visualizações. Uma pessoa pode curtir e também comentar."
        ],
        [
          "Com quais vídeos devo comparar?",
          "Compare vídeos de formato e tempo de publicação parecidos no mesmo canal. As faixas da calculadora são referências aproximadas."
        ]
      ]
    },
    "ctr-calculator": {
      "title": "Calculadora de CTR do YouTube",
      "description": "Calcule a taxa de cliques do YouTube com impressões e visualizações geradas pelas impressões.",
      "guide": "No YouTube Studio, anote as impressões e as visualizações que elas geraram no mesmo período. Divida essas visualizações pelas impressões e multiplique por 100.",
      "faq": [
        [
          "Posso usar o total de visualizações?",
          "Use as visualizações geradas pelas impressões registradas. O total pode incluir acessos por links externos e outras fontes."
        ],
        [
          "O que significa ganhar um ponto de CTR?",
          "Com as mesmas impressões, um ponto percentual significa um clique a mais a cada 100 impressões. Compare fontes de tráfego semelhantes."
        ]
      ]
    }
  },
  "ui": {
    "install": "Instalar a extensão do Chrome",
    "faq": "Perguntas frequentes",
    "views": "Visualizações",
    "monthlyViews": "Visualizações mensais",
    "niche": "Nicho do canal",
    "monthly": "Ganhos mensais estimados",
    "yearly": "Ganhos anuais estimados",
    "impressions": "Impressões",
    "clicks": "Cliques vindos de impressões",
    "likes": "Curtidas",
    "comments": "Comentários",
    "engagement": "Taxa de engajamento",
    "low": "Baixo",
    "average": "Na média",
    "good": "Bom",
    "excellent": "Excelente",
    "exceptional": "Excepcional",
    "poor": "Baixo",
    "needsWork": "Pode melhorar",
    "checkCount": "verificações",
    "weight": "Peso",
    "aiTip": "Sugestão de IA",
    "thumbnailAi": "Análise da miniatura com IA",
    "invalidUrl": "Informe um link válido do YouTube.",
    "videoMissing": "Vídeo não encontrado. Confira o link.",
    "networkError": "Erro de conexão. Tente novamente.",
    "shareScore": "Compartilhar minha nota",
    "pickNiche": "Escolha um nicho",
    "copy": "Copiar código",
    "copied": "Copiado",
    "titleInput": "Digite o título do vídeo",
    "characters": "caracteres",
    "searchPreview": "Prévia na busca",
    "chooseImage": "Escolha uma imagem",
    "compact": "Compacta",
    "large": "Grande",
    "openTool": "Abrir a ferramenta",
    "trendRegion": "Região",
    "trendEmpty": "Sem vídeos disponíveis.",
    "trendLoading": "Carregando vídeos…",
    "finance": "Finanças e investimentos",
    "business": "Negócios e marketing",
    "tech": "Tecnologia e software",
    "education": "Educação e tutoriais",
    "health": "Saúde e fitness",
    "travel": "Viagens",
    "food": "Comida e culinária",
    "gaming": "Games",
    "entertainment": "Entretenimento e vlogs",
    "music": "Música",
    "other": "Outro"
  }
} satisfies ToolDictionary;
