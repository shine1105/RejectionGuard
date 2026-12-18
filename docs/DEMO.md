# Local demo

Run from the repository root with Bun 1.2.18 and Node.js 24:

```sh
bun install --frozen-lockfile
bun run dev:web
```

1. Open [RejectionGuard](http://localhost:5173), choose **View examination**, select a post and choose **Start preflight**.
2. Enter your application name, DOB, reservation category, qualification level and completion date. Confirm these against your records.
3. Enter the name and DOB from your matriculation certificate or use browser OCR and confirm the extracted fields against the original.
4. Upload the signature you plan to use, then run preflight. Open the page citations and choose **Print or save PDF** to export the report.

The bundled SSC CGL 2024 notice is archived. Preflight uses the current browser clock, so its deadline has passed. Use the individual report checks to inspect the other requirements. Live photo capture and incomplete rule coverage require review. See the [technical walkthrough](IMPLEMENTATION.md) for the input checklist, configuration and architecture.

For a second local demonstration of API and watchlist data, run `bun run demo:seed` and start the API with `WATCHER_DB_PATH=.rejectionguard/demo-watcher.sqlite bun apps/api/src/index.ts`. This isolated database contains one generated notice labeled synthetic and can be seeded repeatedly. Its placeholder source URL serves only as fixture metadata. Use a separate database for official notices.

To check the isolated synthetic publication, open the catalog and choose **Load published examinations** after starting the seeded API. Select the published notice, inspect the version and evidence, then start preflight. The fixture URL is placeholder metadata. Only real, independently reviewed official publications should be used for an actual application.
