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
    },
    "title-analyzer": {
      "title": "Analyseur de titres YouTube",
      "description": "Vérifiez un brouillon de titre YouTube et voyez où il risque d’être tronqué avant la publication.",
      "guide": "Saisissez ou collez le titre. Lisez le score et les vérifications, puis regardez l’aperçu dans un espace réduit.",
      "faq": [
        [
          "Le score prédit-il le CTR ?",
          "Il résume des critères éditoriaux. Comparez vos brouillons, puis consultez le CTR mesuré dans YouTube Studio après publication."
        ]
      ]
    },
    "thumbnail-preview": {
      "title": "Aperçu de miniature YouTube",
      "description": "Prévisualisez une miniature YouTube dans deux tailles pour vérifier que le sujet et le texte restent lisibles.",
      "guide": "Choisissez une image sur votre appareil. Comparez les formats compact et grand, vérifiez le contraste et retirez le texte trop petit.",
      "faq": [
        [
          "Peut-on comparer une miniature aux résultats de recherche ?",
          "L’aperçu dans le navigateur est gratuit. La comparaison avec les résultats en direct nécessite un compte et une offre Pro."
        ]
      ]
    },
    "best-time": {
      "title": "Meilleure heure pour publier sur YouTube",
      "description": "Choisissez une heure de publication à partir de votre audience et des résultats des vidéos précédentes.",
      "guide": "Dans YouTube Studio, ouvrez Analytics et repérez quand vos spectateurs sont sur YouTube. Essayez un créneau et comparez des vidéos similaires sur la même durée après publication.",
      "faq": [
        [
          "Comment obtenir un horaire personnalisé ?",
          "Ouvrez l’outil, connectez-vous et associez votre chaîne. La carte se fonde sur vos anciennes vidéos. Vérifiez le nombre de vidéos par créneau avant de conclure."
        ]
      ]
    },
    "trends": {
      "title": "Tendances YouTube par pays",
      "description": "Explorez les vidéos YouTube populaires par pays et trouvez des sujets à creuser pour votre chaîne.",
      "guide": "Choisissez une région, puis comparez les titres, les sujets et les vues par heure. Cherchez un angle que vous pouvez traiter à partir de votre expérience.",
      "faq": [
        [
          "Que veut dire « vues par heure » ?",
          "Le chiffre divise les vues totales par les heures approximatives écoulées depuis la publication. Il représente le rythme moyen depuis la mise en ligne."
        ]
      ]
    },
    "embed": {
      "title": "Widget SEO YouTube pour votre site",
      "description": "Intégrez l’analyseur SEO YouTube à votre site avec un extrait HTML.",
      "guide": "Collez le code dans une page ou un bloc HTML de votre éditeur. Une fois la page publiée, vérifiez l’affichage du widget sur mobile et ordinateur.",
      "faq": [
        [
          "Faut-il un compte pour utiliser le widget ?",
          "Les visiteurs peuvent coller un lien public, lire le score dans le widget et ouvrir l’analyse complète sur YTubViral."
        ]
      ]
    },
    "generate": {
      "title": "Générateur de tags YouTube avec IA",
      "description": "Générez des suggestions de tags YouTube avec l’extension Chrome YTubViral. Le générateur web permet de préparer des titres et des descriptions.",
      "guide": "Installez l’extension, connectez-vous et ouvrez les outils de création sur YouTube. Décrivez le sujet de la vidéo et gardez les tags pertinents. Utilisez le générateur web pour les titres et les descriptions.",
      "faq": [
        [
          "Peut-on essayer le générateur gratuitement ?",
          "Le compte gratuit inclut un quota limité. Relisez les suggestions avant de les utiliser dans YouTube Studio."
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
