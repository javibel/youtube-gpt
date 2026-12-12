import type { ToolDictionary } from './types';

export default {
  "pages": {
    "seo-score": {
      "title": "Analyseur SEO YouTube",
      "description": "Vérifiez le SEO d’une vidéo YouTube publiée et repérez les améliorations possibles dans le titre, la description et les tags.",
      "guide": "Collez le lien d’une vidéo publique et lancez l’analyse. Ouvrez la liste des vérifications et traitez en priorité les éléments manquants qui pèsent le plus.",
      "faq": [
        [
          "Que signifie le score SEO ?",
          "C’est une note YTubViral sur 100 fondée sur les données publiques de la vidéo. Le classement sur YouTube dépend aussi de la recherche et de la personne qui la fait."
        ],
        [
          "Peut-on vérifier les tags YouTube ?",
          "La liste indique si la vidéo a des tags et s’ils reprennent des termes du titre. Gardez les tags qui décrivent le contenu."
        ]
      ]
    },
    "youtube-money-calculator": {
      "title": "Calculateur de revenus YouTube",
      "description": "Estimez vos revenus publicitaires mensuels et annuels sur YouTube en dollars américains selon les vues et la thématique de la chaîne.",
      "guide": "Saisissez vos vues mensuelles depuis YouTube Studio et choisissez une thématique. Le calcul divise les vues par 1 000 et applique les deux bornes du RPM estimé.",
      "faq": [
        [
          "Combien rapporte YouTube pour 1 000 vues ?",
          "Le montant varie. Le calculateur emploie des fourchettes de RPM publicitaire indicatives. Le pays de l’audience, le format et la monétisation influencent les revenus."
        ],
        [
          "Comment lire l’estimation annuelle ?",
          "Elle multiplie le résultat mensuel par 12, à vues et RPM constants. La fourchette concerne les annonces sur des vidéos monétisées et exclut le sponsoring et l’affiliation."
        ]
      ]
    },
    "youtube-title-ideas": {
      "title": "Idées de titres YouTube par thématique",
      "description": "Trouvez des idées de titres de vidéos YouTube pour votre thématique et adaptez les exemples à votre prochain sujet.",
      "guide": "Choisissez une thématique et comparez les exemples. Remplacez le sujet général par la question précise à laquelle votre vidéo répond.",
      "faq": [
        [
          "Comment choisir un titre YouTube ?",
          "Mentionnez le sujet dès le début. Vérifiez que la vidéo tient la promesse du titre. Si vous annoncez un nombre de conseils, donnez-les tous."
        ],
        [
          "Les titres sont-ils personnalisés ?",
          "Ces exemples servent de point de départ. Adaptez les détails au contenu de la vidéo et au vocabulaire de votre public."
        ]
      ]
    },
    "engagement-rate-calculator": {
      "title": "Calculateur de taux d’engagement YouTube",
      "description": "Calculez l’engagement sur YouTube à partir des vues, des mentions J’aime et des commentaires.",
      "guide": "Saisissez les trois chiffres d’une même vidéo sur une même période. Le taux vaut (mentions J’aime + commentaires) ÷ vues × 100.",
      "faq": [
        [
          "Que signifie un taux de 4 % ?",
          "Quatre interactions sont comptabilisées pour 100 vues. Une personne peut aimer la vidéo et commenter."
        ],
        [
          "Quelles vidéos comparer ?",
          "Privilégiez les vidéos d’une même chaîne et de format similaire ayant eu autant de temps pour accumuler des vues. Les niveaux du calculateur sont indicatifs."
        ]
      ]
    },
    "ctr-calculator": {
      "title": "Calculateur de CTR YouTube",
      "description": "Calculez le taux de clics des impressions YouTube à partir des impressions et des vues générées.",
      "guide": "Dans YouTube Studio, relevez les impressions et les vues issues de ces impressions pour une même période. Divisez ces vues par les impressions et multipliez par 100.",
      "faq": [
        [
          "Puis-je utiliser toutes les vues ?",
          "Utilisez uniquement les vues issues des impressions comptées. Le total peut inclure les vues provenant de liens externes et d’autres sources."
        ],
        [
          "Que représente un point de CTR en plus ?",
          "À impressions constantes, un point correspond à un clic supplémentaire pour 100 impressions. Comparez des sources de trafic similaires."
        ]
      ]
    }
  },
  "ui": {
    "install": "Installer l’extension Chrome",
    "faq": "Questions fréquentes",
    "views": "Vues",
    "monthlyViews": "Vues mensuelles",
    "niche": "Thématique de la chaîne",
    "monthly": "Revenus mensuels estimés",
    "yearly": "Revenus annuels estimés",
    "impressions": "Impressions",
    "clicks": "Clics issus des impressions",
    "likes": "Mentions J’aime",
    "comments": "Commentaires",
    "engagement": "Taux d’engagement",
    "low": "Faible",
    "average": "Moyen",
    "good": "Bon",
    "excellent": "Excellent",
    "exceptional": "Exceptionnel",
    "poor": "Faible",
    "needsWork": "À améliorer",
    "checkCount": "vérifications",
    "weight": "Poids",
    "aiTip": "Conseil IA",
    "thumbnailAi": "Analyse de la miniature par IA",
    "invalidUrl": "Saisissez un lien YouTube valide.",
    "videoMissing": "Vidéo introuvable. Vérifiez le lien.",
    "networkError": "Erreur de connexion. Réessayez.",
    "shareScore": "Partager mon score",
    "pickNiche": "Choisissez une thématique",
    "copy": "Copier le code",
    "copied": "Copié",
    "titleInput": "Saisissez le titre de la vidéo",
    "characters": "caractères",
    "searchPreview": "Aperçu dans la recherche",
    "chooseImage": "Choisir une image",
    "compact": "Compact",
    "large": "Grand",
    "openTool": "Ouvrir l’outil",
    "trendRegion": "Région",
    "trendEmpty": "Aucune vidéo disponible.",
    "trendLoading": "Chargement des vidéos…",
    "finance": "Finance et investissement",
    "business": "Commerce et marketing",
    "tech": "Technologie et logiciels",
    "education": "Éducation et tutoriels",
    "health": "Santé et fitness",
    "travel": "Voyage",
    "food": "Cuisine et alimentation",
    "gaming": "Jeux vidéo",
    "entertainment": "Divertissement et vlogs",
    "music": "Musique",
    "other": "Autre"
  }
} satisfies ToolDictionary;
