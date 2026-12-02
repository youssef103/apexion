import type {
  WidgetCategory,
  WidgetConfig,
  WidgetDefinition,
  WidgetThemeName,
  WidgetType,
} from "./types";

/** The visualization types a report widget can use. */
export type WIDGET_TYPES =
  | "numeric"
  | "bar"
  | "line"
  | "donut"
  | "table"
  | "text"
  | "image"
  | "funnel"
  | "gauge";

export type WidgetTypeOption = {
  type: WidgetType;
  label: string;
};

export const WIDGET_TYPE_OPTIONS: readonly WidgetTypeOption[] = [
  { type: "numeric", label: "Number" },
  { type: "bar", label: "Bar chart" },
  { type: "line", label: "Line chart" },
  { type: "donut", label: "Donut chart" },
  { type: "table", label: "Table" },
  { type: "text", label: "Text" },
  { type: "image", label: "Image" },
  { type: "funnel", label: "Funnel" },
  { type: "gauge", label: "Gauge" },
];

export type ThemeOption = {
  name: WidgetThemeName;
  label: string;
  color: string;
};

/** Nine editor colors; "none" leaves the card on the default tokens. */
export const THEME_OPTIONS: readonly ThemeOption[] = [
  { name: "none", label: "None", color: "var(--muted)" },
  { name: "blue", label: "Blue", color: "var(--chart-1)" },
  { name: "green", label: "Green", color: "var(--chart-2)" },
  { name: "purple", label: "Purple", color: "var(--chart-3)" },
  { name: "pink", label: "Pink", color: "var(--chart-4)" },
  { name: "orange", label: "Orange", color: "var(--chart-5)" },
  { name: "yellow", label: "Yellow", color: "var(--warning)" },
  { name: "lightBlue", label: "Light blue", color: "var(--series-2)" },
  { name: "custom", label: "Custom", color: "var(--primary)" },
];

type Seed = readonly [string, string, string, WidgetType, true?];

const general: readonly Seed[] = [
  [
    "general.total-contacts",
    "Total contacts",
    "All contacts in the workspace",
    "numeric",
    true,
  ],
  [
    "general.total-opportunities",
    "Total opportunities",
    "All opportunities in the workspace",
    "numeric",
    true,
  ],
  [
    "general.total-appointments",
    "Appointment count",
    "All booked appointments",
    "numeric",
    true,
  ],
  [
    "general.total-conversations",
    "Total conversations",
    "All conversations in the inbox",
    "numeric",
    true,
  ],
  [
    "general.total-funnel-views",
    "Total funnel views",
    "Views across every funnel",
    "numeric",
  ],
  [
    "general.total-website-views",
    "Total website views",
    "Views across every website",
    "numeric",
  ],
  [
    "general.contact-growth",
    "Contact growth",
    "New contacts over time",
    "line",
  ],
  [
    "general.revenue-trend",
    "Revenue trend",
    "Opportunity value over time",
    "line",
  ],
  [
    "general.open-opportunities",
    "Open opportunities",
    "Opportunities currently open",
    "numeric",
  ],
  [
    "general.tasks-due",
    "Tasks due today",
    "Tasks that need attention today",
    "numeric",
  ],
  [
    "general.overview",
    "Overview summary",
    "Key workspace numbers at a glance",
    "text",
  ],
  ["general.logo", "Workspace logo", "A branded image for the report", "image"],
  [
    "general.conversion-funnel",
    "Conversion funnel",
    "From visitor to customer",
    "funnel",
  ],
  [
    "general.activity",
    "Recent activity",
    "The latest workspace records",
    "table",
  ],
  ["general.goal", "Goal progress", "Progress toward a target", "gauge"],
];

const contacts: readonly Seed[] = [
  [
    "contacts.count",
    "Contacts count",
    "All contacts in the workspace",
    "numeric",
    true,
  ],
  [
    "contacts.new-contacts",
    "New contacts",
    "Contacts created in the period",
    "numeric",
    true,
  ],
  [
    "contacts.by-source",
    "Contacts by source",
    "Where contacts came from",
    "donut",
    true,
  ],
  [
    "contacts.recent",
    "Recent contacts",
    "The latest contacts and their source",
    "table",
    true,
  ],
  [
    "contacts.by-type",
    "Contacts by type",
    "Split of leads and customers",
    "donut",
  ],
  ["contacts.by-tag", "Contacts by tag", "The most used contact tags", "bar"],
  [
    "contacts.by-company",
    "Contacts by company",
    "Contacts grouped by company",
    "bar",
  ],
  [
    "contacts.by-timezone",
    "Contacts by time zone",
    "Where contacts are located",
    "donut",
  ],
  ["contacts.growth", "Contact growth", "New contacts over time", "line"],
  [
    "contacts.with-email",
    "Contacts with email",
    "Contacts that have an email address",
    "numeric",
  ],
  ["contacts.owners", "Contacts by owner", "Contacts grouped by owner", "bar"],
  [
    "contacts.leads-vs-customers",
    "Leads vs customers",
    "Share of contact types",
    "donut",
  ],
  [
    "contacts.custom-values",
    "Custom field summary",
    "Values stored in custom fields",
    "table",
  ],
  [
    "contacts.unassigned",
    "Unassigned contacts",
    "Contacts without an owner",
    "numeric",
  ],
  [
    "contacts.dnd",
    "Contact restrictions",
    "Contacts with do-not-disturb switches",
    "numeric",
  ],
  [
    "contacts.birthdays",
    "Upcoming birthdays",
    "Contacts with a birthday on file",
    "table",
  ],
  [
    "contacts.details",
    "Contact details",
    "A searchable contact table",
    "table",
  ],
];

const appointments: readonly Seed[] = [
  [
    "appointments.count",
    "Appointment count",
    "All booked appointments",
    "numeric",
    true,
  ],
  [
    "appointments.by-type",
    "Appointments by type",
    "Bookings split by appointment type",
    "donut",
    true,
  ],
  [
    "appointments.upcoming",
    "Upcoming appointments",
    "Appointments booked from now on",
    "table",
    true,
  ],
  [
    "appointments.by-status",
    "Appointments by status",
    "Confirmed, pending and cancelled",
    "donut",
  ],
  [
    "appointments.by-meeting-type",
    "Meeting type breakdown",
    "Remote versus in-place",
    "donut",
  ],
  [
    "appointments.over-time",
    "Appointments over time",
    "Bookings by day",
    "line",
  ],
  ["appointments.today", "Appointments today", "What is booked today", "table"],
  [
    "appointments.this-week",
    "Appointments this week",
    "This week's bookings",
    "table",
  ],
  [
    "appointments.by-day",
    "Bookings by day of week",
    "The busiest days of the week",
    "bar",
  ],
  [
    "appointments.by-month",
    "Bookings by month",
    "Seasonal booking trend",
    "bar",
  ],
  [
    "appointments.by-owner",
    "Appointments by owner",
    "Bookings grouped by owner",
    "bar",
  ],
  [
    "appointments.confirmed",
    "Confirmed appointments",
    "Bookings that are confirmed",
    "numeric",
  ],
  [
    "appointments.pending",
    "Pending appointments",
    "Bookings awaiting confirmation",
    "numeric",
  ],
  [
    "appointments.cancelled",
    "Cancelled appointments",
    "Bookings that were cancelled",
    "numeric",
  ],
  [
    "appointments.bookings-vs-cancellations",
    "Bookings vs cancellations",
    "Confirmed against cancelled",
    "bar",
  ],
  [
    "appointments.cancellation-rate",
    "Cancellation rate",
    "Share of bookings cancelled",
    "gauge",
  ],
  [
    "appointments.no-show-rate",
    "No-show rate",
    "Share of bookings not attended",
    "gauge",
  ],
  [
    "appointments.average-duration",
    "Average duration",
    "Mean length of a booking",
    "numeric",
  ],
  [
    "appointments.total-hours",
    "Booked hours",
    "Hours booked in the period",
    "numeric",
  ],
  [
    "appointments.conversion",
    "Booking conversion",
    "Visitors who went on to book",
    "gauge",
  ],
  [
    "appointments.first-time",
    "First-time bookings",
    "Bookings from new visitors",
    "numeric",
  ],
  [
    "appointments.returning",
    "Returning bookings",
    "Bookings from known visitors",
    "numeric",
  ],
  [
    "appointments.by-source",
    "Appointments by source",
    "Where bookings started",
    "bar",
  ],
  [
    "appointments.by-location",
    "Appointments by location",
    "Bookings grouped by location",
    "bar",
  ],
  [
    "appointments.by-visitor",
    "Top visitors",
    "Visitors with the most bookings",
    "table",
  ],
  [
    "appointments.new-visitors",
    "New booked visitors",
    "First bookings per visitor",
    "numeric",
  ],
  [
    "appointments.lead-time",
    "Booking lead time",
    "Days between booking and start",
    "numeric",
  ],
  [
    "appointments.revenue",
    "Appointment revenue",
    "Value attributed to bookings",
    "numeric",
  ],
  [
    "appointments.utilization",
    "Schedule utilization",
    "Share of open slots booked",
    "gauge",
  ],
  [
    "appointments.calendar",
    "Calendar view",
    "Bookings in a calendar layout",
    "table",
  ],
  ["appointments.agenda", "Daily agenda", "Today's schedule in order", "table"],
  [
    "appointments.notes",
    "Appointment notes",
    "Bookings with notes attached",
    "table",
  ],
  [
    "appointments.google-events",
    "Google Calendar events",
    "Bookings synced to Google",
    "numeric",
  ],
  [
    "appointments.meet-links",
    "Google Meet links",
    "Bookings with a Meet link",
    "numeric",
  ],
  [
    "appointments.follow-ups",
    "Follow-up tasks",
    "Tasks linked to appointments",
    "numeric",
  ],
  [
    "appointments.funnel",
    "Booking funnel",
    "From visit to confirmed booking",
    "funnel",
  ],
  [
    "appointments.details",
    "Appointment details",
    "The full booking table",
    "table",
  ],
];

const opportunities: readonly Seed[] = [
  [
    "opportunities.open-count",
    "Opened opportunities",
    "Opportunities currently open",
    "numeric",
    true,
  ],
  [
    "opportunities.pipeline-value",
    "Pipeline value",
    "Sum of open opportunity amounts",
    "numeric",
    true,
  ],
  [
    "opportunities.by-stage",
    "Opportunities by stage",
    "Deals grouped by pipeline stage",
    "bar",
    true,
  ],
  [
    "opportunities.won-value",
    "Won value",
    "Sum of won opportunity amounts",
    "numeric",
  ],
  [
    "opportunities.by-status",
    "Opportunities by status",
    "Open, won, lost and abandoned",
    "donut",
  ],
  [
    "opportunities.over-time",
    "Opportunities over time",
    "Deals created over time",
    "line",
  ],
  [
    "opportunities.average-size",
    "Average deal size",
    "Mean value of an opportunity",
    "numeric",
  ],
  ["opportunities.win-rate", "Win rate", "Share of opportunities won", "gauge"],
  [
    "opportunities.lost-value",
    "Lost value",
    "Value of lost opportunities",
    "numeric",
  ],
  [
    "opportunities.by-source",
    "Opportunities by source",
    "Deals grouped by source",
    "bar",
  ],
  [
    "opportunities.by-company",
    "Opportunities by company",
    "Deals grouped by company",
    "table",
  ],
  [
    "opportunities.by-owner",
    "Opportunities by owner",
    "Deals grouped by owner",
    "bar",
  ],
  [
    "opportunities.forecast",
    "Sales forecast",
    "Expected value by close date",
    "bar",
  ],
  [
    "opportunities.close-date",
    "Expected close dates",
    "Deals with a close date",
    "table",
  ],
  [
    "opportunities.stalled",
    "Stalled deals",
    "Open deals without recent movement",
    "numeric",
  ],
  [
    "opportunities.conversion",
    "Opportunity conversion",
    "Deals won out of all deals",
    "funnel",
  ],
  [
    "opportunities.details",
    "Opportunity details",
    "The full opportunity table",
    "table",
  ],
];

const visitorData: readonly Seed[] = [
  [
    "visitors.by-device",
    "Visitors by device",
    "Device split of widget visitors",
    "donut",
    true,
  ],
  [
    "visitors.by-browser",
    "Visitors by browser",
    "Browser split of widget visitors",
    "donut",
    true,
  ],
  [
    "visitors.by-country",
    "Visitors by country",
    "Where visitors are located",
    "bar",
  ],
  [
    "visitors.by-language",
    "Visitors by language",
    "Browser languages of visitors",
    "bar",
  ],
  [
    "visitors.by-timezone",
    "Visitors by time zone",
    "Time zones of visitors",
    "bar",
  ],
  ["visitors.pages", "Top pages visited", "Pages visitors came from", "table"],
  ["visitors.referrers", "Top referrers", "Sites that sent visitors", "table"],
  [
    "visitors.visit-count",
    "Visit count",
    "Repeat visits per visitor",
    "numeric",
  ],
  [
    "visitors.new-vs-returning",
    "New vs returning",
    "Share of repeat visitors",
    "donut",
  ],
  [
    "visitors.activity",
    "Visitor activity",
    "Visitors by last seen date",
    "line",
  ],
  ["visitors.trends", "Visitor trends", "Visitors over time", "line"],
  [
    "visitors.session-details",
    "Visitor sessions",
    "Session details table",
    "table",
  ],
  ["visitors.summary", "Visitor summary", "Key visitor numbers", "text"],
];

const emails: readonly Seed[] = [
  [
    "emails.addresses",
    "Email addresses",
    "Contact email addresses on file",
    "numeric",
    true,
  ],
  [
    "emails.contacts-with-email",
    "Contacts with email",
    "Contacts that have an email address",
    "numeric",
  ],
  ["emails.sent", "Emails sent", "Messages sent through campaigns", "numeric"],
  ["emails.opened", "Emails opened", "Opens across campaigns", "numeric"],
  [
    "emails.clicked",
    "Emails clicked",
    "Link clicks across campaigns",
    "numeric",
  ],
  ["emails.open-rate", "Open rate", "Share of emails opened", "gauge"],
  ["emails.click-rate", "Click rate", "Share of emails clicked", "gauge"],
  ["emails.unsubscribes", "Unsubscribes", "Contacts who opted out", "numeric"],
  ["emails.campaigns", "Email campaigns", "Campaign performance", "table"],
  [
    "emails.top-contacts",
    "Top email contacts",
    "Contacts with the most emails",
    "table",
  ],
  ["emails.activity", "Email activity", "Email events over time", "line"],
];

const sms: readonly Seed[] = [
  [
    "sms.contacts-with-phone",
    "Contacts with a phone",
    "Contacts reachable by SMS",
    "numeric",
  ],
  ["sms.sent", "SMS sent", "Messages sent", "numeric"],
  ["sms.delivered", "SMS delivered", "Messages delivered", "numeric"],
  ["sms.opt-outs", "SMS opt-outs", "Contacts who opted out", "numeric"],
  ["sms.conversations", "SMS conversations", "Conversations on SMS", "numeric"],
];

const calls: readonly Seed[] = [
  [
    "calls.contact-phones",
    "Contacts with a phone",
    "Contacts reachable by phone",
    "numeric",
  ],
  ["calls.made", "Calls made", "Outbound calls", "numeric"],
  ["calls.answered", "Calls answered", "Answered calls", "numeric"],
  ["calls.missed", "Missed calls", "Calls that were not answered", "numeric"],
  ["calls.duration", "Call duration", "Total call minutes", "numeric"],
  [
    "calls.average-duration",
    "Average call duration",
    "Mean length of a call",
    "numeric",
  ],
  ["calls.voicemails", "Voicemails", "Voicemails received", "numeric"],
  ["calls.recordings", "Call recordings", "Calls with a recording", "numeric"],
  ["calls.outcomes", "Call outcomes", "Calls grouped by outcome", "donut"],
  ["calls.over-time", "Calls over time", "Call volume by day", "line"],
  ["calls.top-callers", "Top callers", "People who call most", "table"],
  ["calls.ai-calls", "AI calls", "Calls handled by Voice AI", "numeric"],
  ["calls.summary", "Call summary", "Key call numbers", "text"],
];

const conversations: readonly Seed[] = [
  [
    "conversations.count",
    "Conversations count",
    "All conversations in the inbox",
    "numeric",
    true,
  ],
  [
    "conversations.by-state",
    "Conversations by state",
    "AI, waiting, human and closed",
    "donut",
    true,
  ],
  [
    "conversations.by-channel",
    "Conversations by channel",
    "Channel split of conversations",
    "donut",
    true,
  ],
  [
    "conversations.open",
    "Open conversations",
    "Conversations still active",
    "numeric",
  ],
  [
    "conversations.over-time",
    "Conversations over time",
    "New conversations by day",
    "line",
  ],
  [
    "conversations.handoffs",
    "Handoffs",
    "Conversations handed to a human",
    "numeric",
  ],
  [
    "conversations.handoff-rate",
    "Handoff rate",
    "Share of conversations handed off",
    "gauge",
  ],
  [
    "conversations.response-time",
    "Response time",
    "Average first reply time",
    "numeric",
  ],
  [
    "conversations.agent-answers",
    "Agent answers",
    "Answers from the AI agent",
    "numeric",
  ],
  [
    "conversations.declined",
    "Declined messages",
    "Off-topic messages declined",
    "numeric",
  ],
  [
    "conversations.duration",
    "Conversation duration",
    "Average conversation length",
    "numeric",
  ],
  [
    "conversations.by-device",
    "Conversations by device",
    "Device split of conversations",
    "bar",
  ],
  [
    "conversations.unread",
    "Unread conversations",
    "Conversations with unread messages",
    "numeric",
  ],
  [
    "conversations.top-visitors",
    "Most active visitors",
    "Visitors with the most conversations",
    "table",
  ],
  [
    "conversations.details",
    "Conversation details",
    "The full conversation table",
    "table",
  ],
  [
    "conversations.summary",
    "Conversation summary",
    "Key inbox numbers",
    "text",
  ],
];

const payments: readonly Seed[] = [
  ["payments.total", "Total payments", "All payments collected", "numeric"],
  ["payments.sales", "Sales", "Completed sales", "numeric"],
  ["payments.refunds", "Refunds", "Money returned to customers", "numeric"],
  ["payments.net-revenue", "Net revenue", "Sales minus refunds", "numeric"],
  [
    "payments.average-order-value",
    "Average order value",
    "Mean value of an order",
    "numeric",
  ],
  [
    "payments.by-status",
    "Payments by status",
    "Paid, pending and failed",
    "donut",
  ],
  ["payments.by-method", "Payments by method", "How customers paid", "bar"],
  ["payments.over-time", "Payments over time", "Revenue by day", "line"],
  [
    "payments.success-rate",
    "Success rate",
    "Share of payments that succeeded",
    "gauge",
  ],
  [
    "payments.failed",
    "Failed payments",
    "Payments that did not go through",
    "numeric",
  ],
  [
    "payments.pending",
    "Pending payments",
    "Payments awaiting settlement",
    "numeric",
  ],
  [
    "payments.top-customers",
    "Top customers",
    "Customers by total paid",
    "table",
  ],
  [
    "payments.by-product",
    "Payments by product",
    "Revenue grouped by product",
    "bar",
  ],
  [
    "payments.transactions",
    "Transactions",
    "All payment transactions",
    "table",
  ],
  [
    "payments.subscription-revenue",
    "Subscription revenue",
    "Recurring revenue",
    "numeric",
  ],
  ["payments.funnel", "Payment funnel", "From checkout to paid", "funnel"],
  ["payments.details", "Payment details", "The full payment table", "table"],
];

const metaAds: readonly Seed[] = [
  ["meta.spend", "Ad spend", "Amount spent on Meta ads", "numeric"],
  ["meta.impressions", "Impressions", "Times ads were shown", "numeric"],
  ["meta.reach", "Reach", "People who saw an ad", "numeric"],
  ["meta.clicks", "Link clicks", "Clicks on ads", "numeric"],
  ["meta.ctr", "Click-through rate", "Clicks per impression", "gauge"],
  ["meta.cpc", "Cost per click", "Average cost of a click", "numeric"],
  ["meta.conversions", "Conversions", "Conversions from ads", "numeric"],
  [
    "meta.cost-per-conversion",
    "Cost per conversion",
    "Spend per conversion",
    "numeric",
  ],
  ["meta.roas", "Return on ad spend", "Revenue against spend", "gauge"],
  ["meta.campaigns", "Campaigns", "Campaign performance", "table"],
  ["meta.ad-sets", "Ad sets", "Ad set performance", "table"],
  ["meta.ads", "Ads", "Individual ad performance", "table"],
  ["meta.audience", "Audience breakdown", "Results by audience", "bar"],
  ["meta.over-time", "Ads over time", "Spend and clicks by day", "line"],
  ["meta.funnel", "Ad funnel", "From impression to conversion", "funnel"],
  ["meta.details", "Ad details", "The full ads table", "table"],
];

const googleAds: readonly Seed[] = [
  ["googleAds.spend", "Ad spend", "Amount spent on Google ads", "numeric"],
  ["googleAds.impressions", "Impressions", "Times ads were shown", "numeric"],
  ["googleAds.clicks", "Clicks", "Clicks on ads", "numeric"],
  ["googleAds.ctr", "Click-through rate", "Clicks per impression", "gauge"],
  ["googleAds.cpc", "Cost per click", "Average cost of a click", "numeric"],
  ["googleAds.conversions", "Conversions", "Conversions from ads", "numeric"],
  [
    "googleAds.cost-per-conversion",
    "Cost per conversion",
    "Spend per conversion",
    "numeric",
  ],
  ["googleAds.roas", "Return on ad spend", "Revenue against spend", "gauge"],
  ["googleAds.campaigns", "Campaigns", "Campaign performance", "table"],
  ["googleAds.over-time", "Ads over time", "Spend and clicks by day", "line"],
  ["googleAds.details", "Ad details", "The full ads table", "table"],
];

const socialPlanner: readonly Seed[] = [
  ["social.posts", "Posts", "Posts across connected accounts", "numeric"],
  [
    "social.scheduled",
    "Scheduled posts",
    "Posts waiting to publish",
    "numeric",
  ],
  ["social.published", "Published posts", "Posts that went live", "numeric"],
  ["social.drafts", "Drafts", "Posts still being written", "numeric"],
  ["social.engagement", "Engagement", "Interactions with posts", "numeric"],
  ["social.likes", "Likes", "Likes across posts", "numeric"],
  ["social.comments", "Comments", "Comments across posts", "numeric"],
  ["social.shares", "Shares", "Shares across posts", "numeric"],
  ["social.reach", "Reach", "People who saw posts", "numeric"],
  ["social.impressions", "Impressions", "Times posts were shown", "numeric"],
  [
    "social.by-platform",
    "Posts by platform",
    "Where posts were published",
    "bar",
  ],
  [
    "social.by-status",
    "Posts by status",
    "Draft, scheduled and published",
    "donut",
  ],
  [
    "social.by-author",
    "Posts by author",
    "Contributions by team member",
    "bar",
  ],
  ["social.over-time", "Posts over time", "Publishing volume by day", "line"],
  ["social.top-posts", "Top posts", "Best performing posts", "table"],
  ["social.best-time", "Best time to post", "Engagement by hour", "bar"],
  [
    "social.calendar",
    "Content calendar",
    "Posts in a calendar layout",
    "table",
  ],
  ["social.details", "Post details", "The full post table", "table"],
];

const reputation: readonly Seed[] = [
  ["reputation.rating", "Average rating", "Mean review rating", "numeric"],
  ["reputation.reviews", "Reviews", "All reviews received", "numeric"],
  ["reputation.new-reviews", "New reviews", "Reviews in the period", "numeric"],
  [
    "reputation.positive",
    "Positive reviews",
    "Four and five star reviews",
    "numeric",
  ],
  ["reputation.neutral", "Neutral reviews", "Three star reviews", "numeric"],
  [
    "reputation.negative",
    "Negative reviews",
    "One and two star reviews",
    "numeric",
  ],
  [
    "reputation.response-rate",
    "Response rate",
    "Share of reviews answered",
    "gauge",
  ],
  [
    "reputation.response-time",
    "Response time",
    "Average time to reply",
    "numeric",
  ],
  [
    "reputation.by-rating",
    "Reviews by rating",
    "Distribution of star ratings",
    "bar",
  ],
  [
    "reputation.by-location",
    "Reviews by location",
    "Ratings across locations",
    "bar",
  ],
  [
    "reputation.by-source",
    "Reviews by source",
    "Where reviews came from",
    "donut",
  ],
  ["reputation.over-time", "Reviews over time", "Review volume by day", "line"],
  ["reputation.trend", "Rating trend", "Average rating over time", "line"],
  [
    "reputation.top-reviewers",
    "Top reviewers",
    "Most active reviewers",
    "table",
  ],
  [
    "reputation.unanswered",
    "Unanswered reviews",
    "Reviews awaiting a reply",
    "numeric",
  ],
  ["reputation.details", "Review details", "The full review table", "table"],
];

const googleAnalytics: readonly Seed[] = [
  [
    "analytics.funnel-views",
    "Total funnel views",
    "Views across every funnel",
    "numeric",
    true,
  ],
  [
    "analytics.website-views",
    "Total website views",
    "Views across every website",
    "numeric",
    true,
  ],
  [
    "analytics.page-views",
    "Page views",
    "Views of tracked pages",
    "numeric",
    true,
  ],
  [
    "analytics.opt-ins",
    "Opt-ins",
    "Form submissions and opt-ins",
    "numeric",
    true,
  ],
  ["analytics.top-pages", "Top pages", "The most viewed pages", "table", true],
  [
    "analytics.traffic-by-device",
    "Traffic by device",
    "Device split of site traffic",
    "donut",
    true,
  ],
  [
    "analytics.traffic-by-browser",
    "Traffic by browser",
    "Browser split of site traffic",
    "donut",
  ],
  [
    "analytics.traffic-by-country",
    "Traffic by country",
    "Country split of site traffic",
    "bar",
  ],
  [
    "analytics.sales",
    "Sales events",
    "Sales recorded on tracked sites",
    "numeric",
  ],
  ["analytics.over-time", "Traffic over time", "Page views by day", "line"],
  [
    "analytics.conversion-rate",
    "Conversion rate",
    "Opt-ins per page view",
    "gauge",
  ],
  [
    "analytics.form-submissions",
    "Form submissions",
    "Submissions from tracked forms",
    "numeric",
  ],
  [
    "analytics.details",
    "Analytics details",
    "An analytics breakdown table",
    "table",
  ],
];

const categorySeeds = [
  { name: "General", widgets: general },
  { name: "Contacts", widgets: contacts },
  { name: "Appointments", widgets: appointments },
  { name: "Opportunities", widgets: opportunities },
  { name: "Visitor data", widgets: visitorData },
  { name: "Emails", widgets: emails },
  { name: "SMS", widgets: sms },
  { name: "Calls", widgets: calls },
  { name: "Conversations", widgets: conversations },
  { name: "Payments", widgets: payments },
  { name: "Meta Ads", widgets: metaAds },
  { name: "Google Ads", widgets: googleAds },
  { name: "Social Planner", widgets: socialPlanner },
  { name: "Reputation", widgets: reputation },
  { name: "Google Analytics", widgets: googleAnalytics },
] as const;

/** All fifteen picker categories, with counts derived from the catalog. */
export const WIDGET_CATEGORIES: readonly WidgetCategory[] = categorySeeds.map(
  ({ name, widgets }) => ({
    name,
    count: widgets.length,
    widgets: widgets.map(([key, label, description, , available]) =>
      available
        ? { key, label, description, available: true }
        : { key, label, description },
    ),
  }),
);

const definitions = new Map<string, WidgetDefinition>();
for (const { name, widgets } of categorySeeds) {
  for (const [key, label, description, type, available] of widgets) {
    definitions.set(key, {
      key,
      label,
      description,
      type,
      category: name,
      available: available === true,
    });
  }
}

/** Look up a catalog entry by its stable key. */
export function widgetDefinition(key: string): WidgetDefinition | undefined {
  return definitions.get(key);
}

/** A fresh config for a newly added widget. */
export function defaultWidgetConfig(key: string): WidgetConfig {
  const definition = definitions.get(key);
  return {
    metric: definition?.key ?? key,
    aggregation: "count",
    format: "number",
    visualization: definition?.type ?? "numeric",
    dateProperty: "createdAt",
    dateRangeOverride: "default",
    comparisonDateRange: "none",
  };
}

/** Keys with a real aggregation from data already in the workspace. */
export const COMPUTABLE_WIDGET_KEYS: readonly string[] = categorySeeds
  .flatMap(({ widgets }) => widgets)
  .filter((seed) => seed[4] === true)
  .map((seed) => seed[0]);

/** The four cards in the picker's recommended row. */
export const RECOMMENDED_WIDGET_KEYS: readonly string[] = [
  "contacts.count",
  "opportunities.open-count",
  "analytics.funnel-views",
  "general.total-appointments",
];
