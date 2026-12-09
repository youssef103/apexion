# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The primary user is a small-business owner who configures a support agent and manages visitor conversations and appointments from a dashboard. Visitors use the business's website widget to get support or book an appointment without creating an account.

## Product Purpose

systemcraft helps small businesses answer website visitors using their own knowledge base, hand uncertain questions to the owner, and let visitors book appointments through the chat widget. Success means the owner can configure and operate the service end to end, and visitors receive grounded support or a clear path to a person or booking.

## Positioning

The agent answers only from the business's knowledge base, declines off-topic requests, and hands conversations to a person when it cannot answer confidently. Appointment booking is offered when a visitor asks to book; it is not promoted proactively.

## Operating Context

The owner uses a desktop-oriented dashboard to configure widget settings, knowledge sources, conversations, Google Calendar booking settings, appointment types, and appointments. Visitors use an embedded, responsive chat widget on the business's website. Appointment availability follows the workspace's weekly schedule and time zone, booking window, minimum notice, Google Calendar free/busy, and the workspace's existing bookings.

## Capabilities and Constraints

- One workspace and one owner per account in v1.
- The owner connects one Google Calendar. Confirmed bookings create calendar events and invite visitors; appointments can be cancelled by the owner.
- Appointment types have a title and duration, and can be edited or archived. Archived types are no longer bookable; existing appointments retain their booked details.
- Owners can browse appointments in List, Day, Week, or Month view. Month is the default; calendar views use the booking schedule's time zone.
- Visitors book by selecting an appointment type and available time, then providing a name and email. They can manage a booking through its self-service link.
- Booking settings include a weekly schedule in one time zone, a booking window of up to 90 days, and minimum notice of up to 7 days.
- The dashboard is English. The widget is responsive and usable on phones; the dashboard is designed primarily for desktop.
- Owners connect several mailboxes (Outlook, Google, IMAP/SMTP, SMTP services, Resend). Mail in a chosen folder becomes Inbox conversations, and the mailboxes send replies, booking emails, workflow emails and paced campaigns.
- v1 is a showcase product. Billing, team roles, business hours and compliance tooling are out of scope.

## Evidence on Hand

- Product requirements and manual acceptance checks: `docs/PRD.md`.
- Technology and architecture constraints: `docs/TECH-STACK.md` and `AGENTS.md`.
- Existing dashboard visual guidance: `docs/DESIGN.md`.
- There are no customer testimonials, performance benchmarks, or external customer logos approved for use.

## Product Principles

- Ground agent answers in the business's knowledge base and hand off when uncertain.
- Keep the visitor's path to a person clear when the agent cannot help.
- Offer appointments in response to booking intent, not proactively.
- Show appointment times in the schedule's time zone and preserve booked details when a type is later archived.
- Keep owner configuration and visitor booking behavior understandable end to end.
