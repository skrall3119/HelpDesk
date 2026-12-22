# CaseLantern

[![CI on main](https://github.com/skrall3119/HelpDesk/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/skrall3119/HelpDesk/actions/workflows/ci.yml)

I built CaseLantern for support teams that work with multiple clients. When a ticket changes hands, the next technician can see who to contact, what’s already been tried and who’s responsible for the next step.

**Built with React, TypeScript, Laravel and PostgreSQL.**

![CaseLantern board showing open tickets, work in progress and requests waiting on a client](docs/screenshots/board.png)

## How it works

Open a ticket from a [client’s page](docs/screenshots/client.png), claim it from the queue and leave notes as you work. If the issue returns, reopen the ticket with its history intact.

## Design philosophy

I wanted people to switch tasks without losing their place. You can scan priorities in the [table](docs/screenshots/tickets.png), read a ticket alongside the queue in the inbox or group work by status on the board. Your filters follow you across all three views.

## Security and data integrity

Laravel checks each employee’s permissions, and PostgreSQL row-level security keeps organizations’ records separate. If two technicians claim the same ticket at once, a single conditional update lets only one succeed. Each ticket change and its audit entry are saved in the same transaction, so they stay in sync.

## Testing

GitHub Actions runs PHPUnit, Vitest and Playwright. The live tests use a real PostgreSQL database and two organizations with matching employee emails to check that tickets and password resets stay within the right organization.
