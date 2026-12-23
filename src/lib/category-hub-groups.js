/* Which free picks a category page leads with, grouped by the job they do.
   Built by hand from the entries' own facts; everything printed about a pick
   comes from the entry named in `vs` (lib/category-hub.js). A pick is
   [name in that entry's `alternatives`, slug of the paid app it is compared
   with]. At most six groups a page, each pick once per page, `vs` an app of
   the same category. `leftOut` names tools from the entries'
   `rejectedAlternatives` the same way, at most eight, and only ones whose
   reason carries its own `checkedOn`. `noun` completes "Free and open-source
   ...". */
export const HUB_GROUPS = {
  'analytics': {
    noun: 'analytics tools',
    groups: [
      ['Website traffic', [
        ['Umami', 'plausible'],
        ['Plausible Community Edition', 'fathom-analytics'],
        ['GoatCounter', 'plausible'],
        ['Rybbit', 'plausible'],
      ]],
      ['Product usage', [
        ['PostHog', 'mixpanel'],
        ['OpenPanel', 'amplitude'],
        ['Mixpanel Free', 'heap'],
      ]],
      ['Session replay and heatmaps', [
        ['OpenReplay', 'mouseflow'],
        ['Microsoft Clarity', 'mouseflow'],
      ]],
      ['Short links with click counts', [
        ['Dub', 'bitly'],
        ['Shlink', 'bitly'],
        ['Sink', 'bitly'],
        ['Short.io', 'bitly'],
      ]],
    ],
  },
  'notes-knowledge': {
    noun: 'note taking apps',
    groups: [
      ['Everyday notes', [
        ['Joplin', 'evernote'],
        ['Notesnook', 'evernote'],
        ['Obsidian', 'bear-pro'],
        ['FSNotes', 'bear-pro'],
        ['Memos', 'supernotes'],
      ]],
      ['Pages and databases', [
        ['AFFiNE', 'notion'],
        ['AppFlowy', 'notion'],
        ['Anytype', 'capacities'],
      ]],
      ['Linked notes and outlines', [
        ['Logseq', 'roam-research'],
        ['SiYuan', 'tana'],
        ['Trilium Notes', 'capacities'],
      ]],
      ['Team wikis', [
        ['BookStack', 'nuclino'],
        ['Docmost', 'slite'],
        ['Wiki.js', 'slite'],
      ]],
      ['Asking your notes questions', [
        ['Open Notebook', 'saner-ai'],
        ['Atomic', 'saner-ai'],
      ]],
      ['Writing a book', [
        ['novelWriter', 'scrivener'],
        ['Manuskript', 'scrivener'],
        ['Kindling', 'scrivener'],
      ]],
    ],
  },
  'scheduling': {
    noun: 'scheduling software',
    groups: [
      ['Booking links for meetings', [
        ['Cal.com Free', 'youcanbookme'],
        ['zcal Free', 'calendly'],
        ['Google Calendar appointment schedules', 'calendly'],
        ['TidyCal Free', 'calendly'],
        ['Koalendar Free', 'calendly'],
        ['Calendly Free', 'tidycal'],
        ['YouCanBookMe Free', 'zencal'],
        ['NeetoCal Free', 'setmore'],
      ]],
      ['Appointments for a service business', [
        ['Easy!Appointments', 'zoho-bookings'],
        ['Square Appointments Free', 'acuity-scheduling'],
        ['Setmore Free', 'acuity-scheduling'],
        ['Zoho Bookings Free', 'youcanbookme'],
        ['Odoo Appointments One App Free', 'setmore'],
      ]],
      ['Polls to find a date', [
        ['Rallly', 'doodle'],
        ['Nextcloud Polls', 'doodle'],
      ]],
    ],
    leftOut: [
      ['Picktime Free', 'setmore'],
      ['Reservio Free', 'acuity-scheduling'],
    ],
  },
  'meeting-notes': {
    noun: 'AI meeting note takers',
    groups: [
      ['Notes on your own computer', [
        ['Meetily', 'granola'],
        ['Muesli', 'granola'],
        ['Meeting Transcriber', 'sembly-ai'],
        ['OpenWhispr', 'granola'],
        ['Anarlog', 'jamie'],
      ]],
      ['Notes on your own server', [
        ['Speakr', 'fireflies-ai'],
      ]],
      ['Text and summaries from recordings you already have', [
        ['Vibe', 'notta'],
      ]],
    ],
  },
  'video-conferencing': {
    noun: 'video conferencing software',
    groups: [
      ['Video meetings', [
        ['Google Meet', 'zoom-pro'],
        ['Jitsi Meet', 'microsoft-teams-essentials'],
        ['MiroTalk SFU', 'zoom-pro'],
        ['Nextcloud Talk', 'webex-meet'],
        ['BigBlueButton', 'crowdcast'],
      ]],
      ['Team chat and office suites with calls', [
        ['Element', 'microsoft-teams-essentials'],
        ['Zulip', 'microsoft-teams-essentials'],
        ['Group-Office', 'google-workspace-business-starter'],
      ]],
    ],
  },
  'newsletter': {
    noun: 'email marketing software',
    groups: [
      ['Newsletters from a hosted account', [
        ['Brevo Free', 'mailchimp'],
        ['Sender Free', 'mailerlite'],
        ['EmailOctopus Free', 'campaign-monitor'],
        ['Kit Free', 'constant-contact'],
        ['beehiiv Free', 'substack'],
      ]],
      ['Newsletters from your own server', [
        ['Ghost', 'substack'],
        ['listmonk', 'emailoctopus'],
        ['Keila', 'campaign-monitor'],
        ['phpList', 'campaign-monitor'],
        ['WriteFreely', 'substack'],
      ]],
      ['Automated campaigns', [
        ['Mautic', 'activecampaign'],
        ['Notifuse', 'brevo'],
      ]],
      ['Emails triggered by your product', [
        ['Plunk', 'loops'],
        ['Dittofeed', 'bento'],
        ['Loops Free', 'mailcoach-cloud'],
      ]],
      ['WordPress and WooCommerce', [
        ['MailPoet Starter', 'klaviyo'],
      ]],
    ],
    leftOut: [
      ['MailerLite Free', 'mailerlite'],
    ],
  },
  'forms': {
    noun: 'form builders',
    groups: [
      ['Contact and signup forms', [
        ['Tally', 'typeform'],
        ['OpnForm', 'jotform'],
        ['HeyForm', 'fillout'],
        ['Nextcloud Forms', 'surveymonkey'],
      ]],
      ['Surveys', [
        ['Google Forms', 'surveymonkey'],
        ['LimeSurvey', 'surveymonkey'],
        ['Formbricks', 'surveymonkey'],
      ]],
      ['Quizzes and calculators', [
        ['Typebot', 'involve-me'],
        ['Forminator', 'outgrow'],
      ]],
    ],
    leftOut: [
      ['Microsoft Forms', 'surveymonkey'],
      ['SurveyJS', 'typeform'],
      ['OhMyForm', 'typeform'],
      ['TellForm', 'youform'],
    ],
  },
  'automation': {
    noun: 'workflow automation software',
    groups: [
      ['Connecting apps', [
        ['Activepieces Community Edition', 'zapier'],
        ['n8n Community Edition', 'make'],
      ]],
      ['Scripts and scheduled jobs', [
        ['Windmill Community Edition', 'n8n-cloud'],
        ['Kestra Community Edition', 'n8n-cloud'],
      ]],
      ['AI agents and AI steps', [
        ['Dify Community Edition', 'gumloop'],
        ['Langflow', 'relevance-ai'],
      ]],
      ['Smart home and personal triggers', [
        ['Home Assistant', 'ifttt'],
        ['Node-RED', 'ifttt'],
        ['Huginn', 'ifttt'],
      ]],
    ],
    leftOut: [
      ['Flowise', 'gumloop'],
      ['AutoGen', 'aldena'],
    ],
  },
  'project-management': {
    noun: 'project management software',
    groups: [
      ['Boards and cards', [
        ['Wekan', 'trello'],
        ['Kanboard', 'trello'],
        ['Kaneo', 'monday-com'],
      ]],
      ['Projects, plans and milestones', [
        ['OpenProject', 'asana'],
        ['Leantime', 'basecamp'],
        ['Worklenz', 'clickup'],
        ['Vikunja', 'clickup'],
        ['ONLYOFFICE Groups', 'basecamp'],
      ]],
      ['Software teams', [
        ['Plane', 'jira'],
        ['Taiga', 'jira'],
        ['YouTrack', 'jira'],
        ['Redmine', 'shortcut'],
      ]],
      ['Tables instead of spreadsheets', [
        ['Teable', 'smartsheet'],
        ['Grist', 'smartsheet'],
        ['Baserow', 'smartsheet'],
      ]],
    ],
    leftOut: [
      ['Focalboard', 'trello'],
      ['PLANKA', 'meistertask'],
    ],
  },
  'security': {
    noun: 'password managers and VPNs',
    groups: [
      ['Password managers, no server needed', [
        ['Bitwarden Free', 'nordpass'],
        ['Proton Pass Free', 'keeper-password-manager'],
        ['KeePassXC', 'bitwarden'],
        ['AliasVault', 'roboform'],
        ['Apple Passwords', '1password'],
        ['DuckDuckGo Browser', 'proton-pass-plus'],
      ]],
      ['Password managers on your own server', [
        ['Vaultwarden', 'bitwarden'],
        ['Passbolt Community Edition', '1password'],
        ['Psono Community Edition', '1password'],
      ]],
      ['VPNs of your own', [
        ['AmneziaVPN', 'nordvpn'],
        ['wg-easy', 'nordvpn'],
        ['NetBird', 'nordvpn'],
        ['Tailscale Personal', 'nordvpn'],
      ]],
    ],
    leftOut: [
      ['Windscribe Free', 'mullvad'],
      ['TunnelBear Free', 'mullvad'],
    ],
  },
  'seo-marketing': {
    noun: 'SEO tools',
    groups: [
      ['Crawling and auditing a site', [
        ['SiteOne Crawler', 'screaming-frog-seo-spider'],
        ['FreeCrawl', 'sitebulb'],
        ['SEOnaut', 'sitebulb'],
        ['LibreCrawl', 'screaming-frog-seo-spider'],
        ['Crawly', 'lumar'],
      ]],
      ['Tracking rankings', [
        ['Google Search Console', 'accuranker'],
        ['SerpBear', 'mangools'],
        ['SEO Panel', 'accuranker'],
      ]],
      ['Audits, rankings and keywords together', [
        ['OpenSEO', 'se-ranking'],
        ['CrawlSEO', 'moz-pro'],
        ['Seobility Basic', 'ubersuggest'],
      ]],
    ],
    leftOut: [
      ['Serposcope', 'accuranker'],
      ['Yoast SEO Free', 'yoast-seo-premium'],
    ],
  },
};
