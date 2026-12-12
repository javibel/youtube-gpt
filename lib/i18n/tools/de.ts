import type { ToolDictionary } from './types';

export default {
  "pages": {
    "seo-score": {
      "title": "YouTube SEO Checker für Videos",
      "description": "Prüfe den SEO-Score eines veröffentlichten YouTube-Videos und finde Verbesserungen für Titel, Beschreibung und Tags.",
      "guide": "Füge den Link zu einem öffentlichen Video ein und starte die Analyse. Öffne die Checkliste und kümmere dich zuerst um die offenen Prüfpunkte mit der höchsten Gewichtung.",
      "faq": [
        [
          "Was sagt der SEO-Score aus?",
          "Der Wert von YTubViral reicht bis 100 und beruht auf öffentlichen Videodaten. Die Platzierung auf YouTube hängt auch von Suchanfrage und Zuschauern ab."
        ],
        [
          "Kann ich die Tags meines Videos prüfen?",
          "Die Checkliste zeigt, ob Tags vorhanden sind und ob sie zu Begriffen im Titel passen. Behalte Tags bei, die den Inhalt beschreiben."
        ]
      ]
    },
    "youtube-money-calculator": {
      "title": "YouTube Einnahmen Rechner",
      "description": "Schätze monatliche und jährliche YouTube-Werbeeinnahmen in US-Dollar anhand deiner Aufrufe und der Nische deines Kanals.",
      "guide": "Trage die monatlichen Aufrufe aus YouTube Studio ein und wähle deine Nische. Der Rechner teilt die Aufrufe durch 1.000 und wendet beide Grenzen des angenommenen RPM an.",
      "faq": [
        [
          "Wie viel zahlt YouTube pro 1.000 Aufrufe?",
          "Es gibt keinen festen Betrag. Die Werbe-RPM-Spannen sind Richtwerte. Herkunft des Publikums, Videoformat und Monetarisierung beeinflussen das Ergebnis."
        ],
        [
          "Wie lese ich die Jahresschätzung?",
          "Sie rechnet den Monatswert bei konstanten Aufrufen und konstantem RPM mal zwölf. Die Spanne erfasst Werbung in monetarisierten Videos und lässt Sponsoring und Affiliate-Provisionen außen vor."
        ]
      ]
    },
    "youtube-title-ideas": {
      "title": "YouTube-Titel-Ideen nach Nische",
      "description": "Finde Titel-Ideen für deine YouTube-Videos und passe Beispiele aus deiner Nische an dein nächstes Thema an.",
      "guide": "Wähle deine Nische und vergleiche die Beispiele. Ersetze das allgemeine Thema durch das Ergebnis oder die Frage, die dein Video beantwortet.",
      "faq": [
        [
          "Wie wähle ich einen YouTube-Titel?",
          "Nenne das Thema möglichst früh und halte das Versprechen des Titels im Video ein. Nenne eine Zahl, wenn es im Video genau so viele Beispiele gibt."
        ],
        [
          "Sind die Titel auf mein Video zugeschnitten?",
          "Die Beispiele helfen beim Entwurf. Passe Wortwahl und Details an dein Video und dein Publikum an."
        ]
      ]
    },
    "engagement-rate-calculator": {
      "title": "YouTube Engagement-Rate-Rechner",
      "description": "Berechne die Engagement-Rate auf YouTube aus Aufrufen, Likes und Kommentaren und vergleiche Videos mit derselben Formel.",
      "guide": "Trage die drei Werte für dasselbe Video und denselben Zeitraum ein. Die Rate ist (Likes + Kommentare) ÷ Aufrufe × 100.",
      "faq": [
        [
          "Was bedeutet eine Engagement-Rate von 4 %?",
          "Das sind vier gezählte Interaktionen pro 100 Aufrufe. Eine Person kann ein Like und einen Kommentar hinterlassen."
        ],
        [
          "Welche Videos sollte ich vergleichen?",
          "Vergleiche ähnliche Formate desselben Kanals nach gleich langer Zeit seit der Veröffentlichung. Die Stufen im Rechner dienen als Orientierung."
        ]
      ]
    },
    "ctr-calculator": {
      "title": "YouTube CTR-Rechner",
      "description": "Berechne die Klickrate auf YouTube aus Impressionen und den dadurch entstandenen Aufrufen.",
      "guide": "Ermittle die Impressionen und die daraus entstandenen Aufrufe in YouTube Studio für denselben Zeitraum. Teile diese Aufrufe durch die Impressionen und multipliziere mit 100.",
      "faq": [
        [
          "Kann ich alle Aufrufe als Klicks zählen?",
          "Verwende nur Aufrufe aus erfassten Impressionen. Die Gesamtzahl kann auch Aufrufe über externe Links und andere Quellen umfassen."
        ],
        [
          "Was bringt ein zusätzlicher CTR-Punkt?",
          "Bei gleich vielen Impressionen entspricht ein Prozentpunkt einem zusätzlichen Klick pro 100 Impressionen. Vergleiche ähnliche Zugriffsquellen."
        ]
      ]
    }
  },
  "ui": {
    "install": "Chrome-Erweiterung installieren",
    "faq": "Häufige Fragen",
    "views": "Aufrufe",
    "monthlyViews": "Monatliche Aufrufe",
    "niche": "Kanalnische",
    "monthly": "Geschätzte Monatseinnahmen",
    "yearly": "Geschätzte Jahreseinnahmen",
    "impressions": "Impressionen",
    "clicks": "Klicks aus Impressionen",
    "likes": "Likes",
    "comments": "Kommentare",
    "engagement": "Engagement-Rate",
    "low": "Niedrig",
    "average": "Durchschnittlich",
    "good": "Gut",
    "excellent": "Ausgezeichnet",
    "exceptional": "Außergewöhnlich",
    "poor": "Niedrig",
    "needsWork": "Verbesserungsfähig",
    "checkCount": "Prüfpunkte",
    "weight": "Gewichtung",
    "aiTip": "KI-Tipp",
    "thumbnailAi": "KI-Analyse des Thumbnails",
    "invalidUrl": "Gib einen gültigen YouTube-Link ein.",
    "videoMissing": "Video nicht gefunden. Prüfe den Link.",
    "networkError": "Verbindungsfehler. Versuch es erneut.",
    "shareScore": "Meinen Score teilen",
    "pickNiche": "Nische auswählen",
    "copy": "Code kopieren",
    "copied": "Kopiert",
    "titleInput": "Videotitel eingeben",
    "characters": "Zeichen",
    "searchPreview": "Vorschau in der Suche",
    "chooseImage": "Bild auswählen",
    "compact": "Kompakt",
    "large": "Groß",
    "openTool": "Tool öffnen",
    "trendRegion": "Region",
    "trendEmpty": "Keine Videos verfügbar.",
    "trendLoading": "Videos werden geladen…",
    "finance": "Finanzen und Anlage",
    "business": "Business und Marketing",
    "tech": "Technik und Software",
    "education": "Bildung und Anleitungen",
    "health": "Gesundheit und Fitness",
    "travel": "Reisen",
    "food": "Essen und Kochen",
    "gaming": "Gaming",
    "entertainment": "Unterhaltung und Vlogs",
    "music": "Musik",
    "other": "Sonstiges"
  }
} satisfies ToolDictionary;
