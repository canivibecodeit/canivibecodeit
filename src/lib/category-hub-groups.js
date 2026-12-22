/* Which free picks a category page leads with, grouped by the job they do.
   Built by hand from the entries' own facts; everything printed about a pick
   comes from the entry named in `vs` (lib/category-hub.js). A pick is
   [name in that entry's `alternatives`, slug of the paid app it is compared
   with]. At most six groups a page, each pick once per page, `vs` an app of
   the same category. `leftOut` names tools from the entries'
   `rejectedAlternatives` the same way, at most eight. `noun` completes "Free
   and open-source ...". */
export const HUB_GROUPS = {
  'analytics': {
    noun: 'analytics tools',
    groups: [
      ['Website traffic', [
        ['Umami', 'plausible'],
        ['Plausible Community Edition', 'fathom-analytics'],
        ['Rybbit', 'plausible'],
      ]],
      ['Product usage', [
        ['PostHog', 'mixpanel'],
        ['OpenPanel', 'amplitude'],
        ['Mixpanel Free', 'heap'],
        ['Amplitude Free', 'posthog'],
        ['Statsig Developer', 'posthog'],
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
    leftOut: [
      ['Matomo', 'crazy-egg'],
      ['MRR.io Free', 'baremetrics'],
      ['ProfitWell Metrics', 'baremetrics'],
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
        ['Khoj', 'saner-ai'],
        ['Open Notebook', 'saner-ai'],
        ['Atomic', 'saner-ai'],
      ]],
      ['Writing a book', [
        ['novelWriter', 'scrivener'],
        ['Manuskript', 'scrivener'],
        ['Kindling', 'scrivener'],
      ]],
    ],
    leftOut: [
      ['Story Architect', 'scrivener'],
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
        ['NeetoCal Free', 'cal-com-teams'],
      ]],
      ['Appointments for a service business', [
        ['Easy!Appointments', 'zoho-bookings'],
        ['Setmore Free', 'acuity-scheduling'],
        ['Square Appointments Free', 'acuity-scheduling'],
        ['Appointy Free', 'simplybook-me'],
        ['Zoho Bookings Free', 'youcanbookme'],
        ['Odoo Appointments One App Free', 'setmore'],
      ]],
      ['Polls to find a date', [
        ['Rallly', 'doodle'],
        ['Nextcloud Polls', 'doodle'],
      ]],
    ],
    leftOut: [
      ['Cal.diy', 'calendly'],
      ['Picktime Free', 'setmore'],
      ['Reservio Free', 'acuity-scheduling'],
      ['HubSpot Meeting Scheduler', 'lemcal'],
      ['Apple Calendar', 'vimcal'],
    ],
  },
  'video-conferencing': {
    noun: 'video conferencing software',
    groups: [
      ['Video meetings', [
        ['Jitsi Meet', 'microsoft-teams-essentials'],
        ['MiroTalk SFU', 'zoom-pro'],
        ['Nextcloud Talk', 'webex-meet'],
      ]],
      ['Team chat and office suites with calls', [
        ['Element', 'microsoft-teams-essentials'],
        ['Zulip', 'microsoft-teams-essentials'],
        ['Group-Office', 'google-workspace-business-starter'],
      ]],
    ],
    leftOut: [
      ['Mattermost Entry', 'microsoft-teams-essentials'],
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
      ['SendPortal', 'campaign-monitor'],
      ['Mailchimp Free', 'mailchimp'],
      ['MailerLite Free', 'mailerlite'],
      ['Substack', 'beehiiv'],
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
      ['Budibase', 'jotform'],
      ['Baserow', 'tally'],
      ['NocoDB', 'fillout'],
      ['Grist', 'fillout'],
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
        ['Automatisch', 'integrately'],
      ]],
      ['Scripts and scheduled jobs', [
        ['Windmill Community Edition', 'pipedream'],
        ['Kestra Community Edition', 'pipedream'],
      ]],
      ['AI agents and AI steps', [
        ['Dify Community Edition', 'gumloop'],
        ['Langflow', 'relevance-ai'],
      ]],
      ['Moving data between business systems', [
        ['Apache NiFi', 'workato'],
        ['OpenFn', 'tray-io'],
      ]],
      ['Smart home and personal triggers', [
        ['Home Assistant', 'ifttt'],
        ['Node-RED', 'ifttt'],
        ['Huginn', 'ifttt'],
      ]],
    ],
    leftOut: [
      ['Flowise', 'gumloop'],
      ['OpenRPA', 'robomotion'],
      ['CrewAI', 'aldena'],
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
      ]],
      ['Software teams', [
        ['Plane', 'jira'],
        ['Taiga', 'jira'],
        ['YouTrack', 'jira'],
        ['Redmine', 'shortcut'],
      ]],
      ['Projects with documents and chat', [
        ['Huly', 'basecamp'],
        ['ONLYOFFICE Groups', 'basecamp'],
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
      ['NocoDB', 'smartsheet'],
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
      ['Padloc', '1password'],
      ['Proton VPN Free', 'mullvad'],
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
        ['Screaming Frog SEO Spider Free', 'screaming-frog-seo-spider'],
      ]],
      ['Tracking rankings', [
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
      ['SEO PowerSuite Free', 'accuranker'],
      ['Serposcope', 'accuranker'],
      ['SerpTrail', 'accuranker'],
      ['RustySEO', 'sitebulb'],
      ['Yoast SEO Free', 'yoast-seo-premium'],
      ['GEO/AEO Tracker', 'profound'],
      ['OneGlanse', 'profound'],
    ],
  },
};
