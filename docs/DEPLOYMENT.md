# Release packaging

The Dockerfile builds the web app using Node.js 24 and Bun 1.2.18, then runs Bun as an unprivileged user. The production server serves the bundle, worker assets and API from one origin. A named volume holds the two SQLite databases. Alert synchronization defaults to disabled.

## Start locally

From the repository root:

```sh
docker compose -f deploy/compose.yml up --build app
```

Open [RejectionGuard](http://127.0.0.1:3000). The included Compose file binds the app to loopback by default. Open the archived examination and choose **View examination**, select the post, and choose **Start preflight**. The watcher and dispatcher are optional profiles. [Demo instructions](./DEMO.md)

Use the same named volume when starting the watcher and alert dispatcher. Initialize or verify existing database versions with:

```sh
docker compose -f deploy/compose.yml run --rm app bun run db:migrate
```

Migrations use SQLite schema versions and a transaction. Version 1 adopts the existing tables and version 2 adds indexes. Watcher schema version 3 adds durable compilation jobs, immutable review approvals and publication records. The alert schema remains at version 2. The app checks schema versions on open. Before changing versions in a shared environment, stop writers, take a consistent backup of the SQLite files, apply migrations, and keep the backup until the health and core browser checks pass. Preserve the WAL state with a supported SQLite backup or checkpoint procedure.

## Always Free VM configuration

The same Compose file can run on an OCI Always Free Ampere VM in the tenancy home region. A starting shape of one OCPU and 6 GB RAM with the default boot disk fits the published Always Free limits as checked on 8 December 2026. Capacity, account verification, idle reclamation and current quotas affect availability. The local demo needs only the local runtime. [OCI Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) · [Oracle Free Tier FAQ](https://www.oracle.com/cloud/free/faq/)

For a later approved setup, use a verified Always Free-eligible shape and disk, install Docker and its Compose plugin on the VM, and copy the approved release there. Set `RG_HOSTNAME` to a hostname with DNS for that VM. Keep the app port private and expose ports 80 and 443 for the optional Caddy TLS proxy. Select the `tls` profile only after DNS and firewall setup. Use the `watcher` profile for local scheduled polling. Enable alert sync and the `alerts` profile only after configuring VAPID and reviewing the public access controls. No paid instance, database, provider account, or billing change is required for local verification. [Alerts setup](./ALERTS.md)

The Compose template is prepared for approval. The release evidence records the local verification scope.

Docker preserves the image health check. When building with Podman, use `--format docker` to retain the health-check metadata. The production `/health` endpoint is available in either format.

## Approved local release scope

The Dockerfile installs from workspace manifests before copying source so dependency layers can be reused. The container CI job builds the runtime, checks the non-root user, runs migrations and probes the home page, health endpoint, catalog, OCR asset and disabled sync. It uses a localhost port and performs no deployment.

Hosted release remains an owner decision. The selected environment must support persistent storage and supervised long-running processes for the API, watcher and optional worker. Run the approved local Ollama and public-notice OCR on a host with the necessary model and OCR tools. Confirm storage backups and restoration, TLS and access controls before making the service public. Hosting provider, hostname and the deployment itself require separate approval.
