# Browser document and image tools

Run `bun run dev:web` and open **Document and image tools**. The development server and production build include local OCR, PDF and face detector assets. The browser requests those static assets from the application origin. No API, model account, or credentials are needed.

## Documents

Choose a JPEG, PNG, WebP or PDF up to 20 MiB. PDFs can have up to eight pages. The OCR worker supports English, English with Hindi, and English with Tamil. Field extraction looks for recognized labels. Review the suggested fields, correct them against the original and choose **Confirm against original**. Conflicting OCR values are left blank for review. Confirmation covers the displayed fields and does not establish certificate authenticity.

The worker receives file bytes locally. The application masks sensitive identifier patterns before field extraction, discards raw OCR output and holds the form values in memory. It does not save the uploaded file, extracted values or OCR cache to browser storage.

## Photos and signatures

The image tool identifies JPEG, PNG and WebP by file bytes and reads decoded dimensions and file size. It estimates white, black or blue backgrounds from three border regions. The MediaPipe detector estimates face count and position for photographs. Use the official notice to interpret these measurements. Inconclusive backgrounds or unavailable face detection require human review.

For integrations, `validateImage` in `@rejectionguard/image-checker` applies approved image rules and preserves page evidence. It checks measurable size, dimensions and format constraints. Background disagreements and photograph age receive REVIEW.

Correction preserves aspect ratio, adds white padding if needed, and creates a separate downloadable copy. JPEG and WebP try several quality settings. If no output meets the byte limit, the tool reports the constraint. The source image stays intact.

The OCR and face assets are from [Tesseract.js](https://github.com/naptha/tesseract.js/blob/master/docs/api.md) and [MediaPipe Face Detector](https://developers.google.com/edge/mediapipe/solutions/vision/face_detector?tab=Web).

## Encrypted document vault

Open **Document vault** to create a local vault with a passphrase of at least 12 characters. Select an original and its document type, inspect it locally, and explicitly approve saving. Optional OCR fields are stored only after confirmation. Sensitive identity documents use session-only processing. The original file is preserved and files with identical bytes are detected as duplicates.

The vault stores encrypted originals and metadata in IndexedDB using AES-GCM, individual random nonces and keys derived with PBKDF2-SHA-256. A keyed fingerprint provides duplicate detection. The passphrase and unlock keys are held in memory. The page locks after five minutes of inactivity, when explicitly locked, or when you leave the vault. Clear browser data or delete a saved record to remove its app-accessible copy. Keep independent copies of originals because browser storage can be cleared and there is no passphrase recovery. Each original is limited to 20 MiB and the vault has a 100 MiB budget, subject to available browser storage.

## Exam-specific preparation

The preparation planner uses approved rules from a pinned examination version and selected post. Document rules can specify a document kind, MIME types, extensions, byte bounds, dimensions, aspect ratio, DPI, page count, background, age, live capture and conditions. Existing approved image rules are also supported.

For photographs, signatures and thumb impressions the browser can produce a new image with permitted format, rotation, resizing and padding. Cropping requires explicit permission in the rule and user selection. The encoder tests bounded quality settings, prefers lossless output when allowed and remeasures the result. Generated images must still be checked visually. Official certificate and identity contents and PDF bytes are preserved. PDF page counts and signature indicators can be inspected locally. A PDF that needs rewriting, unknown required DPI, photograph age, and portal live capture are referred for review. A signature indicator does not verify a digital signature.
