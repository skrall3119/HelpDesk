# CaseLantern

CaseLantern is a private help desk for teams that support multiple clients. Each ticket keeps the client’s contact details, the team’s notes and a history of the work together, so anyone picking it up can see what’s already been tried.

## How it works

Sign in on your organization’s subdomain and open a ticket from a client’s page. A technician can claim it, add notes and close it with a short explanation of the fix. If the problem comes back, the team can reopen the same ticket and pick up where they left off.

## Design philosophy

The queue should be easy to scan without losing your place. Use the table to compare priorities, the inbox to read a ticket alongside the queue, or the board to see what’s waiting on a client. Your filters stay put when you switch views, and every status has a text label as well as a color.

## Security

The Laravel API checks what each employee’s role allows, and PostgreSQL uses row-level security to keep each organization’s records separate. Sessions expire after 48 hours. Administrator password reset links work once, expire after an hour and sign the administrator out everywhere when used.

## Screenshots

![Ticket table showing priority, status and assignee for three support requests](docs/screenshots/tickets.png)

![Board grouping tickets into Open, In Progress and Waiting on Client](docs/screenshots/board.png)

![Client page showing the primary contact and the option to create a ticket](docs/screenshots/client.png)
