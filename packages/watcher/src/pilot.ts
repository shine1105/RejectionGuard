// Only this dated Gazette is incorporated by reference in this exact UPSC notice.
// The poller never follows external links found in arbitrary PDFs.
export const pilot = {
  notice:
    'upsc-c78c509d3f446b4ec2ac8bc4e0162b553ee17c57c3f5a2a194511c5c5b75318f',
  noticeUrl:
    'https://www.upsc.gov.in/uploads/2026/11/Notif-CBI-DSP-LDCE-2027-Engl-161226.pdf',
  gazette:
    'upsc-68ebfb060ecc2c7fd83929b8bdcae2b5f185c4af4978e4d0a68b494d6c3da3ee',
  gazetteUrl: 'https://egazette.gov.in/WriteReadData/2026/278880.pdf',
  key: 'cbi-dsp-ldce-2027',
} as const;

type Source = {
  id: string;
  url: string;
  classification: string;
  exam_key: string | null;
};
export function isPilotEvidence(base: Source, source: Source) {
  return (
    base.id === pilot.notice &&
    base.url === pilot.noticeUrl &&
    base.classification === 'notice' &&
    base.exam_key === pilot.key &&
    source.id === pilot.gazette &&
    source.url === pilot.gazetteUrl &&
    source.classification === 'other' &&
    source.exam_key === pilot.key
  );
}
