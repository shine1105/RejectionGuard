export function imageDpi(bytes: Uint8Array, mime: string): number | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === 'image/png') {
    for (let offset = 8; offset + 12 <= bytes.length; ) {
      const length = view.getUint32(offset);
      if (length > bytes.length - offset - 12) break;
      const chunk = view.getUint32(offset + 4);
      if (chunk === 0x49444154) break;
      if (chunk === 0x70485973 && length === 9 && bytes[offset + 16] === 1) {
        const x = view.getUint32(offset + 8);
        const y = view.getUint32(offset + 12);
        return x && x === y ? Math.round(x * 0.0254) : undefined;
      }
      offset += length + 12;
    }
  } else if (mime === 'image/jpeg') {
    for (
      let offset = 2;
      offset + 4 <= bytes.length && bytes[offset] === 0xff;
    ) {
      const marker = bytes[offset + 1];
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 0xff) {
        offset++;
        continue;
      }
      const length = view.getUint16(offset + 2);
      if (length < 2 || offset + 2 + length > bytes.length) break;
      if (
        marker === 0xe0 &&
        length >= 16 &&
        view.getUint32(offset + 4) === 0x4a464946 &&
        bytes[offset + 8] === 0
      ) {
        const units = bytes[offset + 11];
        const x = view.getUint16(offset + 12);
        const y = view.getUint16(offset + 14);
        if (x && x === y) {
          if (units === 1) return x;
          if (units === 2) return Math.round(x * 2.54);
        }
        return;
      }
      offset += 2 + length;
    }
  }
}
