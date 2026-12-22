# CaseLantern

CaseLantern is a private help desk for teams that manage client requests. Each
organization has its own subdomain, employee accounts and ticket queue.

You can work from a table, inbox or board. Search by ticket number or text,
filter by client or assignee, or switch between all tickets, your work and
unassigned requests.

Technicians can claim tickets, update client details and leave internal notes.
Managers can reassign work and restore deleted tickets. Administrators also
manage employees and organization settings.

## How it works

The React and TypeScript frontend talks to a Laravel API. PostgreSQL keeps each
organization’s data separate. Employees sign in on their organization’s
subdomain. Platform owners can set up organizations and switch views to help
employees troubleshoot.

## Documentation

- [Using the workspace](docs/FRONTEND.md)
- [Sign-in and authentication](docs/AUTHENTICATION.md) and [administrator password recovery](docs/api/password-recovery.md)
- [Platform owner tools](docs/api/platform-tenants.md)
- [API guide](docs/API.md) and [OpenAPI definitions](docs/openapi.json)
- [Database and tenant isolation](database/README.md)
- [V1 release checklist](docs/V1_RELEASE.md) and [performance measurements](docs/PERFORMANCE_COMPARISON.md)
- [Project plan](docs/PROJECT_PLAN.md) and [sprint schedule](docs/SPRINT_SCHEDULE.md)
