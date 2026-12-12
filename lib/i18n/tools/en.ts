import type { ToolDictionary } from './types';

export default {
  "pages": {
    "seo-score": {
      "title": "YouTube SEO Checker",
      "description": "Check the SEO of a published YouTube video and see which parts of its title, description and tags to improve.",
      "guide": "Paste a public video link and select Analyze video. Open the checklist and start with the failed checks that carry the most weight.",
      "faq": [
        [
          "What does the SEO score mean?",
          "It is a YTubViral score out of 100 based on signals we can check in public video data. YouTube search position also depends on the viewer and the search query."
        ],
        [
          "Can I check tags?",
          "The checklist shows whether the video has tags and whether they match terms in the title. Use it to review tags that are relevant to the video."
        ]
      ]
    },
    "youtube-money-calculator": {
      "title": "YouTube Money Calculator",
      "description": "Estimate monthly and yearly YouTube ad earnings in USD using your monthly views and your channel’s niche.",
      "guide": "Enter your monthly views from YouTube Studio and select your niche. The calculator multiplies views divided by 1,000 by both ends of the assumed RPM range.",
      "faq": [
        [
          "How much does YouTube pay per 1,000 views?",
          "There is no fixed rate. This tool uses indicative ad RPM ranges by niche. Audience location, video format and monetization can change the outcome."
        ],
        [
          "How should I read the yearly estimate?",
          "It multiplies the monthly estimate by 12, assuming steady views and RPM. The range covers ads for monetized videos and excludes sponsorships and affiliate income."
        ]
      ]
    },
    "youtube-title-ideas": {
      "title": "YouTube Title Ideas by Niche",
      "description": "Find YouTube video title ideas by niche and adapt examples for your next video.",
      "guide": "Pick a niche, compare the examples, and replace the broad subject with the specific result or question your video covers.",
      "faq": [
        [
          "How do I choose a title?",
          "Pick the angle that matches your video. Put the subject early and keep any promise concrete enough to deliver in the video."
        ],
        [
          "Are these personalized titles?",
          "They are examples for brainstorming. Adapt the details to your own video and use a number only if the video delivers that many items."
        ]
      ]
    },
    "engagement-rate-calculator": {
      "title": "YouTube Engagement Rate Calculator",
      "description": "Calculate YouTube engagement from views, likes and comments. Compare videos using the same formula.",
      "guide": "Enter all three counts for the same video and reporting period. The rate is (likes + comments) ÷ views × 100.",
      "faq": [
        [
          "What does a 4% engagement rate mean?",
          "It means four counted interactions per 100 views. One person can both like and comment, so the rate does not track unique people."
        ],
        [
          "What should I compare?",
          "Start with videos from the same channel and format at similar publication ages. The levels shown by the calculator are indicative."
        ]
      ]
    },
    "ctr-calculator": {
      "title": "YouTube CTR Calculator",
      "description": "Calculate your YouTube impression click-through rate from impressions and views from impressions.",
      "guide": "In YouTube Studio, take impressions and the views they generated for the same reporting period. Divide those views by impressions and multiply by 100.",
      "faq": [
        [
          "Can I use total views as clicks?",
          "Use only views from counted impressions. Total views can include traffic from external links and other sources."
        ],
        [
          "What does a change of one point mean?",
          "At the same impression count, one percentage point means one additional click per 100 impressions. Compare similar traffic sources before drawing conclusions."
        ]
      ]
    },
    "title-analyzer": {
      "title": "YouTube Title Analyzer",
      "description": "Check a draft YouTube title before publishing and preview where it may be cut off.",
      "guide": "Paste or type your title. Review the score and the individual checks, then read the preview at a narrow width.",
      "faq": [
        [
          "Does the score predict CTR?",
          "It is an editorial checklist. Use it to compare drafts and verify the actual CTR in YouTube Studio after publishing."
        ]
      ]
    },
    "thumbnail-preview": {
      "title": "YouTube Thumbnail Preview",
      "description": "Preview a YouTube thumbnail at two sizes to check whether the main subject and text are still clear.",
      "guide": "Choose a local image, then compare the compact and large previews. Check the contrast and remove text that becomes hard to read.",
      "faq": [
        [
          "Can I compare my thumbnail with search results?",
          "The browser preview is free. Comparison with live results requires signing in and a Pro plan."
        ]
      ]
    },
    "best-time": {
      "title": "Best Time to Post on YouTube",
      "description": "Learn how to choose a posting time using your YouTube channel’s audience and past video results.",
      "guide": "In YouTube Studio, open Analytics and look for when your viewers are on YouTube. Pick a slot to test, then compare similar uploads over the same period after publication.",
      "faq": [
        [
          "How do I get a personalized schedule?",
          "Open the channel tool, sign in and connect your YouTube channel. The heatmap uses past video data. Check how many videos fall in each time slot before drawing conclusions."
        ]
      ]
    },
    "trends": {
      "title": "YouTube Trends by Country",
      "description": "Explore popular YouTube videos by country and find topics to research for your channel.",
      "guide": "Choose a region and compare titles, topics and views per hour. Look for an angle you can cover from your own experience.",
      "faq": [
        [
          "What does views per hour mean?",
          "It is total views divided by estimated hours since publishing. It describes the average pace so far and does not measure current hourly growth."
        ]
      ]
    },
    "embed": {
      "title": "Free YouTube SEO Widget",
      "description": "Embed the YouTube SEO checker on your website using an HTML snippet.",
      "guide": "Copy the HTML into a page or an HTML block in your site editor. Check the frame on mobile and desktop after publishing.",
      "faq": [
        [
          "Do visitors need an account?",
          "Visitors can paste a public video link to get an SEO score in the widget and open the full checklist on YTubViral."
        ]
      ]
    },
    "generate": {
      "title": "YouTube Tag Generator with AI",
      "description": "Generate draft tags in the YTubViral Chrome extension, or draft titles and descriptions in the web generator.",
      "guide": "Install the extension, sign in and open its creator tools on YouTube. Describe your video and keep the suggested tags that match the topic. Use the web generator for titles and descriptions.",
      "faq": [
        [
          "Can I try the generator for free?",
          "A free account gives you a limited quota. Review the generated tags before using them in YouTube Studio."
        ]
      ]
    }
  },
  "ui": {
    "install": "Install the Chrome extension",
    "faq": "Frequently asked questions",
    "views": "Views",
    "monthlyViews": "Monthly views",
    "niche": "Channel niche",
    "monthly": "Estimated monthly earnings",
    "yearly": "Estimated yearly earnings",
    "impressions": "Impressions",
    "clicks": "Clicks from impressions",
    "likes": "Likes",
    "comments": "Comments",
    "engagement": "Engagement rate",
    "low": "Low",
    "average": "Average",
    "good": "Good",
    "excellent": "Excellent",
    "exceptional": "Exceptional",
    "poor": "Poor",
    "needsWork": "Needs work",
    "checkCount": "checks",
    "weight": "Weight",
    "aiTip": "AI tip",
    "thumbnailAi": "AI thumbnail analysis",
    "invalidUrl": "Enter a valid YouTube link.",
    "videoMissing": "Video not found. Check the link.",
    "networkError": "Connection error. Try again.",
    "shareScore": "Share my score",
    "pickNiche": "Choose a niche",
    "copy": "Copy code",
    "copied": "Copied",
    "titleInput": "Type your video title",
    "characters": "characters",
    "searchPreview": "Search preview",
    "chooseImage": "Choose an image",
    "compact": "Compact",
    "large": "Large",
    "openTool": "Open the tool",
    "trendRegion": "Region",
    "trendEmpty": "No videos available.",
    "trendLoading": "Loading videos…",
    "finance": "Finance and investing",
    "business": "Business and marketing",
    "tech": "Tech and software",
    "education": "Education and tutorials",
    "health": "Health and fitness",
    "travel": "Travel",
    "food": "Food and cooking",
    "gaming": "Gaming",
    "entertainment": "Entertainment and vlogs",
    "music": "Music",
    "other": "Other"
  }
} satisfies ToolDictionary;
